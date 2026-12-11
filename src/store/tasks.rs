//! Durable task queue and usage ledger (SPEC §6, §9.2).
//!
//! The persisted task set is the queue's source of truth; the in-memory ready
//! list is rebuilt from it on resume.

use super::writes::RecordBatch;
use super::{PageInfo, PageRequest, RecordPage, Store, now, to_rfc3339};
use crate::records::*;
use crate::{Error, Result};
use sqlx::{QueryBuilder, Row, Sqlite, SqliteConnection};
use std::collections::HashMap;

const REASONING_PREVIEW_CHARS: usize = 240;

/// Aggregate resource use for a run, derived from the ledger.
#[derive(Debug, Clone, Default, serde::Serialize)]
pub struct BudgetUsage {
    pub model_calls: u32,
    pub tokens: u64,
    pub tool_executions: u32,
    /// Reserved but not yet settled.
    pub reserved_calls: u32,
    /// `None` when no provider reported a cost. Reported as unknown, never
    /// recorded as zero (SPEC §6).
    pub cost_usd: Option<f64>,
    /// True when at least one settled call reported no cost.
    pub cost_partially_unknown: bool,
}

/// Provider-supplied reasoning from one completed model call.
///
/// This is deliberately narrower than a diagnostic request log: only the
/// model name and the explicit `reasoning_content` field are exposed. Prompts,
/// credentials, headers, final answers, and provider-specific metadata stay
/// operator-only.
#[derive(Debug, Clone, serde::Serialize)]
pub struct ReasoningTrace {
    pub started_at: String,
    pub finished_at: Option<String>,
    pub model: Option<String>,
    pub content: String,
    /// True while the provider is still adding deltas to this trace.
    pub streaming: bool,
}

#[derive(Debug, Clone)]
pub struct ReasoningPreview {
    pub content: String,
    pub streaming: bool,
}

impl BudgetUsage {
    /// Calls committed: settled plus still-reserved.
    pub fn committed_calls(&self) -> u32 {
        self.model_calls + self.reserved_calls
    }
}

impl Store {
    /// Persist a task before dispatch (SPEC §9.2).
    ///
    /// `dedupe_key` is the idempotency key. If a task with the same key
    /// already exists, in any state, its ID is returned and nothing is
    /// queued: a restart within the same scheduling round cannot duplicate
    /// work, and a failed round is re-proposed under a new key rather than
    /// re-queued in place.
    pub async fn enqueue_task(&self, task: &Task, dedupe_key: Option<&str>) -> Result<TaskId> {
        let mut guard = self.begin_write().await?;
        let conn = guard.conn();

        if let Some(key) = dedupe_key {
            let existing: Option<String> =
                sqlx::query_scalar("SELECT id FROM tasks WHERE dedupe_key = ?")
                    .bind(key)
                    .fetch_optional(&mut *conn)
                    .await?;
            if let Some(id) = existing {
                return Ok(TaskId::from_raw(id));
            }
        }

        let ts = to_rfc3339(task.created_at);
        sqlx::query(
            "INSERT INTO tasks (id, run_id, role, strategy, state, priority, attempts, seed,
                                input_hash, dedupe_key, body, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(task.id.as_str())
        .bind(task.run_id.as_str())
        .bind(task.role.as_str())
        .bind(&task.strategy)
        .bind(task.state.as_str())
        .bind(task.priority)
        .bind(task.attempts)
        .bind(task.seed as i64)
        .bind(task.input_hash.as_str())
        .bind(dedupe_key)
        .bind(serde_json::to_string(task)?)
        .bind(&ts)
        .bind(&ts)
        .execute(&mut *conn)
        .await?;

        for dep in &task.depends_on {
            sqlx::query("INSERT INTO task_deps (task_id, depends_on) VALUES (?, ?)")
                .bind(task.id.as_str())
                .bind(dep.as_str())
                .execute(&mut *conn)
                .await?;
        }

        guard.commit().await?;
        Ok(task.id.clone())
    }

    pub async fn get_task(&self, id: &TaskId) -> Result<Task> {
        let body: String = sqlx::query_scalar("SELECT body FROM tasks WHERE id = ?")
            .bind(id.as_str())
            .fetch_optional(self.pool())
            .await?
            .ok_or_else(|| Error::not_found(format!("task {id}")))?;
        Ok(serde_json::from_str(&body)?)
    }

    pub async fn list_tasks(&self, run_id: &RunId) -> Result<Vec<Task>> {
        let rows: Vec<String> =
            sqlx::query_scalar("SELECT body FROM tasks WHERE run_id = ? ORDER BY created_at, id")
                .bind(run_id.as_str())
                .fetch_all(self.pool())
                .await?;
        rows.iter().map(|b| Ok(serde_json::from_str(b)?)).collect()
    }

    /// One page of a task's provider-supplied reasoning traces, newest first.
    ///
    /// Request logs remain private diagnostics. This projection reads only
    /// provider replies belonging to the named run and task, and copies out
    /// just the explicit OpenAI-compatible `reasoning_content` of the
    /// requested page. Replies without the field are not traces.
    pub async fn task_reasoning_page(
        &self,
        run_id: &RunId,
        task_id: &TaskId,
        request: PageRequest,
    ) -> Result<RecordPage<ReasoningTrace>> {
        let request = request.validate()?;
        const REASONING: &str = "'$.content.body.choices[0].message.reasoning_content'";
        let traced = format!(
            "FROM (SELECT id, started_at, finished_at, outcome,
                          CASE WHEN json_valid(response) THEN response END AS reply
                   FROM request_logs
                   WHERE direction = 'provider' AND run_id = ?1 AND task_id = ?2)
             WHERE json_type(reply, {REASONING}) = 'text'
               AND json_extract(reply, {REASONING}) != ''"
        );
        let mut tx = self.pool().begin().await?;
        let total: i64 = sqlx::query_scalar(&format!("SELECT COUNT(*) {traced}"))
            .bind(run_id.as_str())
            .bind(task_id.as_str())
            .fetch_one(&mut *tx)
            .await?;
        let page = PageInfo::new(total, request, None);
        let rows = sqlx::query(&format!(
            "SELECT started_at, finished_at, outcome,
                    json_extract(reply, {REASONING}) AS content,
                    CASE WHEN json_type(reply, '$.content.body.model') = 'text'
                         THEN json_extract(reply, '$.content.body.model') END AS model
             {traced} ORDER BY started_at DESC, id DESC LIMIT ?3 OFFSET ?4"
        ))
        .bind(run_id.as_str())
        .bind(task_id.as_str())
        .bind(page.limit)
        .bind(page.offset)
        .fetch_all(&mut *tx)
        .await?;
        tx.commit().await?;

        let mut records = Vec::with_capacity(rows.len());
        for row in rows {
            records.push(ReasoningTrace {
                started_at: row.try_get("started_at")?,
                finished_at: row.try_get("finished_at")?,
                model: row.try_get("model")?,
                content: row.try_get("content")?,
                streaming: row.try_get::<String, _>("outcome")? == "in_progress",
            });
        }
        Ok(RecordPage { page, records })
    }

