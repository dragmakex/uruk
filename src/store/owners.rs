//! Anonymous browser ownership of runs (see `docs/WEB.md`).
//!
//! The web API identifies a browser by an opaque bearer token in a cookie.
//! This module owns the durable side of that identity: the one-way
//! [`OwnerDigest`] derived from the token, the atomic binding of a
//! web-created run to exactly one owner, and the owner-scoped reads every
//! web handler must use.
//!
//! Two invariants are enforced here, not in handlers:
//!
//! - **The raw token is never persisted.** Only its SHA-256 digest reaches
//!   SQLite, so a copy of the database does not grant access to anyone's
//!   runs.
//! - **Web access fails closed.** A run without an owner row (created by
//!   an engine caller outside the web API, or before ownership existed) is reported as
//!   `not_found` by the owner-scoped reads — exactly like a run that does
//!   not exist — never adopted by or exposed to a web visitor.

use super::{PageInfo, PageRequest, RecordPage, Store, now, queries, to_rfc3339};
use crate::records::{AccessLevel, Goal, Run, RunId, RunState, Source};
use crate::store::RunOverview;
use crate::{Error, Result};
use sha2::{Digest, Sha256};
use sqlx::SqliteConnection;

/// Metadata filters for the owner-scoped source library.
///
/// Filters combine conjunctively; `None` means no constraint. Every
/// constraint is applied inside the owner-scoped SQL query — never by
/// filtering a broader result afterwards.
#[derive(Debug, Clone, Default)]
pub struct SourceFilter {
    /// Keep only sources with exactly this access level.
    pub access: Option<AccessLevel>,
    /// Keep only sources whose origin kind matches; one of
    /// [`crate::records::Origin::KINDS`], validated by the caller.
    pub origin_kind: Option<String>,
    /// Keep only sources whose title, authors, or identifier contains this
    /// text (literal substring, ASCII case-insensitive).
    pub text: Option<String>,
}

/// One-way identifier of an anonymous browser: the lowercase-hex SHA-256
/// digest of the opaque cookie token. This is the only representation that
/// is stored or compared; the raw token lives solely in the browser's
/// cookie jar and in the request that carries it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OwnerDigest(String);

impl OwnerDigest {
    /// Digest a raw bearer token into its stored form.
    pub fn from_token(token: &str) -> Self {
        let mut hasher = Sha256::new();
        hasher.update(token.as_bytes());
        Self(hex::encode(hasher.finalize()))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }

    /// Wrap a digest read back from storage (already the one-way form).
    pub(crate) fn from_digest(digest: String) -> Self {
        Self(digest)
    }
}

impl Store {
    /// Insert a run, its goal, and its owner binding in one
    /// transaction: a web-created run is either fully owned or not created
    /// at all, so no crash window can leave an unowned web run behind.
    ///
    /// # Errors
    ///
    /// Fails with [`Error::Storage`] when any of the three inserts cannot
    /// be committed; nothing is persisted in that case.
    pub async fn create_run_owned(
        &self,
        run: &Run,
        goal: &Goal,
        owner: &OwnerDigest,
    ) -> Result<()> {
        let mut guard = self.begin_write().await?;
        super::writes::insert_run_and_goal_in_tx(guard.conn(), run, goal).await?;
        insert_owner_in_tx(guard.conn(), &run.id, owner).await?;
        guard.commit().await
    }

    /// Fetch a run if — and only if — `owner` owns it.
    ///
    /// # Errors
    ///
    /// Returns [`Error::NotFound`] with the same message for a run that
    /// does not exist, a run owned by a different browser, and a run with
    /// no owner at all, so the web API cannot disclose which of those a
    /// probed id is.
    pub async fn get_run_owned(&self, run_id: &RunId, owner: &OwnerDigest) -> Result<Run> {
        let owned: Option<i64> =
            sqlx::query_scalar("SELECT 1 FROM run_owners WHERE run_id = ? AND owner_digest = ?")
                .bind(run_id.as_str())
                .bind(owner.as_str())
                .fetch_optional(self.pool())
                .await?;
        if owned.is_none() {
            // Identical to the unknown-run error from `get_run`.
            return Err(Error::not_found(format!("run {run_id}")));
        }
        self.get_run(run_id).await
    }

