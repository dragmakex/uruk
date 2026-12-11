mod common;

use common::*;
use std::sync::Arc;
use std::time::Duration;
use time::OffsetDateTime;
use tokio::sync::{Semaphore, mpsc};
use tokio::task::JoinHandle;
use tokio_util::sync::CancellationToken;
use uruk::provider::{ChatRequest, ChatResponse, MockProvider, Provider};
use uruk::records::*;
use uruk::runtime::{ConcurrencyLimits, RunSummary, Scheduler, SchedulerConfig};
use uruk::store::Store;
use uruk::tools::ExecRequest;

const DEADLOCK_TIMEOUT: Duration = Duration::from_secs(5);
const REQUESTING_ITEM: &str = "candidate requesting the retained computation";
const WITNESS_ITEM: &str = "unrelated admission progress witness";
const COMPUTATION: &str = "printf '%s\\n' \"$((6 * 7))\"";

type RunningScheduler = JoinHandle<uruk::Result<RunSummary>>;

#[derive(Debug)]
struct GatedCall {
    prompt: String,
    release: Arc<Semaphore>,
    tasks: Vec<Task>,
    experiments: Vec<Experiment>,
    evidence: Vec<Evidence>,
}

impl GatedCall {
    fn release(self) {
        self.release.add_permits(1);
    }
}

#[derive(Debug)]
struct GatedProvider {
    inner: Arc<MockProvider>,
    store: Store,
    run_id: RunId,
    calls: mpsc::UnboundedSender<GatedCall>,
}

impl GatedProvider {
    fn new(f: &Fixture) -> (Arc<Self>, mpsc::UnboundedReceiver<GatedCall>) {
        let (calls, receiver) = mpsc::unbounded_channel();
        (
            Arc::new(Self {
                inner: f.provider.clone(),
                store: f.store.clone(),
                run_id: f.run_id.clone(),
                calls,
            }),
            receiver,
        )
    }
}

#[async_trait::async_trait]
impl Provider for GatedProvider {
    fn name(&self) -> &str {
        self.inner.name()
    }

    fn default_model(&self) -> &str {
        self.inner.default_model()
    }

    async fn complete(&self, request: ChatRequest) -> uruk::Result<ChatResponse> {
        let prompt = request.rendered();
        let response = self.inner.complete(request).await;
        let release = Arc::new(Semaphore::new(0));
        self.calls
            .send(GatedCall {
                prompt,
                release: release.clone(),
                tasks: self.store.list_tasks(&self.run_id).await?,
                experiments: self.store.list_experiments(&self.run_id).await?,
                evidence: self.store.list_evidence(&self.run_id).await?,
            })
            .expect("test still receives provider calls");
        release.acquire().await.expect("gate remains open").forget();
        response
    }
}

fn empty_review() -> String {
    serde_json::json!({
        "verdict": "pass",
        "assessment_text": "completed controlled review",
        "evidence": [],
        "objections": [],
        "unknowns": [],
        "next_actions": []
    })
    .to_string()
}

fn requested_computation() -> String {
    serde_json::json!({
        "verdict": "pass",
        "assessment_text": "request a contained arithmetic computation",
        "evidence": [],
        "objections": [],
        "unknowns": [],
        "next_actions": [],
        "execution_requests": [{
            "program": "sh",
            "args": ["-c", COMPUTATION],
            "inputs": [],
            "purpose": "compute six times seven",
            "target_claim": "the computed value is 42"
        }]
    })
    .to_string()
}

async fn isolated_fixture(roles: &[Role], iterations: u32) -> Fixture {
    let provider = MockProvider::new()
        .rule(anchor::META_DELIVERABLE, synthesis_json())
        .rule(anchor::META_REVIEW, meta_review_json())
        .rule(anchor::META_OVERVIEW, overview_json())
        .rule_with(REQUESTING_ITEM, |prompt| {
            if prompt.contains(anchor::REFLECTION_DEEP) {
                requested_computation()
            } else {
                empty_review()
            }
        })
        .default_reply(empty_review());
    let mut f = fixture_with(provider, |goal| {
        goal.permissions.execute = true;
        goal.permissions.allowed_tools = vec!["sh".into()];
        goal.budget.max_model_calls = 100;
        goal.budget.max_iterations = iterations;
        goal.budget.reserve_calls_for_output = 1;
    })
    .await;
    f.plan.id = PlanId::new();
    f.plan.revision += 1;
    f.plan.roles = roles.iter().map(|role| role.as_str().to_string()).collect();
    f.store.insert_plan(&f.plan).await.unwrap();
    f
}