    /// Latest explicit provider reasoning for the displayed tasks, compacted
    /// for the live topology payload. Full traces remain on the task endpoint.
    pub async fn task_reasoning_previews(
        &self,
        run_id: &RunId,
        task_ids: &[TaskId],
    ) -> Result<HashMap<String, ReasoningPreview>> {
        if task_ids.is_empty() {
            return Ok(HashMap::new());
        }

        // Only the first line of each reply's reasoning leaves SQLite; the
        // replies themselves (kilobytes each) are never copied out.
        let mut query = QueryBuilder::<Sqlite>::new(
            "SELECT task_id, outcome,
                    substr(reasoning, 1, instr(reasoning || char(10), char(10))) AS first_line
             FROM (SELECT task_id, outcome, started_at, id,
                          CASE WHEN json_valid(response) AND json_type(response,
                                    '$.content.body.choices[0].message.reasoning_content') = 'text'
                               THEN json_extract(response,
                                    '$.content.body.choices[0].message.reasoning_content')
                          END AS reasoning
                   FROM request_logs
                   WHERE direction = 'provider' AND run_id = ",
        );
        query.push_bind(run_id.as_str());
        query.push(" AND task_id IN (");
        let mut task_binds = query.separated(", ");
        for task_id in task_ids {
            task_binds.push_bind(task_id.as_str());
        }
        task_binds.push_unseparated(
            ")) WHERE reasoning IS NOT NULL ORDER BY task_id, started_at DESC, id DESC",
        );
        let rows = query.build().fetch_all(self.pool()).await?;

        let mut previews = HashMap::with_capacity(task_ids.len());
        for row in rows {
            let task_id: String = row.try_get("task_id")?;
            if previews.contains_key(&task_id) {
                continue;
            }
            let first_line: String = row.try_get("first_line")?;
            let first_line = first_line.lines().next().unwrap_or("").trim();
            if first_line.is_empty() {
                continue;
            }
            let mut chars = first_line.chars();
            let preview: String = chars.by_ref().take(REASONING_PREVIEW_CHARS).collect();
            let preview = if chars.next().is_some() {
                format!("{preview}…")
            } else {
                preview
            };
            previews.insert(
                task_id,
                ReasoningPreview {
                    content: preview,
                    streaming: row.try_get::<String, _>("outcome")? == "in_progress",
                },
            );
        }
        Ok(previews)
    }

    pub async fn count_tasks_in_state(&self, run_id: &RunId, state: TaskState) -> Result<u32> {
        let n: i64 =
            sqlx::query_scalar("SELECT COUNT(*) FROM tasks WHERE run_id = ? AND state = ?")
                .bind(run_id.as_str())
                .bind(state.as_str())
                .fetch_one(self.pool())
                .await?;
        Ok(n as u32)
    }

    /// Tasks eligible to run: pending, with every dependency completed.
    ///
    /// Rebuilt from storage, so resume does not need an in-memory queue
    /// (SPEC §9.2). Ordered by the Supervisor's priority.
    pub async fn ready_tasks(&self, run_id: &RunId, limit: u32) -> Result<Vec<Task>> {
        let rows: Vec<String> = sqlx::query_scalar(
            "SELECT t.body FROM tasks t
             WHERE t.run_id = ? AND t.state IN ('pending', 'blocked')
               AND NOT EXISTS (
                   SELECT 1 FROM task_deps d
                   JOIN tasks dep ON dep.id = d.depends_on
                   WHERE d.task_id = t.id AND dep.state != 'completed'
               )
             ORDER BY t.priority DESC, t.created_at
             LIMIT ?",
        )
        .bind(run_id.as_str())
        .bind(limit)
        .fetch_all(self.pool())
        .await?;
        rows.iter().map(|b| Ok(serde_json::from_str(b)?)).collect()
    }

    /// Atomically claim a task for execution.
    ///
    /// Returns `false` if another worker already claimed it, so a task cannot
    /// be dispatched twice.
    pub async fn claim_task(&self, id: &TaskId) -> Result<bool> {
        self.claim_task_with_round(id, None).await
    }

    /// Claim ready work while atomically charging its durable research round.
    /// Zero-model-call work drains independently of research-round credits.
    pub(crate) async fn claim_task_in_round(
        &self,
        id: &TaskId,
        round_size: usize,
        max_iterations: u32,
    ) -> Result<bool> {
        let round_size = i64::try_from(round_size.max(1))
            .map_err(|_| Error::validation("dispatch round size exceeds SQLite integer range"))?;
        self.claim_task_with_round(id, Some((round_size, max_iterations)))
            .await
    }

    async fn claim_task_with_round(&self, id: &TaskId, round: Option<(i64, u32)>) -> Result<bool> {
        let mut guard = self.begin_write().await?;
        let conn = guard.conn();

        let body: Option<String> = sqlx::query_scalar(
            "SELECT body FROM tasks WHERE id = ? AND state IN ('pending', 'blocked')",
        )
        .bind(id.as_str())
        .fetch_optional(&mut *conn)
        .await?;

        let Some(body) = body else {
            return Ok(false);
        };

        let mut task: Task = serde_json::from_str(&body)?;
        if let Some((round_size, max_iterations)) = round {
            let updated = sqlx::query(
                "UPDATE runs SET
                    iterations = iterations + CASE WHEN ? THEN 0 WHEN dispatches_in_iteration + 1 >= ? THEN 1 ELSE 0 END,
                    dispatches_in_iteration = CASE WHEN ? THEN dispatches_in_iteration WHEN dispatches_in_iteration + 1 >= ? THEN 0 ELSE dispatches_in_iteration + 1 END,
                    updated_at = ?
                 WHERE id = ? AND state != 'cancelled' AND (? OR iterations < ?)
                   AND NOT EXISTS (
                       SELECT 1 FROM task_deps d
                       JOIN tasks dep ON dep.id = d.depends_on
                       WHERE d.task_id = ? AND dep.state != 'completed'
                   )",
            )
            .bind(task.reservation.model_calls == 0)
            .bind(round_size)
            .bind(task.reservation.model_calls == 0)
            .bind(round_size)
            .bind(to_rfc3339(now()))
            .bind(task.run_id.as_str())
            .bind(task.reservation.model_calls == 0)
            .bind(max_iterations)
            .bind(id.as_str())
            .execute(&mut *conn)
            .await?;
            if updated.rows_affected() == 0 {
                return Ok(false);
            }
        }
        task.state = TaskState::Running;
        task.attempts += 1;
        task.started_at = Some(now());

        sqlx::query(
            "UPDATE tasks SET state = ?, attempts = ?, body = ?, updated_at = ? WHERE id = ?",
        )
        .bind(TaskState::Running.as_str())
        .bind(task.attempts)
        .bind(serde_json::to_string(&task)?)
        .bind(to_rfc3339(now()))
        .bind(id.as_str())
        .execute(&mut *conn)
        .await?;

        guard.commit().await?;
        Ok(true)
    }

    /// Close a drained partial round, leaving interrupted rounds resumable.
    pub(crate) async fn finish_partial_iteration(&self, run_id: &RunId) -> Result<Option<u32>> {
        let mut guard = self.begin_write().await?;
        let iteration: Option<i64> = sqlx::query_scalar(
            "UPDATE runs SET iterations = iterations + 1, dispatches_in_iteration = 0,
                updated_at = ?
             WHERE id = ? AND dispatches_in_iteration > 0 RETURNING iterations",
        )
        .bind(to_rfc3339(now()))
        .bind(run_id.as_str())
        .fetch_optional(guard.conn())
        .await?;
        guard.commit().await?;
        Ok(iteration.map(|value| value as u32))
    }

    /// Commit a task outcome and its budget settlement atomically (SPEC §9.2).
    ///
    /// A convenience over [`Store::commit_task`] for outcomes that produced
    /// no new records.
    pub async fn complete_task(
        &self,
        id: &TaskId,
        state: TaskState,
        output_refs: Vec<String>,
        actual: CostActual,
        error: Option<String>,
    ) -> Result<()> {
        let mut guard = self.begin_write().await?;
        let conn = guard.conn();
        if let Some(mut task) = load_open_task(conn, id).await? {
            task.output_refs = output_refs;
            finish_task_in_tx(conn, &mut task, state, actual, error).await?;
        }
        guard.commit().await
    }

    /// Commit a task's records, outcome, and budget settlement in one
    /// transaction (SPEC §9.2: "commit the task outcome, referenced research
    /// records, budget settlement, and any applicable rating update
    /// atomically").
    ///
    /// Duplicate delivery after a crash is ignored: a terminal task is left
    /// untouched and the batch is not applied again.
    pub async fn commit_task(
        &self,
        id: &TaskId,
        state: TaskState,
        batch: &RecordBatch,
        actual: CostActual,
        error: Option<String>,
        failure: Option<FailureKind>,
    ) -> Result<Vec<String>> {
        let mut guard = self.begin_write().await?;
        let conn = guard.conn();
        let Some(mut task) = load_open_task(conn, id).await? else {
            return Ok(vec![]);
        };
        batch.apply(conn).await?;
        task.output_refs = batch.output_refs();
        let refs = task.output_refs.clone();
        task.failure = failure;
        finish_task_in_tx(conn, &mut task, state, actual, error).await?;
        guard.commit().await?;
        Ok(refs)
    }

    /// Settle a worker that exited without an outcome. Only durable logical
    /// call attempts are charged; resends are diagnostic, never extra calls.
    /// A failed write leaves the task running for restart reconciliation.
    pub(crate) async fn settle_worker_loss(
        &self,
        id: &TaskId,
        cancelled: bool,
        reason: &str,
    ) -> Result<()> {
        let mut guard = self.begin_write().await?;
        let conn = guard.conn();
        if let Some(mut task) = load_open_task(conn, id).await? {
            let started = count_attempt_rows(conn, &task, "attempt", "attempt").await?;
            task.failure = (!cancelled).then_some(FailureKind::Worker);
            let state = if cancelled {
                TaskState::Cancelled
            } else {
                TaskState::Failed
            };
            finish_task_in_tx(
                conn,
                &mut task,
                state,
                CostActual {
                    model_calls: started,
                    ..CostActual::default()
                },
                Some(format!(
                    "{reason}; {started} logical model call(s) charged at unknown cost"
                )),
            )
            .await?;
        }
        guard.commit().await
    }

    /// Put a task back to pending for a bounded retry (SPEC §6).
    ///
    /// The failed attempt's consumption is settled: "Retries are bounded and
    /// charged." Returns `false` when `max_attempts` is exhausted, in which
    /// case the task is failed and its reservation released.
    pub async fn requeue_task(
        &self,
        id: &TaskId,
        reason: &str,
        spent: &CostActual,
    ) -> Result<bool> {
        let mut guard = self.begin_write().await?;
        let conn = guard.conn();
        let Some(mut task) = load_open_task(conn, id).await? else {
            return Ok(false);
        };

        let started = count_attempt_rows(conn, &task, "attempt", "attempt").await?;
        let mut spent = spent.clone();
        spent.model_calls = spent.model_calls.max(started);
        settle_attempt(conn, &task, &spent).await?;

        release_leases(conn, &task).await?;

        if task.attempts >= task.max_attempts {
            task.error = Some(format!("{reason} (attempts exhausted: {})", task.attempts));
            release_reservation(conn, &task).await?;
            task.state = TaskState::Failed;
            task.actual_cost = spent;
            task.finished_at = Some(now());
            store_task(conn, &task).await?;
            cancel_dependents_in_tx(conn, &task).await?;
            guard.commit().await?;
            return Ok(false);
        }

        task.state = TaskState::Pending;
        task.error = Some(reason.to_string());
        store_task(conn, &task).await?;
        guard.commit().await?;
        Ok(true)
    }

    /// Reconcile tasks left `running` by a crash (SPEC §9.2).
    ///
    /// A task whose side effects are unknown becomes `Uncertain` and requires
    /// review; a safely repeatable one returns to `pending`. Its first attempt
    /// committed nothing (records commit with the outcome), so re-running it
    /// cannot duplicate research records.
    ///
    /// Model calls are different: every attempt the interrupted run recorded
    /// as about to be sent is settled here as spent, with its cost unknown,
    /// and its leases are released. "Preserve possible incurred cost rather
    /// than assuming it was free": the restart therefore inherits a budget
    /// that already counts those calls, and cannot grant them again.
    pub async fn reconcile_interrupted(&self, run_id: &RunId) -> Result<Vec<TaskId>> {
        let mut guard = self.begin_write().await?;
        let conn = guard.conn();
        let rows: Vec<String> =
            sqlx::query_scalar("SELECT body FROM tasks WHERE run_id = ? AND state = 'running'")
                .bind(run_id.as_str())
                .fetch_all(&mut *conn)
                .await?;

        let mut uncertain = Vec::new();
        for body in rows {
            let mut task: Task = serde_json::from_str(&body)?;
            // Unknown tool effects must never be repeated automatically.
            // Repeatable model work still obeys its persisted attempt cap.
            let exhausted = task.role != Role::Tool && task.attempts >= task.max_attempts;
            let safe_to_retry = task.role != Role::Tool && !exhausted;

            // Charge every model call the lost attempt had started.
            let started = count_attempt_rows(conn, &task, "attempt", "attempt").await?;
            if started > 0 {
                let spent = CostActual {
                    model_calls: started,
                    ..CostActual::default()
                };
                settle_attempt(conn, &task, &spent).await?;
            }
            release_leases(conn, &task).await?;

            task.state = if safe_to_retry {
                TaskState::Pending
            } else if exhausted {
                task.failure = Some(FailureKind::Worker);
                task.actual_cost = CostActual {
                    model_calls: started,
                    ..CostActual::default()
                };
                task.finished_at = Some(now());
                TaskState::Failed
            } else {
                uncertain.push(task.id.clone());
                TaskState::Uncertain
            };
            task.error = Some(format!(
                "interrupted by shutdown; {started} model call(s) had been started and are \
                 charged at unknown cost; outcome of any external effect is unknown"
            ));
            if exhausted {
                task.error = Some(format!(
                    "interrupted attempt exhausted the task's {} attempt(s); {started} logical model call(s) charged at unknown cost",
                    task.max_attempts
                ));
            }
            if !safe_to_retry {
                // Possible incurred cost is preserved, not assumed free.
                release_reservation(conn, &task).await?;
            }
            store_task(conn, &task).await?;
            if exhausted {
                cancel_dependents_in_tx(conn, &task).await?;
            }
        }
        guard.commit().await?;
        Ok(uncertain)
    }

    /// Cancel every task not yet dispatched (SPEC §6).
    pub async fn cancel_pending_tasks(&self, run_id: &RunId) -> Result<u32> {
        let mut guard = self.begin_write().await?;
        let n = cancel_pending_tasks_in_tx(guard.conn(), run_id).await?;
        guard.commit().await?;
        Ok(n)
    }

    /// Close the open tasks of a run that is already over but whose
    /// scheduler died before settling them (a crash after a stop). A
    /// `running` task is charged every model call it had started, at
    /// unknown cost (SPEC §9.2: preserve possible incurred cost), its
    /// leases and reservation are released, and it ends `cancelled`;
    /// tasks never dispatched are cancelled as a stop cancels them.
    /// Idempotent; returns how many tasks were closed.
    ///
    /// # Errors
    ///
    /// Propagates store failures.
    pub async fn settle_orphaned_tasks(&self, run_id: &RunId) -> Result<u32> {
        let mut guard = self.begin_write().await?;
        let conn = guard.conn();
        let rows: Vec<String> =
            sqlx::query_scalar("SELECT body FROM tasks WHERE run_id = ? AND state = 'running'")
                .bind(run_id.as_str())
                .fetch_all(&mut *conn)
                .await?;
        let mut closed = 0u32;
        for body in rows {
            let mut task: Task = serde_json::from_str(&body)?;
            let started = count_attempt_rows(conn, &task, "attempt", "attempt").await?;
            let spent = CostActual {
                model_calls: started,
                ..CostActual::default()
            };
            task.state = TaskState::Cancelled;
            task.error = Some(format!(
                "run stopped; the task's scheduler was interrupted with {started} model \
                 call(s) started, charged at unknown cost"
            ));
            task.actual_cost = spent.clone();
            task.finished_at = Some(now());
            store_task(conn, &task).await?;
            settle_attempt(conn, &task, &spent).await?;
            release_reservation(conn, &task).await?;
            release_leases(conn, &task).await?;
            closed += 1;
        }
        closed += cancel_pending_tasks_in_tx(conn, run_id).await?;
        guard.commit().await?;
        Ok(closed)
    }

    /// Runs that still hold open (non-terminal) tasks.
    pub async fn runs_with_open_tasks(&self) -> Result<Vec<RunId>> {
        let ids: Vec<String> = sqlx::query_scalar(
            "SELECT DISTINCT run_id FROM tasks
             WHERE state IN ('pending', 'blocked', 'running')",
        )
        .fetch_all(self.pool())
        .await?;
        Ok(ids.into_iter().map(RunId::from_raw).collect())
    }

    /// Account for one outbound model-call attempt before it is sent, and
    /// decide whether it may be (SPEC §6: budgets are enforced before
    /// spending, not detected after).
    ///
    /// `attempt` is the task attempt and `ordinal` the request's number
    /// across every completion of that attempt; together they key the
    /// record uniquely. When `covered` the
    /// call is paid by the task's own reservation and is allowed unless the
    /// run is already over `ceiling` (possible after a conservative crash
    /// recovery). Otherwise one call is leased from the headroom under
    /// `ceiling` as a persisted `reserve` row, released when the task
    /// settles. Either way an `attempt` row records that the request was
    /// about to go out, so a crash before the reply still charges it.
    /// Returns `false`, recording nothing, when the budget cannot cover it.
    pub async fn lease_model_call(
        &self,
        run_id: &RunId,
        task_id: &TaskId,
        attempt: u32,
        ordinal: u32,
        ceiling: u32,
        covered: bool,
    ) -> Result<bool> {
        let mut guard = self.begin_write().await?;
        let conn = guard.conn();
        let usage = usage_from(conn, run_id).await?;
        let committed = usage.committed_calls();
        if (covered && committed > ceiling) || (!covered && committed + 1 > ceiling) {
            return Ok(false);
        }
        if !covered {
            ledger_row(
                conn,
                run_id,
                task_id,
                &format!("lease:{task_id}:{attempt}:{ordinal}"),
                "reserve",
                1,
            )
            .await?;
        }
        ledger_row(
            conn,
            run_id,
            task_id,
            &format!("attempt:{task_id}:{attempt}:{ordinal}"),
            "attempt",
            1,
        )
        .await?;
        guard.commit().await?;
        Ok(true)
    }

    /// Record that logical call `ordinal` of task `attempt` is being sent
    /// again (its `resend`-th resend) after a transient upstream failure.
    /// An audit row (`kind = 'resend'`), never a charge: usage ignores it,
    /// and recovery charges only the logical call's `attempt` row. Replays
    /// are inert.
    ///
    /// # Errors
    ///
    /// Propagates store failures.
    pub async fn record_resend(
        &self,
        run_id: &RunId,
        task_id: &TaskId,
        attempt: u32,
        ordinal: u32,
        resend: u32,
    ) -> Result<()> {
        let mut guard = self.begin_write().await?;
        ledger_row(
            guard.conn(),
            run_id,
            task_id,
            &format!("resend:{task_id}:{attempt}:{ordinal}:{resend}"),
            "resend",
            1,
        )
        .await?;
        guard.commit().await
    }

    /// Reserve model-call budget before dispatch.
    ///
    /// Ordinary work is capped below the call limit by the output reserve;
    /// the final deliverable (`final_output = true`) may use it. Token and tool
    /// usage are still recorded, but do not limit a run.
    /// Returns `Err(Error::Budget)` when the reservation would exceed the call limit.
    pub async fn reserve_budget(
        &self,
        run_id: &RunId,
        task_id: &TaskId,
        reservation: &CostReservation,
        budget: &Budget,
        final_output: bool,
    ) -> Result<()> {
        let mut guard = self.begin_write().await?;
        let conn = guard.conn();
        let usage = usage_from(conn, run_id).await?;

        let call_ceiling = if final_output {
            budget.max_model_calls
        } else {
            budget
                .max_model_calls
                .saturating_sub(budget.reserve_calls_for_output)
        };
        if reservation.model_calls > 0
            && usage.committed_calls() + reservation.model_calls > call_ceiling
        {
            return Err(Error::Budget(format!(
                "model calls: {} committed + {} requested exceeds {} \
                 ({} of {} reserved for final output)",
                usage.committed_calls(),
                reservation.model_calls,
                call_ceiling,
                budget.reserve_calls_for_output,
                budget.max_model_calls
            )));
        }

        sqlx::query(
            "INSERT OR IGNORE INTO budget_ledger (run_id, task_id, settlement_key, kind, model_calls,
                                        tokens, tool_executions, cost_usd, created_at)
             VALUES (?, ?, ?, 'reserve', ?, ?, ?, NULL, ?)",
        )
        .bind(run_id.as_str())
        .bind(task_id.as_str())
        .bind(format!("reserve:{task_id}"))
        .bind(reservation.model_calls)
        .bind(0_i64)
        .bind(0_i64)
        .bind(to_rfc3339(now()))
        .execute(&mut *conn)
        .await?;

        guard.commit().await
    }

