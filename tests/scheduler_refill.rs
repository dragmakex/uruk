mod common;

use common::*;
use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Duration;
use time::OffsetDateTime;
use tokio::sync::{Semaphore, mpsc};
use tokio::task::JoinHandle;
use tokio_util::sync::CancellationToken;
use uruk::provider::{ChatRequest, ChatResponse, MockProvider, Provider};
use uruk::records::*;
use uruk::runtime::{ConcurrencyLimits, RunSummary, Scheduler, SchedulerConfig};
use uruk::store::Store;

const DEADLOCK_TIMEOUT: Duration = Duration::from_secs(5);
const GENERATED_TITLE: &str = "newly generated refill candidate";

type RunningScheduler = JoinHandle<uruk::Result<RunSummary>>;

#[derive(Debug)]
struct GatedCall {
    prompt: String,
    release: Arc<Semaphore>,
    tasks_at_start: Vec<Task>,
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
    active: AtomicUsize,
    peak: AtomicUsize,
    settled: Semaphore,
}

struct ActiveCall<'a>(&'a GatedProvider);
impl Drop for ActiveCall<'_> {
    fn drop(&mut self) {
        self.0.active.fetch_sub(1, Ordering::SeqCst);
        self.0.settled.add_permits(1);
    }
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
                active: AtomicUsize::new(0),
                peak: AtomicUsize::new(0),
                settled: Semaphore::new(0),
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
        let live = self.active.fetch_add(1, Ordering::SeqCst) + 1;
        self.peak.fetch_max(live, Ordering::SeqCst);
        let _active = ActiveCall(self);
        let prompt = request.rendered();
        let response = self.inner.complete(request).await;
        let release = Arc::new(Semaphore::new(0));
        self.calls
            .send(GatedCall {
                prompt,
                release: release.clone(),
                tasks_at_start: self.store.list_tasks(&self.run_id).await?,
            })
            .expect("test still receives provider calls");
        release.acquire().await.expect("gate remains open").forget();
        response
    }
}

async fn next_call(calls: &mut mpsc::UnboundedReceiver<GatedCall>) -> GatedCall {
    tokio::time::timeout(DEADLOCK_TIMEOUT, calls.recv())
        .await
        .expect("scheduler did not start the next ready task")
        .expect("provider event channel remains open")
}

async fn finish(handle: RunningScheduler) -> RunSummary {
    tokio::time::timeout(DEADLOCK_TIMEOUT, handle)
        .await
        .expect("scheduler did not drain its in-flight work")
        .expect("scheduler task did not panic")
        .expect("scheduler completed successfully")
}

fn start(
    f: &Fixture,
    provider: Arc<GatedProvider>,
    capacity: usize,
) -> (CancellationToken, RunningScheduler) {
    start_with_global(f, provider, capacity, capacity)
}

fn start_with_global(
    f: &Fixture,
    provider: Arc<GatedProvider>,
    capacity: usize,
    global: usize,
) -> (CancellationToken, RunningScheduler) {
    let scheduler = Scheduler::new(
        f.store.clone(),
        provider,
        SchedulerConfig {
            // Concurrency and round quantum are independently injectable.
            limits: ConcurrencyLimits::new(global, 1),
            batch_size: capacity,
            ..Default::default()
        },
    );
    let cancel = scheduler.cancellation_token();
    let run_id = f.run_id.clone();
    let handle = tokio::spawn(async move { scheduler.run(&run_id).await });
    (cancel, handle)
}

async fn isolated_fixture(roles: &[Role], iterations: u32) -> Fixture {
    isolated_fixture_with(roles, iterations, |_| {}).await
}

