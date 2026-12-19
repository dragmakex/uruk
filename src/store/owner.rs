//! One-way identity of a research client.

use sha2::{Digest, Sha256};

/// One-way identifier of a research client: the lowercase-hex SHA-256
/// digest of an opaque token. This is the only representation that is
/// stored or compared; the raw token never reaches storage.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OwnerDigest(String);

impl OwnerDigest {
    /// Digest a raw token into its stored form.
    pub fn from_token(token: &str) -> Self {
        let mut hasher = Sha256::new();
        hasher.update(token.as_bytes());
        Self(hex::encode(hasher.finalize()))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// Bind a run to its client in an existing transaction.
pub(super) async fn insert_owner_in_tx(
    conn: &mut sqlx::SqliteConnection,
    run_id: &crate::records::RunId,
    owner: &OwnerDigest,
) -> crate::Result<()> {
    sqlx::query("INSERT INTO run_owners(run_id, owner_digest, created_at) VALUES (?, ?, ?)")
        .bind(run_id.as_str())
        .bind(owner.as_str())
        .bind(super::to_rfc3339(super::now()))
        .execute(conn)
        .await?;
    Ok(())
}