fn pending_task(f: &Fixture, role: Role, strategy: &str, inputs: Vec<String>) -> Task {
    Task {
        id: TaskId::new(),
        schema_version: SCHEMA_VERSION,
        run_id: f.run_id.clone(),
        role,
        strategy: strategy.into(),
        goal_id: f.goal.id.clone(),
        plan_id: f.plan.id.clone(),
        input_refs: inputs,
        input_hash: ContentHash::of_str("tool queue retention regression"),
        prompt_id: None,
        prompt_hash: None,
        model: None,
        provider: Some("mock".into()),
        payload: None,
        feedback_id: None,
        depends_on: vec![],
        priority: 1.0,
        priority_rationale: "controlled queue retention regression".into(),
        permissions: f.goal.permissions.clone(),
        reservation: CostReservation {
            model_calls: u32::from(role != Role::Tool),
        },
        state: TaskState::Pending,
        attempts: 0,
        max_attempts: 1,
        seed: 42,
        output_refs: vec![],
        actual_cost: CostActual::default(),
        error: None,
        failure: None,
        created_at: OffsetDateTime::now_utc(),
        started_at: None,
        finished_at: None,
    }
}

async fn enqueue(f: &Fixture, task: &Task) {
    f.store.enqueue_task(task, None).await.unwrap();
    f.store
        .reserve_budget(
            &f.run_id,
            &task.id,
            &task.reservation,
            &f.goal.budget,
            false,
        )
        .await
        .unwrap();
}

async fn enqueue_review(f: &Fixture, title: &str, priority: f64) -> Task {
    let item = seed_item(f, title).await;
    let mut task = pending_task(f, Role::Reflection, "initial", vec![item.id.0]);
    task.priority = priority;
    enqueue(f, &task).await;
    task
}

async fn enqueue_tool(f: &Fixture) -> Task {
    let item = seed_item(f, "target of the queued arithmetic computation").await;
    let mut task = pending_task(f, Role::Tool, "exec", vec![item.id.0.clone()]);
    task.payload = Some(serde_json::json!({
        "request": ExecRequest::new("sh", vec!["-c".into(), COMPUTATION.into()]),
        "target_item": item.id,
        "target_claim": "the computed value is 42",
        "purpose": "compute six times seven"
    }));
    enqueue(f, &task).await;
    task
}

async fn enqueue_requesting_item(f: &Fixture) -> ResearchItem {
    let item = seed_item(f, REQUESTING_ITEM).await;
    seed_review(f, &item).await;
    let task = pending_task(
        f,
        Role::Reflection,
        "deep_verification",
        vec![item.id.0.clone()],
    );
    enqueue(f, &task).await;
    item
}

fn start(
    f: &Fixture,
    provider: Arc<GatedProvider>,
    limits: ConcurrencyLimits,
    capacity: usize,
) -> (CancellationToken, RunningScheduler) {
    let scheduler = Scheduler::new(
        f.store.clone(),
        provider,
        SchedulerConfig {
            limits,
            batch_size: capacity,
            ..Default::default()
        },
    );
    let cancel = scheduler.cancellation_token();
    let run_id = f.run_id.clone();
    let handle = tokio::spawn(async move { scheduler.run(&run_id).await });
    (cancel, handle)
}

async fn next_call(calls: &mut mpsc::UnboundedReceiver<GatedCall>) -> GatedCall {
    tokio::time::timeout(DEADLOCK_TIMEOUT, calls.recv())
        .await
        .expect("scheduler did not start the next ready model task")
        .expect("provider event channel remains open")
}