    /// Whether the final-output allowance can still pay for the reservation.
    pub async fn can_afford_final_output(
        &self,
        run_id: &RunId,
        reservation: &CostReservation,
        budget: &Budget,
    ) -> Result<bool> {
        let usage = self.budget_usage(run_id).await?;
        Ok(usage.committed_calls() + reservation.model_calls <= budget.max_model_calls)
    }

    pub async fn budget_usage(&self, run_id: &RunId) -> Result<BudgetUsage> {
        let mut conn = self.pool().acquire().await?;
        usage_from(&mut conn, run_id).await
    }
}

/// Cancel every task of `run_id` not yet dispatched, releasing its
/// reservation; returns how many.
pub(crate) async fn cancel_pending_tasks_in_tx(
    conn: &mut SqliteConnection,
    run_id: &RunId,
) -> Result<u32> {
    let rows: Vec<String> = sqlx::query_scalar(
        "SELECT body FROM tasks WHERE run_id = ?
           AND state IN ('pending', 'blocked')",
    )
    .bind(run_id.as_str())
    .fetch_all(&mut *conn)
    .await?;
    let n = rows.len() as u32;
    for body in rows {
        let mut task: Task = serde_json::from_str(&body)?;
        task.state = TaskState::Cancelled;
        task.error = Some("cancelled before dispatch".into());
        task.finished_at = Some(now());
        release_reservation(conn, &task).await?;
        store_task(conn, &task).await?;
    }
    Ok(n)
}

