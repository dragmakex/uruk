//! The run loop: admission, dispatch, recovery, and stopping (SPEC §6, §9).

use super::executor::execute_task;
use super::limits::ConcurrencyLimits;
use crate::agents::{AgentContext, supervisor};
use crate::prompts::PromptRegistry;
use crate::provider::{Provider, UpstreamGate};
use crate::records::*;
use crate::store::Store;
use crate::{Error, Result};
use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;
use time::OffsetDateTime;
use tokio::task::JoinSet;
use tokio_util::sync::CancellationToken;

/// Model calls the final deliverable needs.
pub const FINAL_OUTPUT_CALLS: u32 = 1;

/// Scheduler configuration.
#[derive(Debug, Clone)]
pub struct SchedulerConfig {
    pub limits: ConcurrencyLimits,
    pub weights: supervisor::Weights,
    /// Model dispatch credits per logical research round, independent of the
    /// in-flight worker width in `limits`. Tools do not spend these credits.
    pub batch_size: usize,
    /// Attempts per task before it fails permanently. Only a store fault
    /// mid-task spends an attempt: a transient provider failure is waited
    /// out inside the adapter and never reaches the task, and a permanent
    /// provider refusal is final for it.
    pub max_attempts: u32,
}

impl Default for SchedulerConfig {
    fn default() -> Self {
        Self {
            limits: ConcurrencyLimits::default(),
            weights: supervisor::Weights::default(),
            batch_size: 4,
            max_attempts: 3,
        }
    }
}

/// How a run finished.
#[derive(Debug, Clone, serde::Serialize)]
pub struct RunSummary {
    pub run_id: RunId,
    pub state: RunState,
    pub stop_condition: Option<String>,
    pub iterations: u32,
    pub tasks_completed: u32,
    pub tasks_failed: u32,
    pub items: u32,
    pub reviews: u32,
    pub matches: u32,
    /// Tasks whose external effects are of unknown outcome (SPEC §9.2).
    pub uncertain_tasks: Vec<String>,
    /// Why the final deliverable was not produced, when it was not.
    pub final_output_skipped: Option<String>,
}

/// Drives a run to completion.
pub struct Scheduler {
    store: Store,
    provider: Arc<dyn Provider>,
    prompts: Arc<PromptRegistry>,
    config: SchedulerConfig,
    cancel: CancellationToken,
}

/// How often the watchers re-read the store.
const WATCH_INTERVAL: Duration = Duration::from_millis(250);

struct RunningTasks {
    joins: JoinSet<(TaskId, Result<super::TaskOutcome>)>,
    identities: HashMap<tokio::task::Id, (TaskId, Role)>,
    prefer_tool: bool,
}

impl RunningTasks {
    fn new() -> Self {
        Self {
            joins: JoinSet::new(),
            identities: HashMap::new(),
            prefer_tool: false,
        }
    }

    fn len(&self) -> usize {
        self.joins.len()
    }

    fn is_empty(&self) -> bool {
        self.joins.is_empty()
    }
}
/// Watches the run while it executes: a durable stop request (the web
/// API's stop route) reaches in-flight work through the cancellation token
/// (SPEC §9.2), and the provider's availability gate is mirrored into the
/// run's persisted timing facts, so a transient outage is recorded as a
/// pause that is visible to the UI and survivable across a restart.
struct RunWatch(tokio::task::JoinHandle<()>);

impl RunWatch {
    fn spawn(
        store: Store,
        run_id: RunId,
        cancel: CancellationToken,
        gate: Option<Arc<UpstreamGate>>,
    ) -> Self {
        Self(tokio::spawn(async move {
            loop {
                tokio::time::sleep(WATCH_INTERVAL).await;
                match store.get_run(&run_id).await {
                    Ok(run) if run.state == RunState::Cancelled => {
                        tracing::warn!("stop request observed; cancelling in-flight work");
                        cancel.cancel();
                        return;
                    }
                    Ok(_) => {}
                    Err(e) => tracing::debug!(error = %e, "run watch could not read run"),
                }
                if let Some(gate) = &gate
                    && let Err(e) = sync_provider_wait(&store, &run_id, gate).await
                {
                    tracing::debug!(error = %e, "run watch could not record the provider wait");
                }
            }
        }))
    }
}

impl Drop for RunWatch {
    fn drop(&mut self) {
        self.0.abort();
    }
}

