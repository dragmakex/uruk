mod common;

use common::*;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use time::OffsetDateTime;
use tokio::sync::{Semaphore, mpsc};
use uruk::provider::{ChatRequest, ChatResponse, MockProvider, Provider};
use uruk::records::*;
use uruk::runtime::{ConcurrencyLimits, Scheduler, SchedulerConfig};

const TIMEOUT: Duration = Duration::from_secs(5);

#[derive(Debug)]
struct Call {
    prompt: String,
    release: Arc<Semaphore>,
}

impl Call {
    fn release(self) {
        self.release.add_permits(1);
    }
}

#[derive(Debug)]
struct MeasuredProvider {
    inner: Arc<MockProvider>,
    calls: mpsc::UnboundedSender<Call>,
    active: AtomicUsize,
    peak: AtomicUsize,
    completed: AtomicUsize,
    durations: Mutex<Vec<Duration>>,
    panic_marker: Option<&'static str>,
}

struct ActiveCall<'a> {
    provider: &'a MeasuredProvider,
    started: Instant,
}

impl Drop for ActiveCall<'_> {
    fn drop(&mut self) {
        self.provider.active.fetch_sub(1, Ordering::SeqCst);
        self.provider
            .durations
            .lock()
            .unwrap()
            .push(self.started.elapsed());
    }
}

#[async_trait::async_trait]
impl Provider for MeasuredProvider {
    fn name(&self) -> &str {
        "measured-mock"
    }
    fn default_model(&self) -> &str {
        self.inner.default_model()
    }

    async fn complete(&self, request: ChatRequest) -> uruk::Result<ChatResponse> {
        let active = self.active.fetch_add(1, Ordering::SeqCst) + 1;
        self.peak.fetch_max(active, Ordering::SeqCst);
        let _active = ActiveCall {
            provider: self,
            started: Instant::now(),
        };
        let prompt = request.rendered();
        let should_panic = self
            .panic_marker
            .is_some_and(|marker| prompt.contains(marker));
        let release = Arc::new(Semaphore::new(0));
        self.calls
            .send(Call {
                prompt,
                release: release.clone(),
            })
            .unwrap();
        release.acquire().await.unwrap().forget();
        assert!(!should_panic, "injected isolated provider worker panic");
        let response = self.inner.complete(request).await;
        self.completed.fetch_add(1, Ordering::SeqCst);
        response
    }
}

fn measured(
    f: &Fixture,
    panic_marker: Option<&'static str>,
) -> (Arc<MeasuredProvider>, mpsc::UnboundedReceiver<Call>) {
    let (calls, receiver) = mpsc::unbounded_channel();
    (
        Arc::new(MeasuredProvider {
            inner: f.provider.clone(),
            calls,
            panic_marker,
            active: AtomicUsize::new(0),
            peak: AtomicUsize::new(0),
            completed: AtomicUsize::new(0),
            durations: Mutex::new(Vec::new()),
        }),
        receiver,
    )
}

async fn next(calls: &mut mpsc::UnboundedReceiver<Call>) -> Call {
    tokio::time::timeout(TIMEOUT, calls.recv())
        .await
        .unwrap()
        .unwrap()
}

async fn isolated(iterations: u32) -> Fixture {
    let mut f = fixture_with(
        MockProvider::new().default_reply(
            serde_json::json!({
                "verdict": "pass", "assessment_text": "controlled independent assessment",
                "evidence": [], "objections": [], "unknowns": [], "next_actions": []
            })
            .to_string(),
        ),
        |goal| {
            goal.budget.max_iterations = iterations;
            goal.budget.max_model_calls = 20;
            goal.budget.reserve_calls_for_output = 1;
        },
    )
    .await;
    f.plan.id = PlanId::new();
    f.plan.revision += 1;
    f.plan.roles.clear();
    f.store.insert_plan(&f.plan).await.unwrap();
    f
}

