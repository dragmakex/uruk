//! Transactional capture of the scientific inputs presented to a judge.

use super::Store;
use crate::records::tournament::{CandidateSnapshot, JudgementSnapshot};
use crate::records::*;
use crate::{Error, Result};
use sqlx::{Row, SqliteConnection};
use std::collections::{BTreeMap, BTreeSet};

impl Store {
    /// Capture both candidates, reviews, claim links, and evidence in one read snapshot.
    pub async fn judgement_snapshot(
        &self,
        run_id: &RunId,
        rubric_id: &PlanId,
        first: &ItemId,
        second: &ItemId,
    ) -> Result<JudgementSnapshot> {
        if first == second {
            return Err(Error::validation("cannot compare an item with itself"));
        }
        let mut tx = self.pool().begin().await?;
        let valid: bool =
            sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM plans WHERE id = ? AND run_id = ?)")
                .bind(rubric_id.as_str())
                .bind(run_id.as_str())
                .fetch_one(&mut *tx)
                .await?;
        if !valid {
            return Err(Error::validation("judgement rubric does not belong to run"));
        }
        let snapshot = JudgementSnapshot {
            rubric_id: rubric_id.clone(),
            first: candidate_in_tx(&mut tx, run_id, first).await?,
            second: candidate_in_tx(&mut tx, run_id, second).await?,
        };
        tx.commit().await?;
        Ok(snapshot)
    }

    /// Relevant input versions for scheduling refreshes without pairwise reads.
    pub async fn evidence_versions(&self, run_id: &RunId) -> Result<BTreeMap<String, u64>> {
        let rows = sqlx::query(
            "SELECT i.id, s.evidence_version FROM items i
             JOIN item_states s ON s.item_id = i.id WHERE i.run_id = ? ORDER BY i.id",
        )
        .bind(run_id.as_str())
        .fetch_all(self.pool())
        .await?;
        Ok(rows
            .into_iter()
            .map(|row| {
                (
                    row.get::<String, _>("id"),
                    row.get::<i64, _>("evidence_version") as u64,
                )
            })
            .collect())
    }
}

async fn candidate_in_tx(
    conn: &mut SqliteConnection,
    run_id: &RunId,
    item_id: &ItemId,
) -> Result<CandidateSnapshot> {
    let row = sqlx::query(
        "SELECT i.body, s.evidence_version FROM items i JOIN item_states s ON s.item_id = i.id
         WHERE i.id = ? AND i.run_id = ?",
    )
    .bind(item_id.as_str())
    .bind(run_id.as_str())
    .fetch_optional(&mut *conn)
    .await?
    .ok_or_else(|| Error::not_found(format!("candidate {item_id} in run {run_id}")))?;
    let item: ResearchItem = serde_json::from_str(&row.get::<String, _>("body"))?;
    let evidence_version = row.get::<i64, _>("evidence_version") as u64;
    let review_bodies: Vec<String> =
        sqlx::query_scalar("SELECT body FROM reviews WHERE item_id = ? ORDER BY created_at, id")
            .bind(item_id.as_str())
            .fetch_all(&mut *conn)
            .await?;
    let reviews: Vec<Review> = review_bodies
        .iter()
        .map(|body| Ok(serde_json::from_str(body)?))
        .collect::<Result<_>>()?;
    let link_bodies: Vec<String> =
        sqlx::query_scalar("SELECT body FROM evidence_links WHERE item_id = ? ORDER BY id")
            .bind(item_id.as_str())
            .fetch_all(&mut *conn)
            .await?;
    let links: Vec<EvidenceLink> = link_bodies
        .iter()
        .map(|body| Ok(serde_json::from_str(body)?))
        .collect::<Result<_>>()?;
    // Reviews can cite evidence without duplicating an item-level link.
    let ids: BTreeSet<_> = links
        .iter()
        .chain(reviews.iter().flat_map(|review| &review.evidence))
        .map(|link| link.evidence_id.as_str())
        .collect();
    let mut evidence = Vec::with_capacity(ids.len());
    for id in ids {
        let body: String =
            sqlx::query_scalar("SELECT body FROM evidence WHERE id = ? AND run_id = ?")
                .bind(id)
                .bind(run_id.as_str())
                .fetch_optional(&mut *conn)
                .await?
                .ok_or_else(|| Error::not_found(format!("judgement evidence {id}")))?;
        evidence.push(serde_json::from_str::<Evidence>(&body)?);
    }
    let source_ids: BTreeSet<_> = item
        .source_ids
        .iter()
        .chain(evidence.iter().flat_map(|record| &record.source_ids))
        .chain(
            reviews
                .iter()
                .flat_map(|review| review.observations.iter().map(|note| &note.source_id)),
        )
        .map(SourceId::as_str)
        .collect();
    let mut sources = Vec::with_capacity(source_ids.len());
    for id in source_ids {
        let body: String =
            sqlx::query_scalar("SELECT body FROM sources WHERE id = ? AND run_id = ?")
                .bind(id)
                .bind(run_id.as_str())
                .fetch_optional(&mut *conn)
                .await?
                .ok_or_else(|| Error::not_found(format!("judgement source {id}")))?;
        sources.push(serde_json::from_str(&body)?);
    }
    Ok(CandidateSnapshot {
        item,
        evidence_version,
        reviews,
        links,
        evidence,
        sources,
    })
}