/// Mirror the gate into the run's persisted pause: open it when the
/// upstream goes down, keep its note current, settle it when the upstream
/// serves again.
async fn sync_provider_wait(store: &Store, run_id: &RunId, gate: &UpstreamGate) -> Result<()> {
    let status = gate.status();
    let timing = store.run_timing(run_id).await?;
    match (status.unavailable_since(), timing.paused_since) {
        (Some(since), None) => {
            let note = status.last_fault().unwrap_or("provider unavailable");
            tracing::warn!(%note, "provider unavailable; the run's research clock is paused");
            store.begin_provider_wait(run_id, since, note).await
        }
        (Some(since), Some(_)) => {
            let note = status.last_fault().unwrap_or("provider unavailable");
            if timing.pause_note.as_deref() != Some(note) {
                store.begin_provider_wait(run_id, since, note).await?;
            }
            Ok(())
        }
        (None, Some(_)) => {
            tracing::info!("provider serving again; the run's research clock resumes");
            store
                .end_provider_wait(run_id, OffsetDateTime::now_utc())
                .await
                .map(|_| ())
        }
        (None, None) => Ok(()),
    }
}

impl Scheduler {
    pub fn new(store: Store, provider: Arc<dyn Provider>, config: SchedulerConfig) -> Self {
        Self {
            store,
            provider,
            prompts: Arc::new(PromptRegistry::new()),
            config,
            cancel: CancellationToken::new(),
        }
    }

    /// Token that cancels this run (SPEC §9.3).
    pub fn cancellation_token(&self) -> CancellationToken {
        self.cancel.clone()
    }

    /// Run until a stopping condition holds.
    ///
    /// Reconciles interrupted work first, so a resumed run does not duplicate
    /// records or blindly retry an uncertain external effect (SPEC §9.2).
    pub async fn run(&self, run_id: &RunId) -> Result<RunSummary> {
        if self.config.batch_size == 0 || self.config.batch_size > u32::MAX as usize {
            return Err(Error::validation(
                "scheduler batch_size must fit a nonzero u32",
            ));
        }
        // Recovery: reconcile anything left running by a previous process.
        let uncertain = self.store.reconcile_interrupted(run_id).await?;
        if !uncertain.is_empty() {
            tracing::warn!(
                count = uncertain.len(),
                "tasks with unknown external outcomes require review before retry"
            );
        }

        let run = self.store.get_run(run_id).await?;
        if run.state.is_terminal() {
            return Err(Error::validation(format!(
                "run {run_id} already finished ({}); nothing to resume",
                run.state.as_str()
            )));
        }

        let goal = self.store.current_goal(run_id).await?;
        let plan = match self.store.current_plan(run_id).await? {
            Some(p) => p,
            None => {
                let revision = self.store.next_plan_revision(run_id).await?;
                let plan = supervisor::build_plan(&goal, revision);
                self.store.insert_plan(&plan).await?;
                plan
            }
        };

        // Guarded transition: a stop request that lands between the
        // terminal check above and this point must win. When it does, the
        // loop below observes the cancelled state and winds down.
        if !self.store.mark_run_running(run_id).await? {
            tracing::warn!("run was cancelled while the scheduler was starting");
        }

        let gate = self.provider.upstream_gate();
        let watch = RunWatch::spawn(
            self.store.clone(),
            run_id.clone(),
            self.cancel.clone(),
            gate.clone(),
        );
        let work = self.cancel.child_token();
        let stop_condition = self.research(&goal, &plan, &work).await?;

        // A last research result may request a check after the final dispatch
        // credit was spent. Preserve it as explicitly unfinished, not absent.
        let iteration = self.store.get_run(run_id).await?.iterations;
        self.admit(&goal, &plan, iteration, 0).await?;
        // Final synthesis must see the checks a hard limit prevented, rather
        // than discovering their cancellation only after writing its answer.
        self.store.cancel_pending_tasks(run_id).await?;

        // The final deliverable draws on the output reserve and runs only if
        // permitted and budgeted; when it cannot, that is recorded (SPEC §6).
        let skipped = self
            .final_output(run_id, &goal, &plan, &stop_condition, &work)
            .await?;

        // A stop request that landed during the final meta-review wins over
        // the condition the loop stopped on.
        let mut stop_condition = if self.cancel.is_cancelled() {
            StopCondition::Cancelled
        } else {
            stop_condition
        };

        // The watch must not reopen a pause after the run is over; settle
        // any wait that was still open (a stop during an outage).
        drop(watch);
        self.store
            .end_provider_wait(run_id, OffsetDateTime::now_utc())
            .await?;

        let mut state = match stop_condition {
            StopCondition::Cancelled => RunState::Cancelled,
            StopCondition::BudgetExhausted => RunState::BudgetExhausted,
            // A scientifically negative result is still a completed run.
            _ => RunState::Completed,
        };

        // Guarded write: a durable stop that the watcher has not observed
        // yet is already recorded as `cancelled`, and must not be overwritten.
        if !self
            .store
            .finish_run(run_id, state, stop_condition.clone())
            .await?
        {
            tracing::warn!("stop request observed at completion; the run is cancelled");
            self.cancel.cancel();
            state = RunState::Cancelled;
            stop_condition = StopCondition::Cancelled;
        }
        self.summarize(run_id, state, Some(stop_condition), uncertain, skipped)
            .await
    }