async fn enqueue_review(f: &Fixture, title: &str) -> Task {
    let item = seed_item(f, title).await;
    let task = Task {
        id: TaskId::new(),
        schema_version: SCHEMA_VERSION,
        run_id: f.run_id.clone(),
        role: Role::Reflection,
        strategy: "initial".into(),
        goal_id: f.goal.id.clone(),
        plan_id: f.plan.id.clone(),
        input_refs: vec![item.id.0],
        input_hash: ContentHash::of_str(title),
        prompt_id: None,
        prompt_hash: None,
        model: None,
        provider: Some("measured-mock".into()),
        payload: None,
        feedback_id: None,
        depends_on: vec![],
        priority: 100.0,
        priority_rationale: "independent controlled review".into(),
        permissions: f.goal.permissions.clone(),
        reservation: CostReservation { model_calls: 1 },
        state: TaskState::Pending,
        attempts: 0,
        max_attempts: 1,
        seed: 1,
        output_refs: vec![],
        actual_cost: CostActual::default(),
        error: None,
        failure: None,
        created_at: OffsetDateTime::now_utc(),
        started_at: None,
        finished_at: None,
    };
    f.store.enqueue_task(&task, None).await.unwrap();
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
    task
}

fn start(
    f: &Fixture,
    provider: Arc<MeasuredProvider>,
    workers: usize,
) -> (
    tokio_util::sync::CancellationToken,
    tokio::task::JoinHandle<uruk::Result<uruk::runtime::RunSummary>>,
    ConcurrencyLimits,
) {
    let limits = ConcurrencyLimits::new(workers, 1);
    let scheduler = Scheduler::new(
        f.store.clone(),
        provider,
        SchedulerConfig {
            limits: limits.clone(),
            ..Default::default()
        },
    );
    let cancel = scheduler.cancellation_token();
    let run_id = f.run_id.clone();
    (
        cancel,
        tokio::spawn(async move { scheduler.run(&run_id).await }),
        limits,
    )
}

#[tokio::test]
async fn panicking_worker_is_charged_without_discarding_siblings_or_refills() {
    let f = isolated(2).await;
    let panic = enqueue_review(&f, "panic this worker only").await;
    let sibling = enqueue_review(&f, "held useful sibling").await;
    let refill = enqueue_review(&f, "useful refill").await;
    let (provider, mut calls) = measured(&f, Some("panic this worker only"));
    let (_, handle, limits) = start(&f, provider.clone(), 2);
    let a = next(&mut calls).await;
    let b = next(&mut calls).await;
    let (panic_call, sibling_call) = if a.prompt.contains("panic this worker only") {
        (a, b)
    } else {
        (b, a)
    };
    panic_call.release();
    let successor = next(&mut calls).await;
    assert!(successor.prompt.contains("useful refill"));
    let failed = f.store.get_task(&panic.id).await.unwrap();
    assert_eq!(failed.state, TaskState::Failed);
    assert_eq!(failed.failure, Some(FailureKind::Worker));
    assert_eq!(failed.actual_cost.model_calls, 1);
    assert_eq!(failed.actual_cost.cost_usd, None);
    assert_eq!(
        f.store.get_task(&sibling.id).await.unwrap().state,
        TaskState::Running
    );
    successor.release();
    sibling_call.release();
    let summary = tokio::time::timeout(TIMEOUT, handle)
        .await
        .unwrap()
        .unwrap()
        .unwrap();
    assert_eq!(summary.tasks_failed, 1);
    assert_eq!(summary.reviews, 2);
    for task in [&sibling, &refill] {
        assert_eq!(
            f.store.get_task(&task.id).await.unwrap().state,
            TaskState::Completed
        );
    }
    let usage = f.store.budget_usage(&f.run_id).await.unwrap();
    assert_eq!(usage.model_calls, 3);
    assert_eq!(usage.reserved_calls, 0);
    assert!(usage.cost_partially_unknown);
    assert_eq!(limits.available(), 2);
    assert_eq!(provider.active.load(Ordering::SeqCst), 0);
}