async fn isolated_fixture_with(
    roles: &[Role],
    iterations: u32,
    adjust: impl FnOnce(&mut Goal),
) -> Fixture {
    let provider = MockProvider::new()
        .rule(
            anchor::GENERATION_LITERATURE,
            hypothesis_json(GENERATED_TITLE, "a measurable refill prediction"),
        )
        .rule(
            anchor::GENERATION_DEBATE,
            debate_final_json(GENERATED_TITLE, "a measurable refill prediction"),
        )
        .rule(anchor::META_DELIVERABLE, synthesis_json())
        .default_reply(
            serde_json::json!({
                "verdict": "pass",
                "assessment_text": "completed gated review",
                "evidence": [],
                "objections": [],
                "unknowns": [],
                "next_actions": []
            })
            .to_string(),
        );
    let mut f = fixture_with(provider, |goal| {
        goal.budget.max_model_calls = 100;
        goal.budget.max_iterations = iterations;
        goal.budget.reserve_calls_for_output = 1;
        adjust(goal);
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
        input_hash: ContentHash::of_str("scheduler refill regression"),
        prompt_id: None,
        prompt_hash: None,
        model: None,
        provider: Some("mock".into()),
        payload: None,
        feedback_id: None,
        depends_on: vec![],
        priority: 1.0,
        priority_rationale: "pre-enqueued refill regression".into(),
        permissions: f.goal.permissions.clone(),
        reservation: CostReservation { model_calls: 1 },
        state: TaskState::Pending,
        attempts: 0,
        max_attempts: 3,
        seed: 1,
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

async fn enqueue_review(f: &Fixture, title: &str) -> Task {
    let item = seed_item(f, title).await;
    let mut task = pending_task(f, Role::Reflection, "initial", vec![item.id.0]);
    task.priority = 100.0 - f.store.list_tasks(&f.run_id).await.unwrap().len() as f64;
    enqueue(f, &task).await;
    task
}

fn split_calls(a: GatedCall, b: GatedCall, marker: &str) -> (GatedCall, GatedCall) {
    if a.prompt.contains(marker) {
        assert!(!b.prompt.contains(marker), "only one call matches {marker}");
        (a, b)
    } else {
        assert!(b.prompt.contains(marker), "one call must match {marker}");
        (b, a)
    }
}

async fn assert_settled(f: &Fixture, expected_calls: u32) {
    let tasks = f.store.list_tasks(&f.run_id).await.unwrap();
    assert!(
        tasks.iter().all(|task| task.state.is_terminal()),
        "terminal runs must not retain open tasks: {tasks:?}"
    );
    let usage = f.store.budget_usage(&f.run_id).await.unwrap();
    assert_eq!(usage.model_calls, expected_calls, "{usage:?}");
    assert_eq!(usage.reserved_calls, 0, "{usage:?}");
}

#[tokio::test]
async fn completed_prerequisite_refills_a_slot_before_unrelated_slow_work_finishes() {
    let f = isolated_fixture(&[], 4).await;
    let fast = enqueue_review(&f, "fast prerequisite").await;
    let slow = enqueue_review(&f, "unrelated slow review").await;
    let dependent_item = seed_item(&f, "persisted dependent review").await;
    let mut dependent = pending_task(&f, Role::Reflection, "initial", vec![dependent_item.id.0]);
    dependent.depends_on.push(fast.id.clone());
    dependent.priority = 10.0;
    enqueue(&f, &dependent).await;

    let (provider, mut calls) = GatedProvider::new(&f);
    let (_, handle) = start(&f, provider, 2);
    let a = next_call(&mut calls).await;
    let b = next_call(&mut calls).await;
    let (fast_call, slow_call) = split_calls(a, b, "fast prerequisite");
    assert!(slow_call.prompt.contains("unrelated slow review"));
    fast_call.release();

    let dependent_call = next_call(&mut calls).await;
    assert!(dependent_call.prompt.contains("persisted dependent review"));
    assert_eq!(
        f.store.get_task(&fast.id).await.unwrap().state,
        TaskState::Completed
    );
    assert_eq!(
        f.store.get_task(&slow.id).await.unwrap().state,
        TaskState::Running,
        "the unrelated provider call is still deliberately blocked"
    );
    assert!(
        f.store
            .list_reviews(&f.run_id)
            .await
            .unwrap()
            .iter()
            .any(|review| review.produced_by.as_ref() == Some(&fast.id)),
        "the prerequisite's research output commits before its dependent starts"
    );
    dependent_call.release();
    slow_call.release();

    let summary = finish(handle).await;
    assert_eq!(summary.reviews, 3, "{summary:?}");
    assert_settled(&f, 3).await;
}

#[tokio::test]
async fn generated_candidate_is_reviewed_before_an_unrelated_slow_review_finishes() {
    let f = isolated_fixture(&[Role::Reflection], 4).await;
    let slow = enqueue_review(&f, "unrelated held candidate").await;
    let generation = pending_task(&f, Role::Generation, "literature", vec![]);
    enqueue(&f, &generation).await;
    let (provider, mut calls) = GatedProvider::new(&f);
    let (_, handle) = start(&f, provider, 2);
    let a = next_call(&mut calls).await;
    let b = next_call(&mut calls).await;
    let (generation_call, slow_call) = split_calls(a, b, anchor::GENERATION_LITERATURE);
    generation_call.release();

    let successor = next_call(&mut calls).await;
    assert!(successor.prompt.contains(anchor::REFLECTION_INITIAL));
    assert!(successor.prompt.contains(GENERATED_TITLE));
    assert_eq!(
        f.store.get_task(&generation.id).await.unwrap().state,
        TaskState::Completed
    );
    assert_eq!(
        f.store.get_task(&slow.id).await.unwrap().state,
        TaskState::Running
    );
    successor.release();
    slow_call.release();

    let summary = finish(handle).await;
    assert_eq!(summary.reviews, 2, "{summary:?}");
    let generated = f
        .store
        .list_items(&f.run_id)
        .await
        .unwrap()
        .into_iter()
        .find(|item| item.produced_by.as_ref() == Some(&generation.id))
        .expect("generated candidate remains committed");
    assert_eq!(
        f.store
            .list_reviews_for_item(&generated.id)
            .await
            .unwrap()
            .len(),
        1
    );
    assert_settled(&f, 3).await;
}

#[tokio::test]
async fn repeated_refills_never_exceed_the_scheduling_capacity() {
    const CAPACITY: usize = 3;
    const TASKS: usize = 12;
    let f = isolated_fixture(&[], 8).await;
    for index in 0..TASKS {
        enqueue_review(&f, &format!("ready candidate {index}")).await;
    }
    let (provider, mut calls) = GatedProvider::new(&f);
    let (_, handle) = start(&f, provider.clone(), CAPACITY);
    let mut held = Vec::new();
    for _ in 0..CAPACITY {
        held.push(next_call(&mut calls).await);
    }
    let mut advancing = held.pop().unwrap();

    // The other initial calls stay blocked through every refill. Each new
    // start therefore proves the preceding completion made progress alone.
    for _ in CAPACITY..TASKS {
        advancing.release();
        advancing = next_call(&mut calls).await;
        let running = advancing
            .tasks_at_start
            .iter()
            .filter(|task| task.state == TaskState::Running)
            .count();
        assert!(running <= CAPACITY, "claimed {running} concurrent tasks");
    }
    advancing.release();
    for call in held {
        call.release();
    }

    let summary = finish(handle).await;
    assert_eq!(summary.reviews, TASKS as u32, "{summary:?}");
    assert_eq!(provider.peak.load(Ordering::SeqCst), CAPACITY);
    assert_eq!(provider.active.load(Ordering::SeqCst), 0);
    assert_settled(&f, TASKS as u32).await;
}

#[tokio::test]
async fn cancellation_stops_refill_and_retains_already_committed_partial_results() {
    let f = isolated_fixture(&[], 8).await;
    let fast = enqueue_review(&f, "completed partial result").await;
    let slow = enqueue_review(&f, "cancelled original call").await;
    let refill = enqueue_review(&f, "cancelled refilled call").await;
    let untouched = enqueue_review(&f, "must never reach the provider").await;
    let (provider, mut calls) = GatedProvider::new(&f);
    let (cancel, handle) = start(&f, provider.clone(), 2);
    let a = next_call(&mut calls).await;
    let b = next_call(&mut calls).await;
    let (fast_call, slow_call) = split_calls(a, b, "completed partial result");
    fast_call.release();
    let refill_call = next_call(&mut calls).await;
    assert!(refill_call.prompt.contains("cancelled refilled call"));

    // Neither outstanding provider response is released. Completion requires
    // cancellation to drop both calls and settle their consumed allowances.
    cancel.cancel();
    let summary = finish(handle).await;
    drop((slow_call, refill_call));
    assert_eq!(summary.state, RunState::Cancelled, "{summary:?}");
    assert_eq!(summary.reviews, 1, "{summary:?}");
    assert_eq!(f.provider.call_count(), 3);
    assert_eq!(provider.active.load(Ordering::SeqCst), 0);
    let retained = f.store.get_task(&fast.id).await.unwrap();
    assert_eq!(retained.state, TaskState::Completed);
    assert!(!retained.output_refs.is_empty());
    for task in [&slow, &refill] {
        let cancelled = f.store.get_task(&task.id).await.unwrap();
        assert_eq!(cancelled.state, TaskState::Cancelled, "{cancelled:?}");
        assert_eq!(cancelled.actual_cost.model_calls, 1);
        assert!(
            cancelled
                .error
                .as_deref()
                .is_some_and(|error| error.contains("partial outputs retained")),
            "{cancelled:?}"
        );
    }
    let untouched = f.store.get_task(&untouched.id).await.unwrap();
    assert_eq!(untouched.state, TaskState::Cancelled);
    assert_eq!(untouched.attempts, 0);
    assert_settled(&f, 3).await;
}

#[tokio::test]
async fn final_deliverable_observes_all_ordinary_work_committed() {
    let f = isolated_fixture(&[Role::MetaReview], 1).await;
    let slow_item = seed_item(&f, "held ordinary generation input").await;
    let fast_item = seed_item(&f, "fast ordinary generation input").await;
    let slow = pending_task(&f, Role::Generation, "literature", vec![slow_item.id.0]);
    let fast = pending_task(&f, Role::Generation, "literature", vec![fast_item.id.0]);
    enqueue(&f, &slow).await;
    enqueue(&f, &fast).await;
    let (provider, mut calls) = GatedProvider::new(&f);
    let (_, handle) = start(&f, provider, 2);
    let a = next_call(&mut calls).await;
    let b = next_call(&mut calls).await;
    let (fast_call, slow_call) = split_calls(a, b, "fast ordinary generation input");
    fast_call.release();
    slow_call.release();

    let deliverable = next_call(&mut calls).await;
    assert!(deliverable.prompt.contains(anchor::META_DELIVERABLE));
    for ordinary in [&fast, &slow] {
        let committed = deliverable
            .tasks_at_start
            .iter()
            .find(|task| task.id == ordinary.id)
            .unwrap();
        assert_eq!(committed.state, TaskState::Completed, "{committed:?}");
        assert!(!committed.output_refs.is_empty());
        for output in &committed.output_refs {
            assert!(
                deliverable.prompt.contains(output),
                "final context must include every ordinary task's committed output: {output}"
            );
        }
    }
    assert!(deliverable.prompt.contains(GENERATED_TITLE));
    assert!(
        deliverable
            .prompt
            .contains("audit only: no valid screen; exclude from findings")
    );
    deliverable.release();

    let summary = finish(handle).await;
    assert!(summary.final_output_skipped.is_none(), "{summary:?}");
    assert_eq!(summary.stop_condition.as_deref(), Some("rounds_completed"));
    assert!(
        f.store
            .list_items(&f.run_id)
            .await
            .unwrap()
            .iter()
            .any(|item| item.kind == ItemKind::Synthesis),
        "the final deliverable is persisted"
    );
    assert_settled(&f, 3).await;
}

#[tokio::test]
async fn one_iteration_admits_only_one_capacity_of_ready_work() {
    const CAPACITY: usize = 2;
    let f = isolated_fixture(&[], 1).await;
    for index in 0..10 {
        enqueue_review(&f, &format!("bounded iteration candidate {index}")).await;
    }
    let (provider, mut calls) = GatedProvider::new(&f);
    let (_, mut handle) = start(&f, provider.clone(), CAPACITY);

    // Continue releasing any attempted refill so an over-admitting scheduler
    // fails the result assertions rather than merely deadlocking at a gate.
    let summary = tokio::time::timeout(DEADLOCK_TIMEOUT, async {
        loop {
            tokio::select! {
                result = &mut handle => break result.unwrap().unwrap(),
                call = calls.recv() => call.expect("provider remains available").release(),
            }
        }
    })
    .await
    .expect("one iteration must terminate with a finite amount of work");
    assert_eq!(summary.iterations, 1, "{summary:?}");
    assert_eq!(summary.reviews, CAPACITY as u32, "{summary:?}");
    assert_eq!(summary.stop_condition.as_deref(), Some("rounds_completed"));
    assert_eq!(f.provider.call_count(), CAPACITY as u32);
    let tasks = f.store.list_tasks(&f.run_id).await.unwrap();
    assert_eq!(
        tasks.iter().filter(|task| task.attempts == 0).count(),
        10 - CAPACITY,
        "unclaimed work is cancelled when the bounded run finishes"
    );
    assert_settled(&f, CAPACITY as u32).await;
}

#[tokio::test]
async fn failed_prerequisite_cancels_dependents_without_blocking_unrelated_refill() {
    let f = isolated_fixture(&[], 4).await;
    let _ = (*f.provider)
        .clone()
        .rule("failed prerequisite", r#"{"assessment_text":""}"#);
    let failed = enqueue_review(&f, "failed prerequisite").await;
    let slow = enqueue_review(&f, "unrelated held review").await;
    let child_item = seed_item(&f, "must not run dependent").await;
    let mut child = pending_task(&f, Role::Reflection, "initial", vec![child_item.id.0]);
    child.depends_on.push(failed.id.clone());
    child.priority = 10.0;
    enqueue(&f, &child).await;
    let grandchild_item = seed_item(&f, "must not run transitive dependent").await;
    let mut grandchild = pending_task(&f, Role::Reflection, "initial", vec![grandchild_item.id.0]);
    grandchild.depends_on.push(child.id.clone());
    grandchild.priority = 10.0;
    enqueue(&f, &grandchild).await;
    enqueue_review(&f, "unrelated refill witness").await;
    let (provider, mut calls) = GatedProvider::new(&f);
    let (_, handle) = start(&f, provider, 2);
    let a = next_call(&mut calls).await;
    let b = next_call(&mut calls).await;
    let (failed_call, slow_call) = split_calls(a, b, "failed prerequisite");
    failed_call.release();

    let witness = next_call(&mut calls).await;
    assert!(witness.prompt.contains("unrelated refill witness"));
    for dependent in [&child, &grandchild] {
        let cancelled = witness
            .tasks_at_start
            .iter()
            .find(|task| task.id == dependent.id)
            .unwrap();
        assert_eq!(cancelled.state, TaskState::Cancelled, "{cancelled:?}");
        assert_eq!(cancelled.attempts, 0);
        assert!(
            cancelled.error.is_some(),
            "the failed dependency is explained"
        );
    }
    assert_eq!(
        f.store.get_task(&slow.id).await.unwrap().state,
        TaskState::Running
    );
    witness.release();
    slow_call.release();

    let summary = finish(handle).await;
    assert_eq!(summary.tasks_failed, 1, "{summary:?}");
    assert_eq!(summary.reviews, 2, "{summary:?}");
    assert_settled(&f, 3).await;
}

#[tokio::test]
async fn restarting_a_partial_round_does_not_restore_already_spent_dispatch_slots() {
    const CAPACITY: usize = 3;
    let f = isolated_fixture(&[], 1).await;
    for index in 0..4 {
        enqueue_review(&f, &format!("resumable candidate {index}")).await;
    }
    let (provider, mut calls) = GatedProvider::new(&f);
    let (_, interrupted) = start_with_global(&f, provider.clone(), CAPACITY, 2);
    let first = next_call(&mut calls).await;
    let second = next_call(&mut calls).await;
    interrupted.abort();
    assert!(interrupted.await.unwrap_err().is_cancelled());
    tokio::time::timeout(DEADLOCK_TIMEOUT, provider.settled.acquire_many(2))
        .await
        .expect("interrupted scheduler must drop both provider calls")
        .expect("settlement notifications remain open")
        .forget();
    drop((first, second));
    assert_eq!(provider.active.load(Ordering::SeqCst), 0);

    let (_, mut resumed) = start(&f, provider.clone(), CAPACITY);
    let summary = tokio::time::timeout(DEADLOCK_TIMEOUT, async {
        loop {
            tokio::select! {
                result = &mut resumed => break result.unwrap().unwrap(),
                call = calls.recv() => call.expect("provider remains available").release(),
            }
        }
    })
    .await
    .expect("resumed bounded iteration must terminate");
    assert_eq!(summary.iterations, 1, "{summary:?}");
    assert_eq!(summary.reviews, 1, "{summary:?}");
    assert_eq!(f.provider.call_count(), CAPACITY as u32);
    let tasks = f.store.list_tasks(&f.run_id).await.unwrap();
    assert_eq!(
        tasks.iter().map(|task| task.attempts).sum::<u32>(),
        CAPACITY as u32,
        "interrupted attempts and resumed attempts share the same dispatch bound"
    );
    assert_settled(&f, CAPACITY as u32).await;
}

#[tokio::test]
async fn unused_debate_reservation_refills_work_while_an_unrelated_call_is_blocked() {
    let f = isolated_fixture_with(&[Role::Reflection], 4, |goal| {
        goal.budget.max_model_calls = 5;
        goal.budget.max_debate_turns = 3;
    })
    .await;
    let slow = enqueue_review(&f, "held reservation owner").await;
    let mut debate = pending_task(&f, Role::Generation, "debate", vec![]);
    debate.reservation.model_calls = 3;
    enqueue(&f, &debate).await;
    let usage = f.store.budget_usage(&f.run_id).await.unwrap();
    assert_eq!(usage.reserved_calls, 4, "all ordinary headroom is reserved");
    let (provider, mut calls) = GatedProvider::new(&f);
    let (_, handle) = start(&f, provider, 2);
    let a = next_call(&mut calls).await;
    let b = next_call(&mut calls).await;
    let (debate_call, slow_call) = split_calls(a, b, anchor::GENERATION_DEBATE);
    debate_call.release();

    let successor = next_call(&mut calls).await;
    assert!(successor.prompt.contains(anchor::REFLECTION_INITIAL));
    assert!(successor.prompt.contains(GENERATED_TITLE));
    let settled_debate = f.store.get_task(&debate.id).await.unwrap();
    assert_eq!(settled_debate.state, TaskState::Completed);
    assert_eq!(settled_debate.actual_cost.model_calls, 1);
    assert_eq!(
        f.store.get_task(&slow.id).await.unwrap().state,
        TaskState::Running
    );
    let usage = f.store.budget_usage(&f.run_id).await.unwrap();
    assert!(
        usage.committed_calls() <= 4,
        "output reserve is preserved: {usage:?}"
    );
    successor.release();
    slow_call.release();

    let summary = finish(handle).await;
    assert_eq!(summary.reviews, 2, "{summary:?}");
    assert_eq!(summary.state, RunState::Completed, "{summary:?}");
    assert_settled(&f, 3).await;
}