    /// Keep the runnable window full without waiting for unrelated tasks.
    /// Model-round credits are durable; accepted tools drain separately.
    async fn research(
        &self,
        goal: &Goal,
        plan: &Plan,
        work: &CancellationToken,
    ) -> Result<StopCondition> {
        let run_id = &goal.run_id;
        let width = self.config.limits.global_max();
        let ceiling = goal
            .budget
            .max_model_calls
            .saturating_sub(goal.budget.reserve_calls_for_output);
        let mut running = RunningTasks::new();
        let mut stopping = None;
        let mut checkpoint = self.store.get_run(run_id).await?.iterations;

        // Even a storage failure must not drop JoinSet and abort useful
        // siblings. Drain their outcomes before returning the first fault;
        // failed settlements remain durable running work for reconciliation.
        let result = async {
            loop {
                let run = self.store.get_run(run_id).await?;
                if self.cancel.is_cancelled() || run.state == RunState::Cancelled {
                    self.cancel.cancel();
                    stopping = Some(StopCondition::Cancelled);
                } else if stopping.is_none() && run.iterations >= goal.budget.max_iterations {
                    stopping = Some(StopCondition::RoundsCompleted);
                }

                let mut blocked = None;
                if !self.cancel.is_cancelled() {
                    self.admit(
                        goal,
                        plan,
                        run.iterations,
                        if stopping.is_none() {
                            width.saturating_sub(running.len()).saturating_mul(2)
                        } else {
                            0
                        },
                    )
                    .await?;
                    blocked = self
                        .start_ready(goal, plan, work, ceiling, stopping.is_some(), &mut running)
                        .await?;
                }
                if stopping.is_none() {
                    let run = self.store.get_run(run_id).await?;
                    if run.iterations >= goal.budget.max_iterations {
                        stopping = Some(StopCondition::RoundsCompleted);
                    } else if running.is_empty() && blocked.is_none() {
                        let usage = self.store.budget_usage(run_id).await?;
                        if let Some(condition) = supervisor::should_stop(
                            &self.store,
                            run_id,
                            goal,
                            &usage,
                            run.iterations,
                        )
                        .await?
                        {
                            stopping = Some(condition);
                        } else if let Some(iteration) =
                            self.store.finish_partial_iteration(run_id).await?
                        {
                            // A partially filled round can be quiescent because
                            // its input-less trials already ran. Advance it once
                            // before considering another stochastic trial.
                            self.snapshot(run_id, iteration).await?;
                            checkpoint = iteration;
                            continue;
                        } else {
                            stopping = Some(StopCondition::WorkExhausted);
                        }
                    }
                }

                if running.is_empty() {
                    if let Some(condition) = stopping.clone().filter(|_| blocked.is_none()) {
                        self.store.finish_partial_iteration(run_id).await?;
                        let iteration = self.store.get_run(run_id).await?.iterations;
                        if iteration > checkpoint {
                            self.snapshot(run_id, iteration).await?;
                        }
                        return Ok(condition);
                    } else if let Some(task) = blocked {
                        // No local worker can release this resource (the limits
                        // may be shared). Wait without abandoning the task, and
                        // still let a durable or local stop interrupt the wait.
                        let tool = task
                            .payload
                            .as_ref()
                            .and_then(|p| p["request"]["program"].as_str());
                        let permit = tokio::select! {
                            biased;
                            _ = work.cancelled() => continue,
                            permit = self.config.limits.acquire(task.role, tool) => permit,
                        };
                        if self
                            .store
                            .claim_task_in_round(
                                &task.id,
                                self.config.batch_size,
                                goal.budget.max_iterations,
                            )
                            .await?
                        {
                            let task = self.store.get_task(&task.id).await?;
                            self.start_task(goal, plan, task, work, ceiling, permit, &mut running)
                                .await?;
                        }
                    }
                } else {
                    // Commit before the next refill: only durable results may
                    // unlock a dependent task or change Supervisor selection.
                    self.settle_next(&mut running).await?;
                    let iteration = self.store.get_run(run_id).await?.iterations;
                    if iteration > checkpoint && iteration < goal.budget.max_iterations {
                        self.snapshot(run_id, iteration).await?;
                        checkpoint = iteration;
                    }
                }
            }
        }
        .await;
        let mut result = result;
        while !running.is_empty() {
            if let Err(error) = self.settle_next(&mut running).await
                && result.is_ok()
            {
                result = Err(error);
            }
        }
        result
    }