#[tokio::test]
async fn storage_settlement_failure_still_commits_unaffected_sibling() {
    let f = isolated(2).await;
    let broken = enqueue_review(&f, "storage failure target").await;
    let sibling = enqueue_review(&f, "surviving storage sibling").await;
    sqlx::query(&format!(
        "CREATE TRIGGER reject_one_settlement BEFORE UPDATE ON tasks WHEN NEW.id = '{}' AND NEW.state = 'completed' BEGIN SELECT RAISE(FAIL, 'injected settlement fault'); END",
        broken.id.as_str()
    )).execute(f.store.pool()).await.unwrap();
    let (provider, mut calls) = measured(&f, None);
    let (_, handle, limits) = start(&f, provider.clone(), 2);
    let a = next(&mut calls).await;
    let b = next(&mut calls).await;
    let (broken_call, sibling_call) = if a.prompt.contains("storage failure target") {
        (a, b)
    } else {
        (b, a)
    };
    broken_call.release();
    sibling_call.release();
    let result = tokio::time::timeout(TIMEOUT, handle)
        .await
        .unwrap()
        .unwrap();
    assert!(matches!(result, Err(uruk::Error::Storage(_))));
    assert_eq!(
        f.store.get_task(&sibling.id).await.unwrap().state,
        TaskState::Completed
    );
    assert_eq!(
        f.store.get_task(&broken.id).await.unwrap().state,
        TaskState::Running
    );
    f.store.reconcile_interrupted(&f.run_id).await.unwrap();
    assert_eq!(
        f.store.budget_usage(&f.run_id).await.unwrap().model_calls,
        2
    );
    assert_eq!(limits.available(), 2);
    assert_eq!(provider.active.load(Ordering::SeqCst), 0);
}

#[tokio::test]
async fn cancellation_drains_workers_and_releases_every_resource() {
    let f = isolated(2).await;
    let a = enqueue_review(&f, "cancel active call a").await;
    let b = enqueue_review(&f, "cancel active call b").await;
    let untouched = enqueue_review(&f, "never admitted after stop").await;
    let (provider, mut calls) = measured(&f, None);
    let (cancel, handle, limits) = start(&f, provider.clone(), 2);
    let held = [next(&mut calls).await, next(&mut calls).await];
    cancel.cancel();
    let summary = tokio::time::timeout(TIMEOUT, handle)
        .await
        .unwrap()
        .unwrap()
        .unwrap();
    drop(held);
    assert_eq!(summary.state, RunState::Cancelled);
    for task in [&a, &b] {
        let task = f.store.get_task(&task.id).await.unwrap();
        assert_eq!(task.state, TaskState::Cancelled);
        assert_eq!(task.actual_cost.model_calls, 1);
    }
    assert_eq!(f.store.get_task(&untouched.id).await.unwrap().attempts, 0);
    assert_eq!(
        f.store
            .budget_usage(&f.run_id)
            .await
            .unwrap()
            .reserved_calls,
        0
    );
    assert_eq!(provider.active.load(Ordering::SeqCst), 0);
    assert_eq!(limits.available(), 2);
}