/// Validate snapshot identity, then recheck mutable eligibility under the write lock.
pub(crate) async fn match_eligibility_in_tx(
    conn: &mut SqliteConnection,
    comparison: &Match,
) -> Result<(Option<String>, bool)> {
    let snapshot = comparison
        .judgement_snapshot
        .as_ref()
        .ok_or_else(|| Error::validation("new matches require an exact judgement snapshot"))?;
    if comparison.item_a == comparison.item_b
        || snapshot.rubric_id != comparison.rubric_id
        || snapshot.first.item.id != comparison.item_a
        || snapshot.second.item.id != comparison.item_b
        || snapshot.first.item.run_id != comparison.run_id
        || snapshot.second.item.run_id != comparison.run_id
        || snapshot.input_hash()? != comparison.evidence_snapshot
    {
        return Err(Error::validation(
            "match does not describe its judgement snapshot",
        ));
    }
    let cohort = sqlx::query("SELECT run_id, goal_id FROM plans WHERE id = ?")
        .bind(comparison.rubric_id.as_str())
        .fetch_optional(&mut *conn)
        .await?;
    let cohort_matches = cohort.as_ref().is_some_and(|row| {
        row.get::<String, _>("run_id") == comparison.run_id.as_str()
            && row.get::<String, _>("goal_id") == snapshot.first.item.goal_id.as_str()
            && row.get::<String, _>("goal_id") == snapshot.second.item.goal_id.as_str()
    });
    let mut reason = (!cohort_matches)
        .then(|| "candidates do not belong to the match run and rubric goal cohort".to_string());
    let mut fresh = true;
    for candidate in [&snapshot.first, &snapshot.second] {
        let row = sqlx::query(
            "SELECT i.run_id, i.content_hash, s.disposition, s.evidence_version FROM items i
             JOIN item_states s ON s.item_id = i.id WHERE i.id = ?",
        )
        .bind(candidate.item.id.as_str())
        .fetch_one(&mut *conn)
        .await?;
        if row.get::<String, _>("run_id") != comparison.run_id.as_str()
            || row.get::<String, _>("content_hash") != candidate.item.content_hash.as_str()
            || row.get::<String, _>("disposition") != "active"
        {
            reason = Some(format!(
                "candidate {} is not active in this run at the judged version",
                candidate.item.id
            ));
        }
        fresh &= row.get::<i64, _>("evidence_version") as u64 == candidate.evidence_version;
    }
    Ok((reason, fresh))
}