    async fn deliverable_done(&self, run_id: &RunId) -> Result<bool> {
        Ok(self.store.list_tasks(run_id).await?.iter().any(|t| {
            t.role == Role::MetaReview
                && t.strategy == "deliverable"
                && t.state == TaskState::Completed
        }))
    }

    /// Produce the final deliverable after the loop, if not already done.
    /// Returns the reason it was skipped, if it was.
    ///
    /// The deliverable is one more model call under the same bounds as the
    /// rest of the run. It is not re-run when an attempt at it already failed
    /// during the loop (that failure is reported instead).
    async fn final_output(
        &self,
        run_id: &RunId,
        goal: &Goal,
        plan: &Plan,
        stop: &StopCondition,
        cancel: &CancellationToken,
    ) -> Result<Option<String>> {
        if !plan.roles.iter().any(|r| r == Role::MetaReview.as_str()) {
            return Ok(None);
        }
        if self.deliverable_done(run_id).await? {
            return Ok(None);
        }

        let failed_deliverable = self
            .store
            .list_tasks(run_id)
            .await?
            .into_iter()
            .filter(|t| {
                t.role == Role::MetaReview
                    && t.strategy == "deliverable"
                    && t.state == TaskState::Failed
            })
            .max_by_key(|t| t.finished_at);

        let skip_reason = if matches!(stop, StopCondition::Cancelled) {
            Some("run was cancelled before the final meta-review".to_string())
        } else if let Some(failed) = failed_deliverable {
            Some(format!(
                "final meta-review already attempted and failed: {}",
                failed
                    .error
                    .unwrap_or_else(|| "no error recorded".to_string())
            ))
        } else if !self
            .store
            .can_afford_final_output(
                run_id,
                &CostReservation {
                    model_calls: FINAL_OUTPUT_CALLS,
                },
                &goal.budget,
            )
            .await?
        {
            Some(format!(
                "budget cannot cover the {FINAL_OUTPUT_CALLS} call(s) the final meta-review needs"
            ))
        } else {
            None
        };

        if let Some(reason) = skip_reason {
            self.record_skip(run_id, &reason).await?;
            return Ok(Some(reason));
        }

        let work = supervisor::deliverable_work(goal, &self.config.weights);
        let key = format!("{}:meta_review:deliverable:final", plan.id);
        let task = self.build_task(run_id, goal, plan, &work, &key)?;
        let task_id = self.store.enqueue_task(&task, Some(&key)).await?;
        if task_id == task.id {
            if let Err(Error::Budget(reason)) = self
                .store
                .reserve_budget(run_id, &task.id, &task.reservation, &goal.budget, true)
                .await
            {
                self.store
                    .complete_task(
                        &task.id,
                        TaskState::Cancelled,
                        vec![],
                        CostActual::default(),
                        Some(format!("not admitted: {reason}")),
                    )
                    .await?;
                self.record_skip(run_id, &reason).await?;
                return Ok(Some(reason));
            }
            self.store
                .insert_decision(&supervisor::scheduling_decision(run_id, &work, &task.id))
                .await?;
        }

        // Ordinary work has drained. The deliverable alone may spend the
        // output reserve, and does not consume a research-round credit.
        let permit = tokio::select! {
            biased;
            _ = cancel.cancelled() => {
                let reason = "run was cancelled before the final meta-review";
                self.store.cancel_pending_tasks(run_id).await?;
                self.record_skip(run_id, reason).await?;
                return Ok(Some(reason.to_string()));
            }
            permit = self.config.limits.acquire(task.role, None) => permit,
        };
        if self.store.claim_task(&task_id).await? {
            let mut running = RunningTasks::new();
            self.start_task(
                goal,
                plan,
                self.store.get_task(&task_id).await?,
                cancel,
                goal.budget.max_model_calls,
                permit,
                &mut running,
            )
            .await?;
            self.settle_next(&mut running).await?;
        }

        // The deliverable ran under the same bounds as the rest of the run;
        // when it did not complete, say why rather than leaving a cancelled
        // task with no reason.
        let task = self.store.get_task(&task_id).await?;
        if task.state == TaskState::Completed {
            return Ok(None);
        }
        let reason = if task.state == TaskState::Cancelled && self.cancel.is_cancelled() {
            "run was cancelled during the final meta-review".to_string()
        } else {
            format!(
                "final meta-review {}: {}",
                task.state.as_str(),
                task.error
                    .unwrap_or_else(|| "no error recorded".to_string())
            )
        };
        self.record_skip(run_id, &reason).await?;
        Ok(Some(reason))
    }