#[tokio::test]
async fn measured_worker_width_changes_concurrency_not_total_round_work() {
    for workers in [1, 4, 8] {
        let f = isolated(2).await;
        for index in 0..10 {
            enqueue_review(&f, &format!("measured candidate {index}")).await;
        }
        let (provider, mut calls) = measured(&f, None);
        let began = Instant::now();
        let (_, mut handle, limits) = start(&f, provider.clone(), workers);
        let mut first_wave = Vec::new();
        for _ in 0..workers {
            first_wave.push(next(&mut calls).await);
        }
        for call in first_wave {
            call.release();
        }
        let summary = tokio::time::timeout(TIMEOUT, async {
            loop {
                tokio::select! {
                    result = &mut handle => break result.unwrap().unwrap(),
                    call = calls.recv() => match call {
                    Some(call) => call.release(),
                    // The provider closes when the scheduler exits, possibly before
                    // its join handle is observed ready. Read the terminal result.
                    None => break handle.await.unwrap().unwrap(),
                },
                }
            }
        })
        .await
        .unwrap();
        let peak = provider.peak.load(Ordering::SeqCst);
        let completed = provider.completed.load(Ordering::SeqCst);
        {
            let durations = provider.durations.lock().unwrap();
            let total_provider_us: u128 = durations.iter().map(Duration::as_micros).sum();
            println!(
                "runtime_metrics workers={workers} observed_peak={peak} completed={completed} elapsed_us={} provider_duration_total_us={total_provider_us} provider_duration_max_us={}",
                began.elapsed().as_micros(),
                durations.iter().map(Duration::as_micros).max().unwrap_or(0)
            );
        }
        assert_eq!(peak, workers);
        assert_eq!(completed, 8);
        assert_eq!(summary.reviews, 8);
        assert_eq!(summary.iterations, 2);
        let usage = f.store.budget_usage(&f.run_id).await.unwrap();
        assert_eq!(usage.model_calls, 8);
        assert_eq!(usage.reserved_calls, 0);
        assert!(
            usage.model_calls
                <= f.goal.budget.max_model_calls - f.goal.budget.reserve_calls_for_output
        );
        assert_eq!(limits.available(), workers);
    }
}

#[test]
fn concurrency_settings_reject_malformed_zero_and_unsafe_values() {
    for workers in [
        "0",
        "65",
        "999999999999999999999999",
        "-1",
        "+1",
        "1.5",
        "many",
        "",
    ] {
        let error = ConcurrencyLimits::from_settings(Some(workers), None, None)
            .unwrap_err()
            .to_string();
        assert!(error.contains("URUK_WORKERS"), "{error}");
    }
    for tools in ["0", "17", "one", ""] {
        assert!(
            ConcurrencyLimits::from_settings(None, Some(tools), None)
                .unwrap_err()
                .to_string()
                .contains("URUK_TOOL_WORKERS")
        );
    }
    for limits in [
        "sh",
        "sh=0",
        "sh=17",
        "=1",
        "sh=1,",
        "sh=1,sh=2",
        "sh=1=2",
        "sh;echo=1",
    ] {
        assert!(
            ConcurrencyLimits::from_settings(None, None, Some(limits))
                .unwrap_err()
                .to_string()
                .contains("URUK_TOOL_LIMITS")
        );
    }
    assert_eq!(
        ConcurrencyLimits::from_settings(None, None, None)
            .unwrap()
            .global_max(),
        4
    );
}

#[test]
fn explicit_configuration_applies_total_tool_and_program_limits() {
    let limits =
        ConcurrencyLimits::from_settings(Some("4"), Some("2"), Some("sh=1,python3=2")).unwrap();
    let shell = limits.try_acquire(Role::Tool, Some("sh")).unwrap();
    assert!(limits.try_acquire(Role::Tool, Some("sh")).is_none());
    let python = limits.try_acquire(Role::Tool, Some("python3")).unwrap();
    assert!(limits.try_acquire(Role::Tool, Some("python3")).is_none());
    let a = limits.try_acquire(Role::Reflection, None).unwrap();
    let b = limits.try_acquire(Role::Reflection, None).unwrap();
    assert!(limits.try_acquire(Role::Reflection, None).is_none());
    drop((shell, python, a, b));
    assert_eq!(limits.available(), 4);
    assert!(limits.try_acquire(Role::Tool, Some("sh")).is_some());
}