/// Load a task unless it is already terminal (duplicate delivery after a
/// crash is ignored).
async fn load_open_task(conn: &mut SqliteConnection, id: &TaskId) -> Result<Option<Task>> {
    let body: String = sqlx::query_scalar("SELECT body FROM tasks WHERE id = ?")
        .bind(id.as_str())
        .fetch_optional(&mut *conn)
        .await?
        .ok_or_else(|| Error::not_found(format!("task {id}")))?;
    let task: Task = serde_json::from_str(&body)?;
    Ok(if task.state.is_terminal() {
        None
    } else {
        Some(task)
    })
}

async fn store_task(conn: &mut SqliteConnection, task: &Task) -> Result<()> {
    sqlx::query("UPDATE tasks SET state = ?, attempts = ?, body = ?, updated_at = ? WHERE id = ?")
        .bind(task.state.as_str())
        .bind(task.attempts)
        .bind(serde_json::to_string(task)?)
        .bind(to_rfc3339(now()))
        .bind(task.id.as_str())
        .execute(conn)
        .await?;
    Ok(())
}

async fn finish_task_in_tx(
    conn: &mut SqliteConnection,
    task: &mut Task,
    state: TaskState,
    actual: CostActual,
    error: Option<String>,
) -> Result<()> {
    task.state = state;
    task.actual_cost = actual.clone();
    task.error = error;
    task.finished_at = Some(now());
    store_task(conn, task).await?;
    settle_attempt(conn, task, &actual).await?;
    release_reservation(conn, task).await?;
    release_leases(conn, task).await?;
    if state != TaskState::Completed {
        cancel_dependents_in_tx(conn, task).await?;
    }
    Ok(())
}