    async fn record_skip(&self, run_id: &RunId, reason: &str) -> Result<()> {
        self.store
            .insert_decision(&Decision {
                id: DecisionId::new(),
                schema_version: SCHEMA_VERSION,
                run_id: run_id.clone(),
                kind: DecisionKind::Stop,
                actor: Actor::System,
                reason: format!("final meta-review skipped: {reason}"),
                referenced: vec![],
                payload: serde_json::json!({ "final_output_skipped": reason }),
                created_at: OffsetDateTime::now_utc(),
            })
            .await
    }

    /// Ask the Supervisor for work and persist it before dispatch (SPEC §6).
    async fn admit(&self, goal: &Goal, plan: &Plan, iteration: u32, limit: usize) -> Result<usize> {
        let run_id = &goal.run_id;
        let mut work = supervisor::select_work(
            &self.store,
            run_id,
            goal,
            plan,
            &self.config.weights,
            limit,
            iteration,
        )
        .await?;

        let ceiling = goal
            .budget
            .max_model_calls
            .saturating_sub(goal.budget.reserve_calls_for_output);
        let usage = self.store.budget_usage(run_id).await?;
        let mut available_calls = ceiling.saturating_sub(usage.committed_calls());
        let mut admitted = 0;
        let mut model_work = 0;
        // Record every selected approved check first, even when the tool lane
        // is occupied or all model-call capacity is temporarily reserved.
        work.sort_by_key(|item| item.role != Role::Tool);
        for item in work {
            // The idempotency key names the work and the scheduling round.
            // Restart within a round reuses the task; a later round proposing
            // the same input-less work (another generation, another
            // synthesis) is a distinct stochastic trial with its own identity
            // and seed (SPEC §9.2).
            let dedupe = format!(
                "{}:{}:{}:{}:iter{iteration}:trial{}",
                plan.id,
                item.role.as_str(),
                item.strategy,
                item.input_refs.join(","),
                item.payload
                    .as_ref()
                    .and_then(|payload| payload.get("trial"))
                    .unwrap_or(&serde_json::Value::Null),
            );
            let task = self.build_task(run_id, goal, plan, &item, &dedupe)?;
            if task.reservation.model_calls > 0
                && (self.cancel.is_cancelled() || model_work == limit)
            {
                continue;
            }
            if task.reservation.model_calls > available_calls {
                continue;
            }

            let task_id = self.store.enqueue_task(&task, Some(&dedupe)).await?;
            if task_id != task.id {
                // Identical work already exists in this round; nothing new.
                continue;
            }

            // Reserve budget before dispatch; a refusal simply means this work
            // does not get admitted (SPEC §6).
            match self
                .store
                .reserve_budget(run_id, &task.id, &task.reservation, &goal.budget, false)
                .await
            {
                Ok(()) => {}
                Err(Error::Budget(reason)) => {
                    tracing::info!(task = %task.id, %reason, "work not admitted: budget");
                    self.store
                        .complete_task(
                            &task.id,
                            TaskState::Cancelled,
                            vec![],
                            CostActual::default(),
                            Some(format!("not admitted: {reason}")),
                        )
                        .await?;
                    continue;
                }
                Err(e) => return Err(e),
            }

            available_calls = available_calls.saturating_sub(task.reservation.model_calls);
            let decision = supervisor::scheduling_decision(run_id, &item, &task.id);
            self.store.insert_decision(&decision).await?;
            admitted += 1;
            if task.reservation.model_calls > 0 {
                model_work += 1;
            }
        }
        Ok(admitted)
    }