#[tokio::test]
async fn parallel_inputless_generation_trials_have_distinct_durable_identities() {
    let replies = AtomicUsize::new(0);
    let provider = MockProvider::new().rule_with("", move |_| {
        let number = replies.fetch_add(1, Ordering::SeqCst);
        hypothesis_json(
            &format!("independent generation trial {number}"),
            "a distinct measurable prediction",
        )
    });
    let mut f = fixture_with(provider, |goal| {
        goal.budget.max_iterations = 1;
        goal.budget.max_model_calls = 13;
        goal.budget.reserve_calls_for_output = 1;
        goal.budget.max_debate_turns = 1;
    })
    .await;
    f.plan.id = PlanId::new();
    f.plan.revision += 1;
    f.plan.roles = vec![Role::Generation.as_str().into()];
    f.store.insert_plan(&f.plan).await.unwrap();
    let (provider, mut calls) = measured(&f, None);
    let (_, handle, _) = start(&f, provider.clone(), 4);
    let mut held = Vec::new();
    for _ in 0..4 {
        held.push(next(&mut calls).await);
    }
    let tasks = f.store.list_tasks(&f.run_id).await.unwrap();
    let started: Vec<_> = tasks
        .iter()
        .filter(|task| task.role == Role::Generation && task.attempts > 0)
        .collect();
    assert_eq!(started.len(), 4);
    assert!(started.iter().all(|task| {
        task.input_refs.is_empty()
            && task
                .payload
                .as_ref()
                .and_then(|p| p["trial"].as_u64())
                .is_some()
    }));
    let trials: std::collections::HashSet<_> = started
        .iter()
        .map(|task| task.payload.as_ref().unwrap()["trial"].as_u64().unwrap())
        .collect();
    assert_eq!(trials.len(), 4, "each running trial has a unique label");
    let hashes: std::collections::HashSet<_> = started
        .iter()
        .map(|task| task.input_hash.as_str())
        .collect();
    assert_eq!(
        hashes.len(),
        4,
        "parallel input-less proposals must not deduplicate one another"
    );
    assert!(
        started.iter().any(|a| started
            .iter()
            .any(|b| a.id != b.id && a.strategy == b.strategy)),
        "repeated strategies require distinct trials, not only strategy-specific identities"
    );
    for call in held {
        call.release();
    }
    let summary = tokio::time::timeout(TIMEOUT, handle)
        .await
        .unwrap()
        .unwrap()
        .unwrap();
    assert_eq!(summary.iterations, 1);
    assert_eq!(provider.completed.load(Ordering::SeqCst), 4);
    assert_eq!(
        f.store.budget_usage(&f.run_id).await.unwrap().model_calls,
        4
    );
}

#[tokio::test]
async fn zero_call_acquisitions_finish_after_the_last_model_round() {
    let f = isolated(1).await;
    let mut acquisitions = Vec::new();
    for index in 0..4 {
        let prerequisite =
            enqueue_review(&f, &format!("last-round acquisition prerequisite {index}")).await;
        let work = uruk::search::WorkRecord {
            work_key: uruk::search::WorkKey(format!("fp:offline-acquisition-{index}")),
            title: format!("offline acquired abstract {index}"),
            abstract_text: Some(format!(
                "The controlled experiment reports measured result {index}."
            )),
            ..Default::default()
        };
        f.store.insert_work(&f.run_id, &work, 1.0).await.unwrap();
        let mut acquisition = prerequisite.clone();
        acquisition.id = TaskId::new();
        acquisition.role = Role::Search;
        acquisition.strategy = "acquire".into();
        acquisition.input_refs = vec![work.work_key.0.clone()];
        acquisition.input_hash = ContentHash::of_str(&work.work_key.0);
        acquisition.reservation.model_calls = 0;
        acquisition.depends_on = vec![prerequisite.id];
        f.store.enqueue_task(&acquisition, None).await.unwrap();
        f.store
            .reserve_budget(
                &f.run_id,
                &acquisition.id,
                &acquisition.reservation,
                &f.goal.budget,
                false,
            )
            .await
            .unwrap();
        acquisitions.push(acquisition);
    }
    assert!(
        !f.goal.permissions.network,
        "the acquisition fixture must never grant network access"
    );
    let (provider, mut calls) = measured(&f, None);
    let (_, handle, limits) = start(&f, provider.clone(), 4);
    let mut held = Vec::new();
    for _ in 0..4 {
        held.push(next(&mut calls).await);
    }
    assert_eq!(f.store.get_run(&f.run_id).await.unwrap().iterations, 1);
    for call in held {
        call.release();
    }
    let summary = tokio::time::timeout(TIMEOUT, handle)
        .await
        .unwrap()
        .unwrap()
        .unwrap();
    assert_eq!(summary.iterations, 1);
    assert_eq!(summary.tasks_failed, 0);
    for acquisition in acquisitions {
        let task = f.store.get_task(&acquisition.id).await.unwrap();
        assert_eq!(task.state, TaskState::Completed);
        assert_eq!(task.attempts, 1);
        assert_eq!(task.actual_cost.model_calls, 0);
        let work = f
            .store
            .get_work(&f.run_id, &task.input_refs[0])
            .await
            .unwrap();
        let source = f
            .store
            .get_source(
                &work
                    .source_id
                    .expect("acquisition links the retained source"),
            )
            .await
            .unwrap();
        assert_eq!(source.access, AccessLevel::AbstractOnly);
    }
    let usage = f.store.budget_usage(&f.run_id).await.unwrap();
    assert_eq!(usage.model_calls, 4);
    assert_eq!(usage.reserved_calls, 0);
    assert_eq!(provider.completed.load(Ordering::SeqCst), 4);
    assert_eq!(limits.available(), 4);
}

