//! Versioned pair relations and full cluster partitions.

use super::{Store, queries::bodies};
use crate::records::*;
use crate::{Error, Result};
use serde::{Deserialize, Serialize};
use sqlx::{Row, SqliteConnection};
use std::collections::BTreeSet;

/// An undirected pair's assessed similarity, independent of workflow disposition.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProximityEdge {
    pub item_a: ItemId,
    pub item_b: ItemId,
    pub similarity: f64,
    pub relation: String,
    pub rationale: String,
}

/// A full cluster partition and the pair assessments produced by one logical task.
/// Higher versions supersede older pair assessments regardless of commit order.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProximityBatch {
    pub id: String,
    pub run_id: RunId,
    pub version: u64,
    pub edges: Vec<ProximityEdge>,
    pub clusters: Vec<Cluster>,
}

impl Store {
    /// Logical enqueue order, pinned before a proximity task performs any model calls.
    pub async fn proximity_version(&self, task_id: &TaskId) -> Result<u64> {
        let version: i64 = sqlx::query_scalar("SELECT rowid FROM tasks WHERE id = ?")
            .bind(task_id.as_str())
            .fetch_optional(self.pool())
            .await?
            .ok_or_else(|| Error::not_found(format!("proximity task {task_id}")))?;
        Ok(version as u64)
    }

    /// Latest assessment for each unordered pair, ordered by item identity.
    pub async fn list_proximity_edges(&self, run_id: &RunId) -> Result<Vec<ProximityEdge>> {
        let rows = sqlx::query_scalar(
            "SELECT body FROM (
                SELECT e.body, e.item_a, e.item_b,
                    ROW_NUMBER() OVER (PARTITION BY e.item_a, e.item_b
                        ORDER BY b.version DESC, b.id DESC) AS position
                FROM proximity_edges e JOIN proximity_batches b ON b.id = e.batch_id
                WHERE e.run_id = ?
             ) WHERE position = 1 ORDER BY item_a, item_b",
        )
        .bind(run_id.as_str())
        .fetch_all(self.pool())
        .await?;
        bodies(rows).await
    }

    /// Commit a graph assessment directly; task results use RecordBatch instead.
    pub async fn insert_proximity_batch(&self, batch: &ProximityBatch) -> Result<()> {
        let mut guard = self.begin_write().await?;
        insert_batch_in_tx(guard.conn(), batch).await?;
        guard.commit().await
    }
}

pub(crate) async fn insert_batch_in_tx(
    conn: &mut SqliteConnection,
    batch: &ProximityBatch,
) -> Result<()> {
    let version = i64::try_from(batch.version)
        .map_err(|_| Error::validation("proximity version exceeds SQLite integer range"))?;
    if batch.id.is_empty() {
        return Err(Error::validation("proximity batch identity is empty"));
    }
    let body = serde_json::to_string(batch)?;
    let previous: Option<String> =
        sqlx::query_scalar("SELECT body FROM proximity_batches WHERE id = ?")
            .bind(&batch.id)
            .fetch_optional(&mut *conn)
            .await?;
    if let Some(previous) = previous {
        return if previous == body {
            Ok(())
        } else {
            Err(Error::validation(
                "proximity batch identity reused with different inputs",
            ))
        };
    }
    let members: BTreeSet<String> = sqlx::query("SELECT id FROM items WHERE run_id = ?")
        .bind(batch.run_id.as_str())
        .fetch_all(&mut *conn)
        .await?
        .into_iter()
        .map(|row| row.get("id"))
        .collect();
    let mut partition_members = BTreeSet::new();
    for cluster in &batch.clusters {
        if cluster.run_id != batch.run_id || cluster.item_ids.is_empty() {
            return Err(Error::validation(
                "cluster must be nonempty and belong to its graph run",
            ));
        }
        for item in &cluster.item_ids {
            if !members.contains(item.as_str()) || !partition_members.insert(item.as_str()) {
                return Err(Error::validation(
                    "graph clusters must be a disjoint partition of run items",
                ));
            }
        }
    }
    let mut pairs = BTreeSet::new();
    for edge in &batch.edges {
        let (a, b) = ordered_pair(edge);
        if a == b
            || !members.contains(a)
            || !members.contains(b)
            || !edge.similarity.is_finite()
            || !(0.0..=1.0).contains(&edge.similarity)
            || !pairs.insert((a, b))
        {
            return Err(Error::validation("invalid or repeated proximity pair"));
        }
    }
    sqlx::query("INSERT INTO proximity_batches (id, run_id, version, body) VALUES (?, ?, ?, ?)")
        .bind(&batch.id)
        .bind(batch.run_id.as_str())
        .bind(version)
        .bind(body)
        .execute(&mut *conn)
        .await?;
    for edge in &batch.edges {
        let (a, b) = ordered_pair(edge);
        let canonical = ProximityEdge {
            item_a: ItemId::from_raw(a),
            item_b: ItemId::from_raw(b),
            similarity: edge.similarity,
            relation: edge.relation.clone(),
            rationale: edge.rationale.clone(),
        };
        sqlx::query(
            "INSERT INTO proximity_edges (batch_id, run_id, item_a, item_b, similarity, body)
             VALUES (?, ?, ?, ?, ?, ?)",
        )
        .bind(&batch.id)
        .bind(batch.run_id.as_str())
        .bind(a)
        .bind(b)
        .bind(edge.similarity)
        .bind(serde_json::to_string(&canonical)?)
        .execute(&mut *conn)
        .await?;
    }
    Ok(())
}

fn ordered_pair(edge: &ProximityEdge) -> (&str, &str) {
    if edge.item_a.0 < edge.item_b.0 {
        (edge.item_a.as_str(), edge.item_b.as_str())
    } else {
        (edge.item_b.as_str(), edge.item_a.as_str())
    }
}