    fn build_task(
        &self,
        run_id: &RunId,
        goal: &Goal,
        plan: &Plan,
        work: &supervisor::WorkItem,
        identity: &str,
    ) -> Result<Task> {
        // Reserve every call this task can make before admission, rather
        // than discovering a multi-pair proximity task is unaffordable midway.
        let calls = match (work.role, work.strategy.as_str()) {
            (Role::Tool, _) | (Role::Search, "acquire") => 0,
            (Role::Proximity, "cluster") => {
                let bound = if work.input_refs.is_empty() {
                    6
                } else {
                    let n = work.input_refs.len();
                    n.saturating_mul(n.saturating_sub(1))
                        .saturating_div(2)
                        .min(6) as u32
                };
                match work
                    .payload
                    .as_ref()
                    .and_then(|payload| payload.get("model_calls"))
                {
                    Some(value) => value
                        .as_u64()
                        .and_then(|n| u32::try_from(n).ok())
                        .filter(|n| *n <= bound)
                        .ok_or_else(|| {
                            Error::validation(format!(
                                "proximity model_calls must be an integer from 0 to {bound}"
                            ))
                        })?,
                    None => bound,
                }
            }
            (_, "debate") => goal.budget.max_debate_turns.clamp(1, 10),
            _ => 1,
        };

        Ok(Task {
            id: TaskId::new(),
            schema_version: SCHEMA_VERSION,
            run_id: run_id.clone(),
            role: work.role,
            strategy: work.strategy.clone(),
            goal_id: goal.id.clone(),
            plan_id: plan.id.clone(),
            input_hash: ContentHash::of_str(identity),
            input_refs: work.input_refs.clone(),
            prompt_id: None,
            prompt_hash: None,
            model: Some(self.provider.default_model().to_string()),
            provider: Some(self.provider.name().to_string()),
            payload: work.payload.clone(),
            feedback_id: None,
            depends_on: vec![],
            priority: work.priority,
            priority_rationale: work.rationale.clone(),
            permissions: goal.permissions.clone(),
            reservation: CostReservation { model_calls: calls },
            state: TaskState::Pending,
            attempts: 0,
            max_attempts: self.config.max_attempts,
            // A persisted seed keeps sampled choices stable across resume,
            // and distinct across trials (SPEC §6, §9.2).
            seed: derive_seed(identity),
            output_refs: vec![],
            actual_cost: CostActual::default(),
            error: None,
            failure: None,
            created_at: OffsetDateTime::now_utc(),
            started_at: None,
            finished_at: None,
        })
    }

    /// Start only ready tasks whose resource permits are available now.
    /// Pending dependencies and busy tools never occupy the runnable window.
    async fn start_ready(
        &self,
        goal: &Goal,
        plan: &Plan,
        work: &CancellationToken,
        ceiling: u32,
        non_model_only: bool,
        running: &mut RunningTasks,
    ) -> Result<Option<Task>> {
        let width = self.config.limits.global_max();
        if running.len() >= width || work.is_cancelled() {
            return Ok(None);
        }
        // Scan past resource-blocked tasks rather than letting a high-priority
        // tool backlog hide runnable model work further down the queue.
        let mut ready = self.store.ready_tasks(&goal.run_id, u32::MAX).await?;
        let mut tools_running = running
            .identities
            .values()
            .filter(|(_, role)| *role == Role::Tool)
            .count();
        // Keep both lanes moving: seed an idle tool lane, but leave one
        // shared slot for models. A one-worker runtime alternates lanes.
        let tools_first = if width == 1 {
            running.prefer_tool
        } else {
            tools_running == 0
        };
        ready.sort_by_key(|task| (task.role == Role::Tool) != tools_first);
        let mut blocked = None;
        for task in ready {
            if non_model_only && task.reservation.model_calls > 0 {
                continue;
            }
            if task.role == Role::Tool && !non_model_only && width > 1 && tools_running >= width - 1
            {
                continue;
            }
            if running.len() >= width || work.is_cancelled() {
                break;
            }
            let tool = task
                .payload
                .as_ref()
                .and_then(|p| p["request"]["program"].as_str());
            let Some(permit) = self.config.limits.try_acquire(task.role, tool) else {
                if blocked.is_none() {
                    blocked = Some(task);
                }
                continue;
            };
            if !self
                .store
                .claim_task_in_round(&task.id, self.config.batch_size, goal.budget.max_iterations)
                .await?
            {
                continue;
            }
            let task = self.store.get_task(&task.id).await?;
            if task.role == Role::Tool {
                tools_running += 1;
            }
            self.start_task(goal, plan, task, work, ceiling, permit, running)
                .await?;
        }
        Ok(blocked)
    }