#[tokio::test]
async fn multi_pair_proximity_reserves_its_whole_call_bound_before_dispatch() {
    let mut f = fixture_with(
        MockProvider::new().default_reply(proximity_json()),
        |goal| {
            goal.budget.max_iterations = 1;
            goal.budget.max_model_calls = 7;
            goal.budget.reserve_calls_for_output = 1;
        },
    )
    .await;
    f.plan.id = PlanId::new();
    f.plan.revision += 1;
    f.plan.roles = vec![Role::Proximity.as_str().into()];
    f.store.insert_plan(&f.plan).await.unwrap();
    for index in 0..4 {
        let item = seed_item(&f, &format!("shared measurement mechanism variant {index}")).await;
        seed_review(&f, &item).await;
    }
    let (provider, mut calls) = measured(&f, None);
    let (_, mut handle, _) = start(&f, provider, 1);
    let first = next(&mut calls).await;
    let task = f
        .store
        .list_tasks(&f.run_id)
        .await
        .unwrap()
        .into_iter()
        .find(|task| task.role == Role::Proximity)
        .unwrap();
    assert_eq!(task.reservation.model_calls, 6);
    assert_eq!(
        f.store
            .budget_usage(&f.run_id)
            .await
            .unwrap()
            .reserved_calls,
        6
    );
    first.release();
    let summary = tokio::time::timeout(TIMEOUT, async {
        loop {
            tokio::select! {
                result = &mut handle => break result.unwrap().unwrap(),
                call = calls.recv() => match call {
                    Some(call) => call.release(),
                    // The provider closes when the scheduler exits, possibly before
                    // its join handle is observed ready. Read the terminal result.
                    None => break handle.await.unwrap().unwrap(),
                },
            }
        }
    })
    .await
    .unwrap();
    assert_eq!(summary.tasks_failed, 0);
    let completed = f.store.get_task(&task.id).await.unwrap();
    assert_eq!(completed.state, TaskState::Completed);
    assert!(completed.actual_cost.model_calls > 1);
    assert!(completed.actual_cost.model_calls <= completed.reservation.model_calls);
    let usage = f.store.budget_usage(&f.run_id).await.unwrap();
    assert_eq!(usage.reserved_calls, 0);
    assert_eq!(usage.model_calls, completed.actual_cost.model_calls);
    assert!(
        usage.model_calls <= 6,
        "the deliverable's reserved call must remain untouched"
    );
}