async fn finish(handle: RunningScheduler) -> RunSummary {
    tokio::time::timeout(DEADLOCK_TIMEOUT, handle)
        .await
        .expect("scheduler did not settle its work")
        .expect("scheduler task did not panic")
        .expect("scheduler completed successfully")
}

fn retained_tool(call: &GatedCall) -> &Task {
    let tools: Vec<_> = call
        .tasks
        .iter()
        .filter(|task| task.role == Role::Tool)
        .collect();
    assert_eq!(
        tools.len(),
        1,
        "the approved request must be durably queued"
    );
    let tool = tools[0];
    assert_eq!(tool.state, TaskState::Pending, "{tool:?}");
    assert_eq!(tool.attempts, 0, "a busy tool lane must defer execution");
    tool
}

async fn assert_computation_committed(f: &Fixture, call: &GatedCall, tool_id: &TaskId) {
    let tool = call.tasks.iter().find(|task| &task.id == tool_id).unwrap();
    assert_eq!(tool.state, TaskState::Completed, "{tool:?}");
    assert_eq!(tool.actual_cost.tool_executions, 1);
    let evidence = call
        .evidence
        .iter()
        .find(|evidence| evidence.produced_by.as_ref() == Some(tool_id))
        .expect("the completed task and its evidence commit before the model starts");
    assert_eq!(evidence.kind, EvidenceKind::ComputationalResult);
    let experiment = call
        .experiments
        .iter()
        .find(|experiment| experiment.evidence_ids.contains(&evidence.id))
        .expect("the evidence and experiment commit together");
    let execution = experiment.execution.as_ref().unwrap();
    assert_eq!(execution.exit_status, 0);
    assert!(execution.outputs_valid);
    let stdout = f
        .store
        .get_artifact(execution.stdout_artifact.as_ref().unwrap())
        .await
        .unwrap();
    assert_eq!(stdout.produced_by.as_ref(), Some(tool_id));
    assert_eq!(
        tokio::fs::read_to_string(f.store.resolve_path(&stdout.storage_path))
            .await
            .unwrap(),
        "42\n"
    );
    let links = f.store.links_for_evidence(&evidence.id).await.unwrap();
    assert!(
        links.iter().any(|link| {
            experiment.target_claims.contains(&link.item_id)
                && link.relation == EvidenceRelation::Context
        }),
        "execution is recorded as context, not assumed claim validation"
    );
}

async fn assert_settled(f: &Fixture) {
    let tasks = f.store.list_tasks(&f.run_id).await.unwrap();
    assert!(
        tasks.iter().all(|task| task.state.is_terminal()),
        "{tasks:?}"
    );
    assert_eq!(
        f.store
            .budget_usage(&f.run_id)
            .await
            .unwrap()
            .reserved_calls,
        0
    );
}

#[tokio::test]
async fn busy_tool_request_is_pending_before_an_unrelated_review_starts() {
    let f = isolated_fixture(&[], 4).await;
    let target = enqueue_requesting_item(&f).await;
    let limits = ConcurrencyLimits::new(4, 1);
    let held = limits.acquire(Role::Tool, Some("sh")).await;
    let (provider, mut calls) = GatedProvider::new(&f);
    let (cancel, handle) = start(&f, provider, limits, 2);
    let initial = next_call(&mut calls).await;
    assert!(initial.prompt.contains(REQUESTING_ITEM));
    enqueue_review(&f, WITNESS_ITEM, 100.0).await;
    initial.release();

    let witness = next_call(&mut calls).await;
    assert!(witness.prompt.contains(WITNESS_ITEM));
    let tool_id = retained_tool(&witness).id.clone();
    assert!(
        f.store
            .list_reviews(&f.run_id)
            .await
            .unwrap()
            .iter()
            .any(|review| { review.item_id == target.id && !review.execution_requests.is_empty() }),
        "the requesting review is durable while unrelated work proceeds"
    );
    assert!(witness.experiments.is_empty());
    assert!(witness.evidence.is_empty());

    // This admission-only regression never releases the tool lane, so it is
    // independent of OS sandbox availability.
    cancel.cancel();
    witness.release();
    let summary = finish(handle).await;
    assert_eq!(summary.state, RunState::Cancelled);
    let tool = f.store.get_task(&tool_id).await.unwrap();
    assert_eq!(tool.state, TaskState::Cancelled);
    assert_eq!(tool.attempts, 0);
    assert!(
        tool.error.is_some(),
        "the omitted check must have an explanation"
    );
    assert_settled(&f).await;
    drop(held);
}