    #[allow(clippy::too_many_arguments)]
    async fn start_task(
        &self,
        goal: &Goal,
        plan: &Plan,
        task: Task,
        work: &CancellationToken,
        ceiling: u32,
        permit: super::limits::Permits,
        running: &mut RunningTasks,
    ) -> Result<()> {
        let (feedback, decisions) = tokio::try_join!(
            self.store.latest_feedback(&goal.run_id),
            self.store
                .list_decisions_of_kind(&goal.run_id, DecisionKind::MetaFeedback),
        )?;
        let overview_hints = decisions
            .iter()
            .rev()
            .find_map(|d| d.payload["underexplored"].as_array())
            .map(|a| {
                a.iter()
                    .filter_map(|v| v.as_str().map(str::to_string))
                    .collect()
            })
            .unwrap_or_default();

        let mut ctx = AgentContext::new(
            self.store.clone(),
            self.provider.clone(),
            self.prompts.clone(),
            goal.run_id.clone(),
            goal.clone(),
            plan.clone(),
            task.permissions.clone(),
            task.seed,
            work.clone(),
        );
        ctx.feedback = feedback;
        ctx.overview_hints = overview_hints;
        ctx.model = task.model.clone();
        ctx.set_call_allowance(&task, ceiling);

        let task_id = task.id.clone();
        let role = task.role;
        let handle = running.joins.spawn(async move {
            let _permit = permit;
            let outcome = execute_task(&ctx, &task).await;
            (task.id, outcome)
        });
        running.identities.insert(handle.id(), (task_id, role));
        running.prefer_tool = role != Role::Tool;
        Ok(())
    }

    async fn settle_next(&self, running: &mut RunningTasks) -> Result<()> {
        let Some(joined) = running.joins.join_next_with_id().await else {
            return Ok(());
        };
        let (worker_id, task_id, result) = match joined {
            Ok((worker_id, (task_id, result))) => (worker_id, task_id, result),
            Err(error) => {
                let (task_id, _) = running.identities.remove(&error.id()).ok_or_else(|| {
                    Error::validation("worker exited without a durable task identity")
                })?;
                self.store
                    .settle_worker_loss(
                        &task_id,
                        error.is_cancelled(),
                        &format!("task worker failed: {error}"),
                    )
                    .await?;
                return Ok(());
            }
        };
        running.identities.remove(&worker_id);
        match result {
            Ok(outcome) => {
                self.store
                    .commit_task(
                        &task_id,
                        outcome.state,
                        &outcome.batch,
                        outcome.cost,
                        outcome.error,
                        outcome.failure,
                    )
                    .await?;
            }
            Err(e @ Error::Storage(_)) | Err(e @ Error::Migration(_)) => {
                let requeued = self
                    .store
                    .requeue_task(&task_id, &e.to_string(), &CostActual::default())
                    .await?;
                if !requeued {
                    tracing::warn!(task = %task_id, error = %e, "task failed permanently");
                }
            }
            Err(e) => {
                self.store
                    .settle_worker_loss(&task_id, false, &e.to_string())
                    .await?;
            }
        }
        Ok(())
    }