/// Insert one ledger row; duplicate keys are ignored, so replays are inert.
async fn ledger_row(
    conn: &mut SqliteConnection,
    run_id: &RunId,
    task_id: &TaskId,
    key: &str,
    kind: &str,
    model_calls: u32,
) -> Result<()> {
    sqlx::query(
        "INSERT OR IGNORE INTO budget_ledger (run_id, task_id, settlement_key, kind,
                                              model_calls, tokens, tool_executions,
                                              cost_usd, created_at)
         VALUES (?, ?, ?, ?, ?, 0, 0, NULL, ?)",
    )
    .bind(run_id.as_str())
    .bind(task_id.as_str())
    .bind(key)
    .bind(kind)
    .bind(model_calls)
    .bind(to_rfc3339(now()))
    .execute(conn)
    .await?;
    Ok(())
}

/// Count the ledger rows of `kind` recorded for this task attempt.
async fn count_attempt_rows(
    conn: &mut SqliteConnection,
    task: &Task,
    kind: &str,
    prefix: &str,
) -> Result<u32> {
    let n: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM budget_ledger
         WHERE task_id = ? AND kind = ? AND settlement_key LIKE ?",
    )
    .bind(task.id.as_str())
    .bind(kind)
    .bind(format!("{prefix}:{}:{}:%", task.id, task.attempts))
    .fetch_one(conn)
    .await?;
    Ok(u32::try_from(n).unwrap_or(u32::MAX))
}