#[tokio::test]
#[cfg(unix)]
async fn deferred_requested_tool_executes_before_its_dependent_review() {
    if !containment_available() {
        eprintln!("Skipping contained-tool dependency regression: containment unavailable");
        return;
    }
    let f = isolated_fixture(&[], 4).await;
    let target = enqueue_requesting_item(&f).await;
    let limits = ConcurrencyLimits::new(4, 1);
    let held = limits.acquire(Role::Tool, Some("sh")).await;
    let (provider, mut calls) = GatedProvider::new(&f);
    let (_, handle) = start(&f, provider, limits, 2);
    let initial = next_call(&mut calls).await;
    enqueue_review(&f, WITNESS_ITEM, 100.0).await;
    initial.release();
    let witness = next_call(&mut calls).await;
    assert!(witness.prompt.contains(WITNESS_ITEM));
    let tool_id = retained_tool(&witness).id.clone();
    let mut dependent = pending_task(&f, Role::Reflection, "recurrent", vec![target.id.0]);
    dependent.depends_on.push(tool_id.clone());
    dependent.priority = 100.0;
    enqueue(&f, &dependent).await;

    drop(held);
    witness.release();
    let dependent_call = next_call(&mut calls).await;
    assert!(dependent_call.prompt.contains(REQUESTING_ITEM));
    assert_eq!(
        dependent_call
            .tasks
            .iter()
            .find(|task| task.id == dependent.id)
            .unwrap()
            .state,
        TaskState::Running
    );
    assert_computation_committed(&f, &dependent_call, &tool_id).await;
    dependent_call.release();

    let summary = finish(handle).await;
    assert_eq!(summary.tasks_failed, 0, "{summary:?}");
    assert_eq!(
        f.store.get_task(&dependent.id).await.unwrap().state,
        TaskState::Completed
    );
    assert_settled(&f).await;
}

#[tokio::test]
#[cfg(unix)]
async fn tools_drain_after_model_rounds_without_capturing_model_credits() {
    if !containment_available() {
        eprintln!("Skipping contained-tool credit regression: containment unavailable");
        return;
    }
    let f = isolated_fixture(&[Role::MetaReview], 2).await;
    let tool = enqueue_tool(&f).await;
    let mut reviews = Vec::new();
    for index in 0..5 {
        reviews
            .push(enqueue_review(&f, &format!("fast refill {index}"), 100.0 - index as f64).await);
    }
    let limits = ConcurrencyLimits::new(4, 1);
    let held = limits.acquire(Role::Tool, Some("sh")).await;
    let (provider, mut calls) = GatedProvider::new(&f);
    let (_, handle) = start(&f, provider, limits, 2);
    let first = next_call(&mut calls).await;
    let second = next_call(&mut calls).await;
    assert!(first.prompt.contains("fast refill"));
    assert!(second.prompt.contains("fast refill"));
    first.release();
    let third = next_call(&mut calls).await;
    assert!(third.prompt.contains("fast refill"));
    assert_eq!(retained_tool(&third).id, tool.id);

    // Tool checks do not consume the four model credits in this run.
    // Releasing the lane lets the accepted check drain before synthesis.
    drop(held);
    third.release();
    second.release();
    let fourth = next_call(&mut calls).await;
    assert!(fourth.prompt.contains("fast refill"));
    fourth.release();
    let final_call = next_call(&mut calls).await;
    assert!(
        final_call.prompt.contains(anchor::META_DELIVERABLE),
        "model work must stop at its own round cap: {}",
        final_call.prompt
    );
    assert_computation_committed(&f, &final_call, &tool.id).await;
    for review in &reviews[4..] {
        let cancelled = final_call
            .tasks
            .iter()
            .find(|task| task.id == review.id)
            .unwrap();
        assert_eq!(cancelled.state, TaskState::Cancelled);
        assert_eq!(cancelled.attempts, 0);
    }
    final_call.release();
    let summary = finish(handle).await;
    assert_eq!(summary.iterations, 2, "{summary:?}");
    assert_eq!(summary.stop_condition.as_deref(), Some("rounds_completed"));
    assert_eq!(summary.tasks_failed, 0, "{summary:?}");
    assert_eq!(
        f.provider.call_count(),
        5,
        "four model reviews plus the final deliverable; tools spend no model credit"
    );
    assert_settled(&f).await;
}