    /// Persist a campaign snapshot for scheduler feedback (SPEC §6).
    async fn snapshot(&self, run_id: &RunId, iteration: u32) -> Result<()> {
        let items = self.store.list_items(run_id).await?;
        let reviews = self.store.list_reviews(run_id).await?;
        let matches = self.store.list_matches(run_id).await?;
        let tasks = self.store.list_tasks(run_id).await?;
        let usage = self.store.budget_usage(run_id).await?;
        let evidence = self.store.list_evidence(run_id).await?;
        let counts = self.store.review_counts(run_id).await?;

        let awaiting = items
            .iter()
            .filter(|i| i.kind.is_rankable() && !counts.contains_key(i.id.as_str()))
            .count() as u32;

        // Strategy accounting, so contribution is visible per strategy rather
        // than only as an aggregate (2025 §§3.2-3.3).
        let mut by_strategy: std::collections::BTreeMap<(String, String), StrategyOutcome> =
            Default::default();
        for task in &tasks {
            let key = (task.role.as_str().to_string(), task.strategy.clone());
            let entry = by_strategy.entry(key).or_insert_with(|| StrategyOutcome {
                role: task.role.as_str().to_string(),
                strategy: task.strategy.clone(),
                attempts: 0,
                successes: 0,
                produced_winners: 0,
                model_calls: 0,
                tokens: 0,
            });
            entry.attempts += 1;
            if task.state == TaskState::Completed {
                entry.successes += 1;
            }
            entry.model_calls += task.actual_cost.model_calls;
            entry.tokens += task.actual_cost.total_tokens();
        }

        // Count items produced by each strategy that later won a match.
        for m in &matches {
            let winner = match m.outcome {
                MatchOutcome::WinA => Some(&m.item_a),
                MatchOutcome::WinB => Some(&m.item_b),
                _ => None,
            };
            if let Some(winner_id) = winner
                && let Some(item) = items.iter().find(|i| &i.id == winner_id)
                && let Author::Agent { role, strategy } = &item.author
                && let Some(entry) = by_strategy.get_mut(&(role.clone(), strategy.clone()))
            {
                entry.produced_winners += 1;
            }
        }

        // Objection types are tracked separately from debate wins, so the
        // scheduler is not optimized for Elo alone (SPEC §6).
        let (mut novelty, mut feasibility) = (0, 0);
        for review in &reviews {
            for objection in &review.objections {
                let text = objection.description.to_ascii_lowercase();
                if text.contains("novel") {
                    novelty += 1;
                }
                if text.contains("feasib") || text.contains("practical") {
                    feasibility += 1;
                }
            }
        }

        let snapshot = CampaignSnapshot {
            iteration,
            ratings: match self.store.current_plan(run_id).await? {
                Some(plan) => Some(self.store.leaderboard(run_id, &plan.id).await?),
                None => None,
            },
            items_generated: items.len() as u32,
            items_awaiting_review: awaiting,
            reviews_completed: reviews.len() as u32,
            matches_completed: matches.len() as u32,
            clusters: self.store.list_clusters(run_id).await?.len() as u32,
            task_failures: tasks
                .iter()
                .filter(|t| t.state == TaskState::Failed)
                .count() as u32,
            model_calls: usage.model_calls,
            tokens: usage.tokens,
            outcomes_by_strategy: by_strategy.into_values().collect(),
            novelty_objections: novelty,
            feasibility_objections: feasibility,
            external_evidence_items: evidence.iter().filter(|e| e.kind.is_empirical()).count()
                as u32,
        };
        self.store.insert_snapshot(run_id, &snapshot).await
    }

    async fn summarize(
        &self,
        run_id: &RunId,
        state: RunState,
        stop: Option<StopCondition>,
        uncertain: Vec<TaskId>,
        final_output_skipped: Option<String>,
    ) -> Result<RunSummary> {
        let tasks = self.store.list_tasks(run_id).await?;
        let run = self.store.get_run(run_id).await?;

        Ok(RunSummary {
            run_id: run_id.clone(),
            state,
            stop_condition: stop.map(|s| s.as_str().to_string()),
            iterations: run.iterations,
            tasks_completed: tasks
                .iter()
                .filter(|t| t.state == TaskState::Completed)
                .count() as u32,
            tasks_failed: tasks
                .iter()
                .filter(|t| t.state == TaskState::Failed)
                .count() as u32,
            items: self.store.list_items(run_id).await?.len() as u32,
            reviews: self.store.list_reviews(run_id).await?.len() as u32,
            matches: self.store.list_matches(run_id).await?.len() as u32,
            uncertain_tasks: uncertain.into_iter().map(|t| t.0).collect(),
            final_output_skipped,
        })
    }
}

/// Derive a stable seed from a task's identity.
///
/// The same work in the same round draws the same sample on resume, so a
/// replayed comparison presents candidates in the same order; a different
/// round is a different trial with a different seed (SPEC §6, §9.2).
fn derive_seed(identity: &str) -> u64 {
    let hash = ContentHash::of_str(identity);
    let bytes = hash.as_str().as_bytes();
    let mut seed = 0u64;
    for &b in bytes.iter().take(16) {
        seed = seed.wrapping_mul(31).wrapping_add(b as u64);
    }
    seed
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn seed_is_stable_for_the_same_work_and_distinct_across_rounds() {
        let a = derive_seed("plan:generation:literature::iter1");
        let b = derive_seed("plan:generation:literature::iter1");
        assert_eq!(a, b, "resume must derive the same seed");

        let c = derive_seed("plan:generation:literature::iter2");
        assert_ne!(a, c, "a later trial must not reuse the seed");
    }
}
