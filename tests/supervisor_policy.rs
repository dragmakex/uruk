mod common;

use common::*;
use time::OffsetDateTime;
use uruk::agents::supervisor::{self, Weights, WorkItem};
use uruk::provider::MockProvider;
use uruk::records::*;

async fn selected(f: &Fixture, roles: &[Role], limit: usize, iteration: u32) -> Vec<WorkItem> {
    let mut plan = f.plan.clone();
    plan.roles = roles.iter().map(|r| r.as_str().to_string()).collect();
    supervisor::select_work(
        &f.store,
        &f.run_id,
        &f.goal,
        &plan,
        &Weights::default(),
        limit,
        iteration,
    )
    .await
    .unwrap()
}

fn queued(f: &Fixture, proposal: &WorkItem) -> Task {
    Task {
        id: TaskId::new(),
        schema_version: SCHEMA_VERSION,
        run_id: f.run_id.clone(),
        role: proposal.role,
        strategy: proposal.strategy.clone(),
        goal_id: f.goal.id.clone(),
        plan_id: f.plan.id.clone(),
        input_hash: ContentHash::of_str("policy test"),
        input_refs: proposal.input_refs.clone(),
        prompt_id: None,
        prompt_hash: None,
        model: Some("mock".into()),
        provider: Some("mock".into()),
        payload: proposal.payload.clone(),
        feedback_id: None,
        depends_on: vec![],
        priority: proposal.priority,
        priority_rationale: proposal.rationale.clone(),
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
    }
}

#[tokio::test]
async fn first_branch_learns_only_from_same_owner_and_stays_pinned() {
    use uruk::store::OwnerDigest;
    let mut f = fixture_owned(MockProvider::new(), BROWSER_TOKEN).await;
    let template = f.store.get_run(&f.run_id).await.unwrap();
    let proposal = selected(&f, &[Role::Generation], 1, 0).await.remove(0);
    let owner = OwnerDigest::from_token(BROWSER_TOKEN);
    let other = OwnerDigest::from_token("another browser");
    let original = f.run_id.clone();
    for index in 0..7 {
        f.run_id = RunId::new();
        f.goal.id = GoalId::new();
        f.goal.run_id = f.run_id.clone();
        f.goal.question = format!("distinct question {index}");
        let run = Run {
            id: f.run_id.clone(),
            goal_id: f.goal.id.clone(),
            plan_id: None,
            ..template.clone()
        };
        let identity = if index == 4 { &other } else { &owner };
        f.store
            .create_run_owned(&run, &f.goal, identity)
            .await
            .unwrap();
        f.plan = supervisor::build_plan(&f.goal, 0);
        f.store.insert_plan(&f.plan).await.unwrap();
        if index >= 4 {
            let first = selected(&f, &[Role::Generation], 1, 0).await;
            assert_eq!(
                first[0].strategy,
                if index == 4 || index == 6 {
                    "literature"
                } else {
                    "assumptions"
                }
            );
            if index != 5 {
                continue;
            }
        }
        for strategy in ["literature", "assumptions"] {
            let mut task = queued(&f, &proposal);
            task.strategy = strategy.into();
            f.store.enqueue_task(&task, None).await.unwrap();
            assert!(f.store.claim_task(&task.id).await.unwrap());
            let mut candidate = seed_item(&f, strategy).await;
            candidate.id = ItemId::new();
            candidate.produced_by = Some(task.id.clone());
            f.store.insert_item(&candidate).await.unwrap();
            let mut review = seed_review(&f, &candidate).await;
            if (strategy == "literature") == (index < 4) {
                review.id = ReviewId::new();
                review.verdict = Some(ReviewVerdict::Reject);
                f.store.insert_review(&review).await.unwrap();
            }
            f.store
                .complete_task(
                    &task.id,
                    TaskState::Completed,
                    vec![candidate.id.0],
                    CostActual {
                        model_calls: 1,
                        ..Default::default()
                    },
                    None,
                )
                .await
                .unwrap();
        }
        f.store
            .finish_run(
                &f.run_id,
                RunState::Completed,
                StopCondition::RoundsCompleted,
            )
            .await
            .unwrap();
    }
    let pinned = f
        .store
        .record_or_replay_choice(&original, 0, "exploration", "unexpected")
        .await
        .unwrap();
    assert_eq!(pinned, "literature-v1");
}

#[tokio::test]
async fn unavailable_pair_does_not_stall_other_comparisons() {
    let f = fixture(MockProvider::new()).await;
    for name in ["alpha", "beta", "gamma"] {
        let item = seed_item(&f, name).await;
        seed_review(&f, &item).await;
    }
    let first = selected(&f, &[Role::Ranking], 20, 0).await;
    let busy = &first[0];
    let task = queued(&f, busy);
    f.store.enqueue_task(&task, None).await.unwrap();
    let next = selected(&f, &[Role::Ranking], 20, 0).await;
    assert!(
        next.iter()
            .all(|w| w.input_refs[..2] != busy.input_refs[..2])
    );
    assert!(
        next.iter().any(|w| w.role == Role::Ranking),
        "an independent pair must remain available"
    );
    f.store
        .complete_task(
            &task.id,
            TaskState::Completed,
            vec![],
            CostActual::default(),
            None,
        )
        .await
        .unwrap();
    let after = selected(&f, &[Role::Ranking], 20, 0).await;
    assert!(
        after
            .iter()
            .any(|w| w.input_refs[..2] != busy.input_refs[..2])
    );
}