/// Release the calls this task attempt leased past its reservation, once.
async fn release_leases(conn: &mut SqliteConnection, task: &Task) -> Result<()> {
    let leased = count_attempt_rows(conn, task, "reserve", "lease").await?;
    if leased == 0 {
        return Ok(());
    }
    ledger_row(
        conn,
        &task.run_id,
        &task.id,
        &format!("release:{}:leases:{}", task.id, task.attempts),
        "release",
        leased,
    )
    .await
}

/// Close the work that depended on `failed`, transitively.
///
/// A dependent of a task that ended without completing can never become
/// ready (`ready_tasks` requires every dependency `completed`), so leaving
/// it open would show it as queued for as long as the run exists. It is
/// cancelled naming the prerequisite, and its reservation is released in the
/// same transaction.
async fn cancel_dependents_in_tx(conn: &mut SqliteConnection, failed: &Task) -> Result<()> {
    let mut frontier = vec![failed.clone()];
    while let Some(prerequisite) = frontier.pop() {
        let rows: Vec<String> = sqlx::query_scalar(
            "SELECT t.body FROM tasks t
             JOIN task_deps d ON d.task_id = t.id
             WHERE d.depends_on = ?
               AND t.state IN ('pending', 'blocked')",
        )
        .bind(prerequisite.id.as_str())
        .fetch_all(&mut *conn)
        .await?;
        for body in rows {
            let mut task: Task = serde_json::from_str(&body)?;
            task.state = TaskState::Cancelled;
            let reason = format!(
                "not run: prerequisite task {} {}",
                prerequisite.id,
                prerequisite.state.as_str()
            );
            task.error = Some(reason.clone());
            task.finished_at = Some(now());
            release_reservation(conn, &task).await?;
            store_task(conn, &task).await?;
            frontier.push(task);
        }
    }
    Ok(())
}

async fn settle_attempt(
    conn: &mut SqliteConnection,
    task: &Task,
    actual: &CostActual,
) -> Result<()> {
    sqlx::query(
        "INSERT OR IGNORE INTO budget_ledger (run_id, task_id, settlement_key, kind,
                                              model_calls, tokens, tool_executions,
                                              cost_usd, created_at)
         VALUES (?, ?, ?, 'settle', ?, ?, ?, ?, ?)",
    )
    .bind(task.run_id.as_str())
    .bind(task.id.as_str())
    .bind(format!("settle:{}:{}", task.id, task.attempts))
    .bind(actual.model_calls)
    .bind(actual.total_tokens() as i64)
    .bind(actual.tool_executions)
    .bind(actual.cost_usd)
    .bind(to_rfc3339(now()))
    .execute(conn)
    .await?;
    Ok(())
}

/// Release a task's reservation exactly once. A task refused at admission
/// never reserved anything, so it releases nothing: releasing its nominal
/// reservation would hand later work headroom the budget does not have.
async fn release_reservation(conn: &mut SqliteConnection, task: &Task) -> Result<()> {
    sqlx::query(
        "INSERT OR IGNORE INTO budget_ledger (run_id, task_id, settlement_key, kind,
                                              model_calls, tokens, tool_executions,
                                              cost_usd, created_at)
         SELECT run_id, task_id, ?, 'release', model_calls, 0, 0, NULL, ?
         FROM budget_ledger
         WHERE settlement_key = ?",
    )
    .bind(format!("release:{}", task.id))
    .bind(to_rfc3339(now()))
    .bind(format!("reserve:{}", task.id))
    .execute(conn)
    .await?;
    Ok(())
}

async fn usage_from(conn: &mut SqliteConnection, run_id: &RunId) -> Result<BudgetUsage> {
    let rows = sqlx::query(
        "SELECT kind,
                SUM(model_calls)     AS calls,
                SUM(tokens)          AS tokens,
                SUM(tool_executions) AS tools,
                SUM(cost_usd)        AS cost,
                COUNT(*)             AS n,
                SUM(CASE WHEN cost_usd IS NULL THEN 1 ELSE 0 END) AS unknown_cost
         FROM budget_ledger WHERE run_id = ? GROUP BY kind",
    )
    .bind(run_id.as_str())
    .fetch_all(conn)
    .await?;

    let mut usage = BudgetUsage::default();
    let (mut reserved, mut released) = ((0u32, 0u64, 0u32), (0u32, 0u64, 0u32));
    let mut any_cost = false;

    for row in rows {
        let kind: String = row.get("kind");
        let calls = row.get::<Option<i64>, _>("calls").unwrap_or(0) as u32;
        let tokens = row.get::<Option<i64>, _>("tokens").unwrap_or(0) as u64;
        let tools = row.get::<Option<i64>, _>("tools").unwrap_or(0) as u32;

        match kind.as_str() {
            "reserve" => reserved = (calls, tokens, tools),
            "release" => released = (calls, tokens, tools),
            "settle" => {
                usage.model_calls = calls;
                usage.tokens = tokens;
                usage.tool_executions = tools;
                if let Some(cost) = row.get::<Option<f64>, _>("cost") {
                    usage.cost_usd = Some(cost);
                    any_cost = true;
                }
                // A settled call that reported no cost leaves total cost partial.
                usage.cost_partially_unknown =
                    row.get::<Option<i64>, _>("unknown_cost").unwrap_or(0) > 0;
            }
            _ => {}
        }
    }

    // Outstanding reservations are what was reserved minus what was released.
    usage.reserved_calls = reserved.0.saturating_sub(released.0);

    if !any_cost {
        usage.cost_usd = None;
    }
    Ok(usage)
}

#[cfg(test)]
mod round_tests {
    use super::*;
    use crate::store::tests::{test_plan, test_run, test_task};

    async fn seed(store: &Store) -> (Run, Vec<Task>) {
        let (run, goal) = test_run();
        store
            .ensure_project(&run.project_id, "round-test")
            .await
            .unwrap();
        store.create_run(&run, &goal).await.unwrap();
        let plan = test_plan(&run.id, &goal.id);
        store.insert_plan(&plan).await.unwrap();
        let mut tasks = Vec::new();
        for _ in 0..3 {
            let task = test_task(&run.id, &goal.id, &plan.id, Role::Reflection);
            store.enqueue_task(&task, None).await.unwrap();
            tasks.push(task);
        }
        (run, tasks)
    }

    async fn enqueue_tool(
        store: &Store,
        template: &Task,
        state: TaskState,
        depends_on: Vec<TaskId>,
    ) -> Task {
        let mut tool = template.clone();
        tool.id = TaskId::new();
        tool.role = Role::Tool;
        tool.reservation.model_calls = 0;
        tool.state = state;
        tool.depends_on = depends_on;
        store.enqueue_task(&tool, None).await.unwrap();
        tool
    }