    /// One page of the owner-scoped run listing: newest first, ties broken
    /// by id, optionally only runs in `state`, runs of other owners and
    /// ownerless runs excluded, with queue positions, all read in one
    /// snapshot.
    pub async fn run_overview_page_owned(
        &self,
        owner: &OwnerDigest,
        state: Option<RunState>,
        request: PageRequest,
    ) -> Result<RecordPage<RunOverview>> {
        let request = request.validate()?;
        let state = state.map(RunState::as_str);
        const OWNED: &str = "JOIN run_owners o ON o.run_id = r.id
             WHERE o.owner_digest = ?1 AND (?2 IS NULL OR r.state = ?2)";
        let mut tx = self.pool().begin().await?;
        let total: i64 = sqlx::query_scalar(&format!("SELECT COUNT(*) FROM runs r {OWNED}"))
            .bind(owner.as_str())
            .bind(state)
            .fetch_one(&mut *tx)
            .await?;
        let page = PageInfo::new(total, request, None);
        let rows = sqlx::query(&format!(
            "{} {OWNED} ORDER BY r.created_at DESC, r.id LIMIT ?3 OFFSET ?4",
            queries::OVERVIEW_SELECT
        ))
        .bind(owner.as_str())
        .bind(state)
        .bind(page.limit)
        .bind(page.offset)
        .fetch_all(&mut *tx)
        .await?;
        let mut records: Vec<RunOverview> = rows
            .iter()
            .map(queries::overview_from_row)
            .collect::<Result<_>>()?;
        queries::attach_queue_positions_in_tx(&mut tx, &mut records).await?;
        tx.commit().await?;
        Ok(RecordPage { page, records })
    }

    /// One page of the owner-scoped source library: sources recorded by
    /// the owner's runs that pass `filter`, newest first, ties broken by
    /// id. The owner join, every filter and the bounds run inside SQL.
    ///
    /// The text filter uses `instr` on the stored metadata, so `%` and `_`
    /// are literal characters, not patterns; case folding is SQLite's
    /// `lower`, which is ASCII-only.
    pub async fn source_page_owned(
        &self,
        owner: &OwnerDigest,
        filter: &SourceFilter,
        request: PageRequest,
    ) -> Result<RecordPage<Source>> {
        let request = request.validate()?;
        // An absent filter binds NULL and matches every source.
        const OWNED: &str = "FROM sources s
             JOIN run_owners o ON o.run_id = s.run_id
             WHERE o.owner_digest = ?1
               AND (?2 IS NULL OR s.access = ?2)
               AND (?3 IS NULL OR json_extract(s.body, '$.origin.kind') = ?3)
               AND (?4 IS NULL
                    OR instr(lower(coalesce(json_extract(s.body, '$.title'), '')), lower(?4)) > 0
                    OR instr(lower(coalesce(json_extract(s.body, '$.authors'), '')), lower(?4)) > 0
                    OR instr(lower(coalesce(json_extract(s.body, '$.identifier'), '')), lower(?4)) > 0)";
        let access = filter.access.map(AccessLevel::as_str);
        let mut tx = self.pool().begin().await?;
        let total: i64 = sqlx::query_scalar(&format!("SELECT COUNT(*) {OWNED}"))
            .bind(owner.as_str())
            .bind(access)
            .bind(filter.origin_kind.as_deref())
            .bind(filter.text.as_deref())
            .fetch_one(&mut *tx)
            .await?;
        let page = PageInfo::new(total, request, None);
        let rows = sqlx::query_scalar(&format!(
            "SELECT s.body {OWNED} ORDER BY s.created_at DESC, s.id LIMIT ?5 OFFSET ?6"
        ))
        .bind(owner.as_str())
        .bind(access)
        .bind(filter.origin_kind.as_deref())
        .bind(filter.text.as_deref())
        .bind(page.limit)
        .bind(page.offset)
        .fetch_all(&mut *tx)
        .await?;
        tx.commit().await?;
        Ok(RecordPage {
            page,
            records: queries::bodies(rows).await?,
        })
    }
}

pub(crate) async fn insert_owner_in_tx(
    conn: &mut SqliteConnection,
    run_id: &RunId,
    owner: &OwnerDigest,
) -> Result<()> {
    sqlx::query("INSERT INTO run_owners (run_id, owner_digest, created_at) VALUES (?, ?, ?)")
        .bind(run_id.as_str())
        .bind(owner.as_str())
        .bind(to_rfc3339(now()))
        .execute(conn)
        .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    mod from_token {
        use super::*;

        #[test]
        fn digests_to_the_known_sha256_of_the_token() {
            // SHA-256("abc"), the FIPS 180-2 test vector.
            assert_eq!(
                OwnerDigest::from_token("abc").as_str(),
                "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
            );
        }

        #[test]
        fn never_echoes_the_raw_token() {
            let token = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
            assert_ne!(OwnerDigest::from_token(token).as_str(), token);
        }
    }
}