#[tokio::test]
async fn generation_is_not_tied_to_dispatch_round_parity() {
    let f = fixture(MockProvider::new()).await;
    let even = selected(&f, &[Role::Generation], 20, 0).await;
    let odd = selected(&f, &[Role::Generation], 20, 999).await;
    let identities = |work: Vec<WorkItem>| {
        work.into_iter()
            .map(|w| (w.strategy, w.payload))
            .collect::<Vec<_>>()
    };
    assert_eq!(identities(even), identities(odd));
}

#[tokio::test]
async fn generation_trials_stay_unique_as_producer_occupancy_changes() {
    let f = fixture(MockProvider::new()).await;
    let mut admitted = Vec::new();
    for _ in 0..2 {
        let work = selected(&f, &[Role::Generation], 4, 0).await;
        assert_eq!(work.len(), 4);
        for proposal in &work {
            let task = queued(&f, proposal);
            f.store.enqueue_task(&task, None).await.unwrap();
            admitted.push(task);
        }
    }

    // The old allocator counted tasks and current producers separately. Once
    // most of the second batch settled, that sum reused trials from the first.
    for task in admitted.iter().take(7) {
        f.store
            .complete_task(
                &task.id,
                TaskState::Completed,
                vec![],
                CostActual::default(),
                None,
            )
            .await
            .unwrap();
    }
    let next = selected(&f, &[Role::Generation], 4, 0).await;
    assert_eq!(next.len(), 4);

    let existing_trials = f
        .store
        .list_tasks(&f.run_id)
        .await
        .unwrap()
        .into_iter()
        .filter(|task| task.role == Role::Generation)
        .map(|task| task.payload.unwrap()["trial"].as_u64().unwrap());
    let new_trials = next
        .iter()
        .map(|work| work.payload.as_ref().unwrap()["trial"].as_u64().unwrap());
    let unique: std::collections::BTreeSet<_> = existing_trials.chain(new_trials).collect();
    assert_eq!(
        unique.len(),
        admitted.len() + next.len(),
        "every persisted generation trial owns a globally unique numeric label"
    );
}

#[tokio::test]
async fn in_flight_producers_share_one_budget_aware_candidate_bound() {
    let f = fixture_with(MockProvider::new(), |g| {
        g.budget.max_model_calls = 8;
        g.budget.reserve_calls_for_output = 2;
    })
    .await;
    let work = selected(&f, &[Role::Generation], 20, 0).await;
    assert_eq!(
        work.len(),
        3,
        "six working calls cover three generation/screen opportunities"
    );
    for proposal in &work {
        f.store
            .enqueue_task(&queued(&f, proposal), None)
            .await
            .unwrap();
    }
    assert!(
        selected(&f, &[Role::Generation], 20, 0).await.is_empty(),
        "queued producers already own the remaining opportunities"
    );
}

#[tokio::test]
async fn exploration_can_continue_after_twelve_candidates() {
    let f = fixture(MockProvider::new()).await;
    for n in 0..13 {
        let mut item = seed_item(&f, &format!("seed {n}")).await;
        item.id = ItemId::new();
        item.author = Author::Agent {
            role: "generation".into(),
            strategy: "literature".into(),
        };
        f.store.insert_item(&item).await.unwrap();
    }
    assert!(
        selected(&f, &[Role::Generation], 4, 0)
            .await
            .iter()
            .any(|w| w.role == Role::Generation)
    );
}

#[tokio::test]
async fn all_approved_checks_survive_zero_model_selection_capacity() {
    let f = fixture_with(MockProvider::new(), |g| {
        g.permissions.execute = true;
        g.permissions.allowed_tools = vec!["sh".into()];
    })
    .await;
    let item = seed_item(&f, "checked claim").await;
    let mut review = seed_review(&f, &item).await;
    review.id = ReviewId::new();
    review.execution_requests = (0..7)
        .map(|n| {
            serde_json::json!({
                "program":"sh", "args":["-c",format!("printf {n}")], "inputs":[],
                "purpose":"evaluate a separate boundary condition", "target_claim":"checked claim"
            })
        })
        .collect();
    f.store.insert_review(&review).await.unwrap();
    let work = selected(&f, &[Role::Generation], 0, 0).await;
    assert_eq!(work.iter().filter(|w| w.role == Role::Tool).count(), 7);
    assert!(work.iter().all(|w| w.role == Role::Tool));
}

#[tokio::test]
async fn unscreened_and_unknown_screening_never_enter_ranking() {
    let f = fixture(MockProvider::new()).await;
    let a = seed_item(&f, "unscreened").await;
    let b = seed_item(&f, "unknown historical screen").await;
    let mut review = seed_review(&f, &b).await;
    review.id = ReviewId::new();
    review.item_id = a.id.clone();
    review.item_hash = a.content_hash.clone();
    review.verdict = None;
    f.store.insert_review(&review).await.unwrap();
    assert!(selected(&f, &[Role::Ranking], 20, 0).await.is_empty());
}

#[tokio::test]
async fn independent_generation_trials_have_distinct_durable_identities() {
    let f = fixture(MockProvider::new()).await;
    let work = selected(&f, &[Role::Generation], 8, 0).await;
    let identities: std::collections::BTreeSet<_> = work
        .iter()
        .map(|w| format!("{}:{}", w.strategy, w.payload.as_ref().unwrap()["trial"]))
        .collect();
    assert_eq!(identities.len(), work.len());
    assert!(
        work.iter().filter(|w| w.strategy == "assumptions").count() > 1
            || work.iter().filter(|w| w.strategy == "literature").count() > 1
            || work.iter().filter(|w| w.strategy == "debate").count() > 1,
        "one strategy must support more than one concurrent trial"
    );
}