    #[tokio::test]
    async fn tool_backlog_cannot_capture_model_round_credits() {
        let store = Store::open_in_memory().await.unwrap();
        let (run, tasks) = seed(&store).await;
        for _ in 0..8 {
            enqueue_tool(&store, &tasks[0], TaskState::Pending, vec![]).await;
        }
        assert!(store.claim_task_in_round(&tasks[0].id, 2, 1).await.unwrap());
        assert!(store.claim_task_in_round(&tasks[1].id, 2, 1).await.unwrap());
        assert!(!store.claim_task_in_round(&tasks[2].id, 2, 1).await.unwrap());
        assert_eq!(store.get_run(&run.id).await.unwrap().iterations, 1);
        for task in store
            .ready_tasks(&run.id, 100)
            .await
            .unwrap()
            .into_iter()
            .filter(|task| task.role == Role::Tool)
        {
            assert!(store.claim_task_in_round(&task.id, 2, 1).await.unwrap());
        }
        assert_eq!(store.get_run(&run.id).await.unwrap().iterations, 1);
    }

    #[tokio::test]
    async fn dependency_blocked_tools_do_not_hold_their_models_credit() {
        let store = Store::open_in_memory().await.unwrap();
        let (run, tasks) = seed(&store).await;
        let tool = enqueue_tool(
            &store,
            &tasks[0],
            TaskState::Blocked,
            vec![tasks[0].id.clone()],
        )
        .await;

        assert!(!store.claim_task_in_round(&tool.id, 1, 2).await.unwrap());
        assert!(store.claim_task_in_round(&tasks[0].id, 1, 2).await.unwrap());
        store
            .complete_task(
                &tasks[0].id,
                TaskState::Completed,
                vec![],
                CostActual::default(),
                None,
            )
            .await
            .unwrap();
        assert!(store.claim_task_in_round(&tasks[1].id, 1, 2).await.unwrap());
        assert!(store.claim_task_in_round(&tool.id, 1, 2).await.unwrap());
        assert_eq!(store.get_run(&run.id).await.unwrap().iterations, 2);
    }

    #[tokio::test]
    async fn duplicate_tool_claims_do_not_spend_model_rounds() {
        let store = Store::open_in_memory().await.unwrap();
        let (run, tasks) = seed(&store).await;
        let first = enqueue_tool(&store, &tasks[0], TaskState::Pending, vec![]).await;
        let second = enqueue_tool(&store, &tasks[0], TaskState::Pending, vec![]).await;

        let (left, right) = tokio::join!(
            store.claim_task_in_round(&first.id, 2, 1),
            store.claim_task_in_round(&first.id, 2, 1),
        );
        assert_ne!(left.unwrap(), right.unwrap());
        assert_eq!(store.get_task(&first.id).await.unwrap().attempts, 1);
        assert_eq!(store.get_run(&run.id).await.unwrap().iterations, 0);
        assert!(store.claim_task_in_round(&tasks[0].id, 2, 1).await.unwrap());
        assert!(store.claim_task_in_round(&second.id, 2, 1).await.unwrap());
        assert_eq!(store.get_run(&run.id).await.unwrap().iterations, 0);
    }

    #[tokio::test]
    async fn separate_tool_lane_and_model_round_boundaries_survive_reopen() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("state.sqlite");
        let store = Store::open(&path).await.unwrap();
        let (run, tasks) = seed(&store).await;
        let tool = enqueue_tool(&store, &tasks[0], TaskState::Pending, vec![]).await;
        assert!(store.claim_task_in_round(&tasks[0].id, 2, 1).await.unwrap());
        store.pool().close().await;
        drop(store);

        let store = Store::open(&path).await.unwrap();
        assert!(store.claim_task_in_round(&tasks[1].id, 2, 1).await.unwrap());
        assert!(store.claim_task_in_round(&tool.id, 2, 1).await.unwrap());
        assert_eq!(store.get_run(&run.id).await.unwrap().iterations, 1);
        store.pool().close().await;
        drop(store);