async fn last_model_completed(f: &Fixture, task_id: &TaskId) {
    tokio::time::timeout(DEADLOCK_TIMEOUT, async {
        loop {
            if f.store.get_task(task_id).await.unwrap().state == TaskState::Completed {
                break;
            }
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("the released ordinary review must commit");
}

#[tokio::test]
#[cfg(unix)]
async fn a_tool_left_as_the_only_ready_work_executes_after_its_permit_is_released() {
    if !containment_available() {
        eprintln!("Skipping contained-tool resource-wait regression: containment unavailable");
        return;
    }
    let f = isolated_fixture(&[Role::MetaReview], 3).await;
    let tool = enqueue_tool(&f).await;
    let ordinary =
        enqueue_review(&f, "last unrelated review before the resource wait", 100.0).await;
    let limits = ConcurrencyLimits::new(4, 1);
    let held = limits.acquire(Role::Tool, Some("sh")).await;
    let (provider, mut calls) = GatedProvider::new(&f);
    let (_, handle) = start(&f, provider, limits, 2);
    let review = next_call(&mut calls).await;
    assert_eq!(retained_tool(&review).id, tool.id);
    review.release();
    last_model_completed(&f, &ordinary.id).await;
    let ready = f.store.ready_tasks(&f.run_id, 10).await.unwrap();
    assert_eq!(
        ready.iter().map(|task| &task.id).collect::<Vec<_>>(),
        vec![&tool.id]
    );
    assert_eq!(
        f.store.get_task(&tool.id).await.unwrap().state,
        TaskState::Pending
    );

    drop(held);
    let final_call = next_call(&mut calls).await;
    assert!(final_call.prompt.contains(anchor::META_DELIVERABLE));
    assert_computation_committed(&f, &final_call, &tool.id).await;
    final_call.release();
    let summary = finish(handle).await;
    assert_eq!(summary.tasks_failed, 0, "{summary:?}");
    assert_settled(&f).await;
}

#[tokio::test]
async fn stop_cancels_a_resource_blocked_tool_without_releasing_the_external_permit() {
    let f = isolated_fixture(&[], 3).await;
    let tool = enqueue_tool(&f).await;
    let ordinary = enqueue_review(&f, "last ordinary review before stop", 100.0).await;
    let limits = ConcurrencyLimits::new(4, 1);
    let held = limits.acquire(Role::Tool, Some("sh")).await;
    let (provider, mut calls) = GatedProvider::new(&f);
    let (cancel, handle) = start(&f, provider, limits, 2);
    let review = next_call(&mut calls).await;
    assert_eq!(retained_tool(&review).id, tool.id);
    review.release();
    last_model_completed(&f, &ordinary.id).await;
    assert_eq!(
        f.store.get_task(&tool.id).await.unwrap().state,
        TaskState::Pending
    );

    cancel.cancel();
    // The external guard remains held until after finish: cancellation must
    // not need the resource whose availability it is waiting for.
    let summary = finish(handle).await;
    assert_eq!(summary.state, RunState::Cancelled, "{summary:?}");
    assert_eq!(summary.stop_condition.as_deref(), Some("cancelled"));
    let cancelled = f.store.get_task(&tool.id).await.unwrap();
    assert_eq!(cancelled.state, TaskState::Cancelled);
    assert_eq!(cancelled.attempts, 0);
    assert!(cancelled.error.is_some());
    assert!(
        f.store
            .list_experiments(&f.run_id)
            .await
            .unwrap()
            .is_empty()
    );
    assert!(f.store.list_evidence(&f.run_id).await.unwrap().is_empty());
    assert_settled(&f).await;
    drop(held);
}

#[tokio::test]
#[cfg(unix)]
async fn a_check_requested_at_the_model_round_limit_drains_before_synthesis() {
    if !containment_available() {
        eprintln!("Skipping contained-tool last-round regression: containment unavailable");
        return;
    }
    let f = isolated_fixture(&[Role::MetaReview], 1).await;
    enqueue_requesting_item(&f).await;
    let (provider, mut calls) = GatedProvider::new(&f);
    let (_, handle) = start(&f, provider, ConcurrencyLimits::new(4, 1), 1);
    let requesting = next_call(&mut calls).await;
    assert!(requesting.prompt.contains(anchor::REFLECTION_DEEP));
    requesting.release();
    let final_call = next_call(&mut calls).await;
    assert!(final_call.prompt.contains(anchor::META_DELIVERABLE));
    let tools: Vec<_> = final_call
        .tasks
        .iter()
        .filter(|task| task.role == Role::Tool)
        .collect();
    assert_eq!(tools.len(), 1, "a last-round request must not disappear");
    assert_computation_committed(&f, &final_call, &tools[0].id).await;
    final_call.release();
    let summary = finish(handle).await;
    assert_eq!(summary.iterations, 1);
    assert_eq!(summary.stop_condition.as_deref(), Some("rounds_completed"));
    assert_settled(&f).await;
}

#[tokio::test]
async fn every_approved_request_is_retained_despite_a_large_busy_tool_backlog() {
    const CHECKS: usize = 24;
    let f = isolated_fixture(&[], 1).await;
    let item = seed_item(&f, "many approved checks").await;
    let mut review = seed_review(&f, &item).await;
    review.id = ReviewId::new();
    review.strategy = ReviewStrategy::DeepVerification;
    review.execution_requests = (0..CHECKS)
        .map(|index| {
            serde_json::json!({
                "program": "sh", "args": ["-c", format!("printf '%s' {index}")],
                "inputs": [], "purpose": format!("independent requested check {index}"),
                "target_claim": "a separately requested measurable result"
            })
        })
        .collect();
    f.store.insert_review(&review).await.unwrap();
    let witness = enqueue_review(&f, WITNESS_ITEM, 100.0).await;
    let limits = ConcurrencyLimits::new(2, 1);
    let held = limits.acquire(Role::Tool, Some("sh")).await;
    let (provider, mut calls) = GatedProvider::new(&f);
    let (cancel, handle) = start(&f, provider, limits, 1);
    let call = next_call(&mut calls).await;
    assert!(call.prompt.contains(WITNESS_ITEM));
    let tools: Vec<_> = call
        .tasks
        .iter()
        .filter(|task| task.role == Role::Tool)
        .collect();
    assert_eq!(tools.len(), CHECKS);
    assert!(
        tools
            .iter()
            .all(|task| task.state == TaskState::Pending && task.attempts == 0)
    );
    call.release();
    last_model_completed(&f, &witness.id).await;
    cancel.cancel();
    let summary = finish(handle).await;
    assert_eq!(summary.state, RunState::Cancelled);
    let tasks = f.store.list_tasks(&f.run_id).await.unwrap();
    let tools: Vec<_> = tasks
        .iter()
        .filter(|task| task.role == Role::Tool)
        .collect();
    assert_eq!(tools.len(), CHECKS);
    assert!(
        tools
            .iter()
            .all(|task| task.state == TaskState::Cancelled && task.error.is_some())
    );
    let exported = uruk::report::export_run(&f.store, &f.run_id).await.unwrap();
    let report = tokio::fs::read_to_string(exported.dir.join("REPORT.md"))
        .await
        .unwrap();
    let incomplete = report
        .split("Incomplete computational checks")
        .nth(1)
        .expect("unfinished requested checks must be disclosed");
    for task in tools {
        assert!(incomplete.contains(task.id.as_str()));
    }
    assert!(incomplete.contains("not successful validation"));
    assert_settled(&f).await;
    drop(held);
}