        let store = Store::open(&path).await.unwrap();
        assert!(!store.claim_task_in_round(&tasks[2].id, 2, 1).await.unwrap());
    }

    #[tokio::test]
    async fn research_round_caps_support_large_sqlite_integers() {
        let store = Store::open_in_memory().await.unwrap();
        let (_, tasks) = seed(&store).await;
        enqueue_tool(&store, &tasks[0], TaskState::Pending, vec![]).await;
        let round_size = usize::try_from(i64::MAX).unwrap();

        assert!(
            store
                .claim_task_in_round(&tasks[0].id, round_size, u32::MAX)
                .await
                .unwrap()
        );
    }

    #[tokio::test]
    async fn worker_loss_charges_logical_attempts_once_and_not_resends() {
        let store = Store::open_in_memory().await.unwrap();
        let (run, tasks) = seed(&store).await;
        let task = &tasks[0];
        assert!(store.claim_task(&task.id).await.unwrap());
        assert!(
            store
                .lease_model_call(&run.id, &task.id, 1, 1, 10, false)
                .await
                .unwrap()
        );
        store
            .record_resend(&run.id, &task.id, 1, 1, 1)
            .await
            .unwrap();
        store
            .record_resend(&run.id, &task.id, 1, 1, 2)
            .await
            .unwrap();
        assert!(
            store
                .lease_model_call(&run.id, &task.id, 1, 2, 10, false)
                .await
                .unwrap()
        );
        store
            .settle_worker_loss(&task.id, false, "worker panicked")
            .await
            .unwrap();
        store
            .settle_worker_loss(&task.id, false, "duplicate worker delivery")
            .await
            .unwrap();
        let failed = store.get_task(&task.id).await.unwrap();
        assert_eq!(failed.state, TaskState::Failed);
        assert_eq!(failed.failure, Some(FailureKind::Worker));
        assert_eq!(failed.actual_cost.model_calls, 2);
        let usage = store.budget_usage(&run.id).await.unwrap();
        assert_eq!(usage.model_calls, 2);
        assert_eq!(usage.reserved_calls, 0);
        assert!(usage.cost_partially_unknown);
    }

    #[tokio::test]
    async fn storage_retry_accounts_for_durable_calls_missing_from_local_outcome() {
        let store = Store::open_in_memory().await.unwrap();
        let (run, tasks) = seed(&store).await;
        let task = &tasks[0];
        assert!(store.claim_task(&task.id).await.unwrap());
        assert!(
            store
                .lease_model_call(&run.id, &task.id, 1, 1, 10, false)
                .await
                .unwrap()
        );
        assert!(
            store
                .requeue_task(&task.id, "storage fault", &CostActual::default())
                .await
                .unwrap()
        );
        let usage = store.budget_usage(&run.id).await.unwrap();
        assert_eq!(usage.model_calls, 1);
        assert_eq!(usage.reserved_calls, 0);
        assert_eq!(
            store.get_task(&task.id).await.unwrap().state,
            TaskState::Pending
        );
    }

    #[tokio::test]
    async fn interrupted_worker_recovery_respects_the_persisted_attempt_cap() {
        let store = Store::open_in_memory().await.unwrap();
        let (run, tasks) = seed(&store).await;
        let mut task = tasks[0].clone();
        task.id = TaskId::new();
        task.max_attempts = 1;
        store.enqueue_task(&task, None).await.unwrap();
        assert!(store.claim_task(&task.id).await.unwrap());
        assert!(
            store
                .lease_model_call(&run.id, &task.id, 1, 1, 10, false)
                .await
                .unwrap()
        );
        assert!(
            store
                .reconcile_interrupted(&run.id)
                .await
                .unwrap()
                .is_empty()
        );
        let failed = store.get_task(&task.id).await.unwrap();
        assert_eq!(failed.state, TaskState::Failed);
        assert_eq!(failed.failure, Some(FailureKind::Worker));
        assert_eq!(failed.actual_cost.model_calls, 1);
        assert!(!store.claim_task(&task.id).await.unwrap());
        assert_eq!(store.budget_usage(&run.id).await.unwrap().model_calls, 1);
    }

    #[tokio::test]
    async fn legacy_claims_do_not_reserve_or_charge_round_credits() {
        let store = Store::open_in_memory().await.unwrap();
        let (run, tasks) = seed(&store).await;
        let tool = enqueue_tool(
            &store,
            &tasks[0],
            TaskState::Blocked,
            vec![tasks[1].id.clone()],
        )
        .await;

        assert!(store.claim_task(&tool.id).await.unwrap());
        assert!(store.claim_task(&tasks[0].id).await.unwrap());
        assert_eq!(store.get_run(&run.id).await.unwrap().iterations, 0);
        assert_eq!(store.finish_partial_iteration(&run.id).await.unwrap(), None);
    }

    #[tokio::test]
    async fn successful_claims_and_retries_are_capped_by_rounds() {
        let store = Store::open_in_memory().await.unwrap();
        let (run, tasks) = seed(&store).await;
        assert!(store.claim_task_in_round(&tasks[0].id, 2, 1).await.unwrap());
        assert!(!store.claim_task_in_round(&tasks[0].id, 2, 1).await.unwrap());
        assert_eq!(store.get_run(&run.id).await.unwrap().iterations, 0);
        assert!(
            store
                .requeue_task(&tasks[0].id, "retry", &CostActual::default())
                .await
                .unwrap()
        );
        assert!(store.claim_task_in_round(&tasks[0].id, 2, 1).await.unwrap());
        assert_eq!(store.get_task(&tasks[0].id).await.unwrap().attempts, 2);
        assert_eq!(store.get_run(&run.id).await.unwrap().iterations, 1);
        assert!(!store.claim_task_in_round(&tasks[1].id, 2, 1).await.unwrap());
        assert_eq!(store.finish_partial_iteration(&run.id).await.unwrap(), None);
        // The legacy API does not impose the scheduler's round budget.
        assert!(store.claim_task(&tasks[1].id).await.unwrap());
    }

    #[tokio::test]
    async fn partial_round_cursor_survives_store_reopen() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("state.sqlite");
        let store = Store::open(&path).await.unwrap();
        let (run, tasks) = seed(&store).await;
        assert!(store.claim_task_in_round(&tasks[0].id, 2, 1).await.unwrap());
        store.pool().close().await;
        drop(store);

        let store = Store::open(&path).await.unwrap();
        assert_eq!(store.get_run(&run.id).await.unwrap().iterations, 0);
        assert!(store.claim_task_in_round(&tasks[1].id, 2, 1).await.unwrap());
        assert_eq!(store.get_run(&run.id).await.unwrap().iterations, 1);
        assert!(!store.claim_task_in_round(&tasks[2].id, 2, 1).await.unwrap());
    }

    #[tokio::test]
    async fn closing_partial_round_is_exactly_once() {
        let store = Store::open_in_memory().await.unwrap();
        let (run, tasks) = seed(&store).await;
        assert_eq!(store.finish_partial_iteration(&run.id).await.unwrap(), None);
        assert!(store.claim_task_in_round(&tasks[0].id, 3, 2).await.unwrap());
        assert_eq!(
            store.finish_partial_iteration(&run.id).await.unwrap(),
            Some(1)
        );
        assert_eq!(store.finish_partial_iteration(&run.id).await.unwrap(), None);
        assert!(store.claim_task_in_round(&tasks[1].id, 3, 2).await.unwrap());
        assert_eq!(
            store.finish_partial_iteration(&run.id).await.unwrap(),
            Some(2)
        );
        assert!(!store.claim_task_in_round(&tasks[2].id, 3, 2).await.unwrap());
    }

    #[tokio::test]
    async fn dependency_and_cancellation_rejections_do_not_charge_rounds() {
        let store = Store::open_in_memory().await.unwrap();
        let (run, tasks) = seed(&store).await;
        let mut dependent = tasks[2].clone();
        dependent.id = TaskId::new();
        dependent.depends_on = vec![tasks[0].id.clone()];
        dependent.state = TaskState::Blocked;
        store.enqueue_task(&dependent, None).await.unwrap();
        assert!(
            !store
                .claim_task_in_round(&dependent.id, 1, 3)
                .await
                .unwrap()
        );
        assert_eq!(store.get_run(&run.id).await.unwrap().iterations, 0);
        assert!(store.claim_task_in_round(&tasks[0].id, 1, 3).await.unwrap());
        store
            .complete_task(
                &tasks[0].id,
                TaskState::Completed,
                vec![],
                CostActual::default(),
                None,
            )
            .await
            .unwrap();
        assert!(
            store
                .claim_task_in_round(&dependent.id, 1, 3)
                .await
                .unwrap()
        );
        // Leave a pending task intact to exercise the claim's run-state gate.
        let mut guard = store.begin_write().await.unwrap();
        sqlx::query("UPDATE runs SET state = 'cancelled' WHERE id = ?")
            .bind(run.id.as_str())
            .execute(guard.conn())
            .await
            .unwrap();
        guard.commit().await.unwrap();
        assert!(!store.claim_task_in_round(&tasks[1].id, 1, 3).await.unwrap());
        assert_eq!(store.get_run(&run.id).await.unwrap().iterations, 2);
        assert_eq!(
            store.get_task(&tasks[1].id).await.unwrap().state,
            TaskState::Pending
        );
    }
}
