mod common;

use common::*;
use std::sync::{Arc, Mutex};
use time::OffsetDateTime;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use tokio_util::sync::CancellationToken;
use uruk::agents::{outputs::ReviewOutput, reflection, search};
use uruk::provider::MockProvider;
use uruk::records::*;
use uruk::store::RecordBatch;

fn output(verdict: &str) -> String {
    serde_json::json!({
        "assessment_text": "The mechanism is coherent but still needs empirical testing.",
        "verdict": verdict,
        "novelty_assessment": "The supplied material does not settle whether the mechanism is novel."
    }).to_string()
}

fn review_record(f: &Fixture, item: &ResearchItem, verdict: Option<ReviewVerdict>) -> Review {
    Review {
        id: ReviewId::new(),
        schema_version: SCHEMA_VERSION,
        run_id: f.run_id.clone(),
        item_id: item.id.clone(),
        item_hash: item.content_hash.clone(),
        strategy: ReviewStrategy::Initial,
        verdict,
        assessment_text: "A screening result, not empirical evidence.".into(),
        evidence: vec![],
        objections: vec![],
        unknowns: vec![],
        next_actions: vec![],
        execution_requests: vec![],
        observations: vec![],
        score: None,
        author: Author::Researcher,
        produced_by: None,
        created_at: OffsetDateTime::now_utc(),
    }
}

fn search_task(f: &Fixture, item: &ResearchItem, purpose: &str) -> Task {
    Task {
        id: TaskId::new(),
        schema_version: SCHEMA_VERSION,
        run_id: f.run_id.clone(),
        role: Role::Search,
        strategy: "discover".into(),
        goal_id: f.goal.id.clone(),
        plan_id: f.plan.id.clone(),
        input_refs: vec![item.id.0.clone()],
        input_hash: item.content_hash.clone(),
        prompt_id: None,
        prompt_hash: None,
        model: None,
        provider: None,
        payload: Some(serde_json::json!({"purpose": purpose})),
        feedback_id: None,
        depends_on: vec![],
        priority: 1.0,
        priority_rationale: "Find prior work for this hypothesis.".into(),
        permissions: f.goal.permissions.clone(),
        reservation: CostReservation { model_calls: 0 },
        state: TaskState::Pending,
        attempts: 0,
        max_attempts: 1,
        seed: 7,
        output_refs: vec![],
        actual_cost: CostActual::default(),
        error: None,
        failure: None,
        created_at: OffsetDateTime::now_utc(),
        started_at: None,
        finished_at: None,
    }
}

fn discovery_audit(f: &Fixture, task: &Task, acquisitions: &[TaskId]) -> Decision {
    Decision {
        id: DecisionId::new(),
        schema_version: SCHEMA_VERSION,
        run_id: f.run_id.clone(),
        kind: DecisionKind::Scheduling,
        actor: Actor::Agent("search".into()),
        reason: "A bounded hypothesis-specific search.".into(),
        referenced: vec![],
        payload: serde_json::json!({
            "discovery_task_id": task.id,
            "acquisition_task_ids": acquisitions,
            "queries": ["thermal drift replication"],
            "searches_planned": 1,
            "searches_executed": 1,
            "connector_errors": []
        }),
        created_at: OffsetDateTime::now_utc(),
    }
}

#[tokio::test]
async fn initial_screen_never_reads_sources_or_invokes_tools_even_with_grants() {
    let f = fixture_with(
        MockProvider::new().rule(anchor::REFLECTION_INITIAL, output("pass")),
        |goal| {
            goal.permissions.network = true;
            goal.permissions.allowed_tools = vec!["search:openalex".into(), "exec:python3".into()];
        },
    )
    .await;
    seed_source(
        &f,
        "Supplied",
        "SOURCE_CONTENT_MUST_NOT_REACH_INITIAL_SCREEN",
    )
    .await;
    let item = seed_item(&f, "Thermal drift").await;
    let reviewed = reflection::review(
        &context(&f, CancellationToken::new()),
        &item,
        ReviewStrategy::Initial,
        None,
    )
    .await
    .unwrap();
    assert!(reviewed.review.passes_initial());
    assert_eq!(reviewed.cost.tool_executions, 0);
    assert!(
        f.store
            .list_search_records(&f.run_id)
            .await
            .unwrap()
            .is_empty()
    );
    assert!(!f.provider.seen_prompts()[0].contains("SOURCE_CONTENT_MUST_NOT_REACH_INITIAL_SCREEN"));
}

#[tokio::test]
async fn full_review_rejects_missing_uncertain_and_rejected_initial_verdicts_before_model_call() {
    let f = fixture(MockProvider::new()).await;
    seed_source(&f, "Supplied", "A relevant observation.").await;
    for verdict in [
        None,
        Some(ReviewVerdict::Uncertain),
        Some(ReviewVerdict::Reject),
    ] {
        let item = seed_item(&f, &format!("Candidate {verdict:?}")).await;
        let review = review_record(&f, &item, verdict);
        f.store.insert_review(&review).await.unwrap();
        let err = reflection::review(
            &context(&f, CancellationToken::new()),
            &item,
            ReviewStrategy::Full,
            None,
        )
        .await
        .unwrap_err();
        assert!(err.to_string().contains("explicit initial pass"), "{err}");
    }
    assert_eq!(f.provider.call_count(), 0);
}

#[tokio::test]
async fn stale_pass_and_a_pass_followed_by_rejection_never_admit_full_review() {
    let f = fixture(MockProvider::new()).await;
    seed_source(&f, "Supplied", "A relevant observation.").await;
    let mut stale_item = seed_item(&f, "Stale").await;
    let stale = review_record(&f, &stale_item, Some(ReviewVerdict::Pass));
    f.store.insert_review(&stale).await.unwrap();
    stale_item.content_hash = ContentHash::of_str("a different item version");
    let rejected_item = seed_item(&f, "Rejected").await;
    for verdict in [ReviewVerdict::Pass, ReviewVerdict::Reject] {
        f.store
            .insert_review(&review_record(&f, &rejected_item, Some(verdict)))
            .await
            .unwrap();
    }
    for item in [&stale_item, &rejected_item] {
        let err = reflection::review(
            &context(&f, CancellationToken::new()),
            item,
            ReviewStrategy::Full,
            None,
        )
        .await
        .unwrap_err();
        assert!(err.to_string().contains("explicit initial pass"), "{err}");
    }
    assert_eq!(f.provider.call_count(), 0);
}

#[tokio::test]
async fn historical_review_without_verdict_is_not_a_pass() {
    let f = fixture(MockProvider::new()).await;
    let item = seed_item(&f, "Historical").await;
    let mut json =
        serde_json::to_value(review_record(&f, &item, Some(ReviewVerdict::Pass))).unwrap();
    json.as_object_mut().unwrap().remove("verdict");
    let historical: Review = serde_json::from_value(json).unwrap();
    assert_eq!(historical.verdict, None);
    assert!(!historical.passes_initial());
    assert!(!historical.invalidates());
}

#[test]
fn generated_initial_and_deep_reviews_require_explicit_verdicts() {
    let review: ReviewOutput = serde_json::from_value(serde_json::json!({
        "assessment_text": "No explicit decision was supplied."
    }))
    .unwrap();
    for strategy in [ReviewStrategy::Initial, ReviewStrategy::DeepVerification] {
        let error = review.validate_for(strategy).unwrap_err();
        assert!(error.to_string().contains("explicit verdict"), "{error}");
    }
}

#[tokio::test]
async fn only_justified_fundamental_deep_rejection_invalidates_the_item() {
    let f = fixture(MockProvider::new()).await;
    let item = seed_item(&f, "Assumption failure").await;
    let mut review = review_record(&f, &item, Some(ReviewVerdict::Reject));
    review.strategy = ReviewStrategy::DeepVerification;
    review.objections.push(Objection {
        description: "The proposed mechanism requires energy conservation to fail.".into(),
        fatal: true,
        fundamental: true,
        targets: Some("energy is produced without input".into()),
        rationale: Some(
            "Supplying energy changes the central claim of spontaneous production.".into(),
        ),
        suggested_check: None,
    });
    assert!(review.invalidates());
    review.objections[0].fundamental = false;
    assert!(
        !review.invalidates(),
        "a repairable detail is not a fatal premise"
    );
    review.objections[0].fundamental = true;
    review.objections[0].rationale = None;
    assert!(
        !review.invalidates(),
        "fatal labels without justification cannot invalidate"
    );
}

#[test]
fn deep_output_rejects_fatal_labels_on_repairable_errors_and_inconsistent_passes() {
    let base = serde_json::json!({
        "assessment_text": "The protocol needs recalibration.",
        "verdict": "reject",
        "objections": [{
            "description": "The calibration interval needs adjustment.",
            "fatal": true,
            "fundamental": false,
            "targets": "calibration interval",
            "rationale": "The interval can be changed while preserving the central mechanism."
        }]
    });
    let review: ReviewOutput = serde_json::from_value(base.clone()).unwrap();
    assert!(
        review
            .validate_for(ReviewStrategy::DeepVerification)
            .unwrap_err()
            .to_string()
            .contains("repairable")
    );
    let mut uncertain = base.clone();
    uncertain["verdict"] = serde_json::json!("uncertain");
    uncertain["objections"][0]["fatal"] = serde_json::json!(false);
    let review: ReviewOutput = serde_json::from_value(uncertain).unwrap();
    review
        .validate_for(ReviewStrategy::DeepVerification)
        .unwrap();
    let mut unjustified_reject = base.clone();
    unjustified_reject["objections"][0]["fatal"] = serde_json::json!(false);
    let review: ReviewOutput = serde_json::from_value(unjustified_reject).unwrap();
    assert!(
        review
            .validate_for(ReviewStrategy::DeepVerification)
            .unwrap_err()
            .to_string()
            .contains("fundamental assumption failure")
    );
    let mut inconsistent_pass = base;
    inconsistent_pass["verdict"] = serde_json::json!("pass");
    inconsistent_pass["objections"][0]["fundamental"] = serde_json::json!(true);
    let review: ReviewOutput = serde_json::from_value(inconsistent_pass).unwrap();
    assert!(
        review
            .validate_for(ReviewStrategy::DeepVerification)
            .unwrap_err()
            .to_string()
            .contains("reject verdict")
    );
}

#[tokio::test]
async fn discovery_requires_both_network_and_connector_grants_before_planning() {
    for (network, connector) in [(false, true), (true, false)] {
        let f = fixture_with(MockProvider::new(), |goal| {
            goal.permissions.network = network;
            if connector {
                goal.permissions
                    .allowed_tools
                    .push("search:openalex".into());
            }
        })
        .await;
        let item = seed_item(&f, "Permission check").await;
        let task = search_task(&f, &item, "full_review");
        let error = search::run_search(
            &context(&f, CancellationToken::new()),
            &task,
            &mut RecordBatch::default(),
        )
        .await
        .unwrap_err();
        assert!(error.to_string().contains("no search connector"), "{error}");
        assert_eq!(f.provider.call_count(), 0);
        assert!(
            f.store
                .list_search_records(&f.run_id)
                .await
                .unwrap()
                .is_empty()
        );
    }
}

#[tokio::test]
async fn permissions_off_full_review_persists_supplied_material_novelty_limits() {
    let f = fixture(MockProvider::new().rule(anchor::REFLECTION_FULL, output("uncertain"))).await;
    seed_source(
        &f,
        "Supplied",
        "The supplied study describes a competing mechanism.",
    )
    .await;
    let item = seed_item(&f, "Limited coverage").await;
    f.store
        .insert_review(&review_record(&f, &item, Some(ReviewVerdict::Pass)))
        .await
        .unwrap();
    let reviewed = reflection::review(
        &context(&f, CancellationToken::new()),
        &item,
        ReviewStrategy::Full,
        None,
    )
    .await
    .unwrap();
    assert!(
        reviewed
            .review
            .assessment_text
            .contains("Novelty assessment:")
    );
    assert!(
        reviewed
            .review
            .assessment_text
            .contains("no connector is granted")
    );
    assert!(
        reviewed
            .review
            .assessment_text
            .contains("not the wider literature")
    );
    assert!(f.provider.seen_prompts()[0].contains("no connector is granted"));
    assert!(
        f.store
            .list_search_records(&f.run_id)
            .await
            .unwrap()
            .is_empty()
    );
}

#[tokio::test]
async fn reused_acquisition_is_a_prerequisite_and_failed_search_is_not_complete_coverage() {
    let f = fixture(MockProvider::new()).await;
    let item = seed_item(&f, "Barrier").await;
    let mut discovery = search_task(&f, &item, "full_review");
    discovery.state = TaskState::Completed;
    let mut acquisition = search_task(&f, &item, "full_review");
    acquisition.strategy = "acquire".into();
    // Reused work belongs to some earlier discovery, not the current one.
    acquisition.depends_on = vec![TaskId::new()];
    let audit = discovery_audit(&f, &discovery, &[acquisition.id.clone()]);
    let mut tasks = vec![discovery, acquisition];
    let status = search::targeted_search_status(
        &tasks,
        std::slice::from_ref(&audit),
        &item.id,
        &f.goal.id,
        "full_review",
    );
    assert!(status.pending);
    assert!(!status.complete);
    assert!(status.dependencies.contains(&tasks[1].id));
    tasks[1].state = TaskState::Completed;
    let status = search::targeted_search_status(
        &tasks,
        std::slice::from_ref(&audit),
        &item.id,
        &f.goal.id,
        "full_review",
    );
    assert!(!status.pending);
    assert!(status.complete);
    let mut failed_audit = audit;
    failed_audit.payload["connector_errors"] = serde_json::json!(["openalex: unavailable"]);
    let status = search::targeted_search_status(
        &tasks,
        &[failed_audit],
        &item.id,
        &f.goal.id,
        "full_review",
    );
    assert!(!status.pending);
    assert!(!status.complete);
    assert!(status.coverage.contains("openalex: unavailable"));
    assert!(
        status
            .coverage
            .contains("do not claim a complete literature search")
    );
}

// This is the only test in this executable that changes a connector endpoint.
static SEARCH_ENV: Mutex<()> = Mutex::new(());

struct ConnectorFixture {
    server: tokio::task::JoinHandle<()>,
    previous_endpoint: Option<std::ffi::OsString>,
}

impl Drop for ConnectorFixture {
    fn drop(&mut self) {
        self.server.abort();
        // SAFETY: the test's environment lock outlives this fixture.
        unsafe {
            match &self.previous_endpoint {
                Some(value) => std::env::set_var("URUK_OPENALEX_BASE", value),
                None => std::env::remove_var("URUK_OPENALEX_BASE"),
            }
        }
    }
}

#[tokio::test(flavor = "multi_thread")]
#[expect(clippy::await_holding_lock)]
async fn per_hypothesis_queries_and_fresh_acquisition_gate_the_full_review() {
    let _guard = SEARCH_ENV.lock().unwrap_or_else(|error| error.into_inner());
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let endpoint = format!("http://{}", listener.local_addr().unwrap());
    let old_endpoint = std::env::var_os("URUK_OPENALEX_BASE");
    // SAFETY: the only environment writer in this test executable is serialized.
    unsafe {
        std::env::set_var("URUK_OPENALEX_BASE", &endpoint);
    }
    let requests = Arc::new(Mutex::new(Vec::<String>::new()));
    let request_log = requests.clone();
    let server = tokio::spawn(async move {
        loop {
            let (mut socket, _) = listener.accept().await.unwrap();
            let request_log = request_log.clone();
            tokio::spawn(async move {
                let mut bytes = [0; 8192];
                let mut count = 0;
                loop {
                    let read = socket.read(&mut bytes[count..]).await.unwrap();
                    count += read;
                    if read == 0
                        || bytes[..count]
                            .windows(4)
                            .any(|window| window == b"\r\n\r\n")
                    {
                        break;
                    }
                }
                request_log
                    .lock()
                    .unwrap()
                    .push(String::from_utf8_lossy(&bytes[..count]).into_owned());
                let body = serde_json::json!({
                    "meta": {"count": 1},
                    "results": [{
                        "id": "https://openalex.org/W9999999999",
                        "doi": "https://doi.org/10.1234/review-gate",
                        "title": "Thermal drift and electrode fouling",
                        "display_name": "Thermal drift and electrode fouling",
                        "publication_year": 2024,
                        "open_access": {"is_oa": false},
                        "abstract_inverted_index": {"FRESH_ACQUISITION_READABLE_TEXT": [0]}
                    }]
                })
                .to_string();
                let response = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                );
                socket.write_all(response.as_bytes()).await.unwrap();
            });
        }
    });
    let _connector = ConnectorFixture {
        server,
        previous_endpoint: old_endpoint,
    };
    let f = fixture_with(
        MockProvider::new()
            .rule(anchor::SEARCH_PLAN_QUERIES, "{\"queries\": []}")
            .rule(anchor::REFLECTION_FULL, output("uncertain")),
        |goal| {
            goal.permissions.network = true;
            goal.permissions
                .allowed_tools
                .push("search:openalex".into());
        },
    )
    .await;
    seed_source(&f, "Supplied", "Old supplied material, before discovery.").await;
    let first = seed_item(&f, "Thermal drift").await;
    let second = seed_item(&f, "Electrode fouling").await;
    for item in [&first, &second] {
        f.store
            .insert_review(&review_record(&f, item, Some(ReviewVerdict::Pass)))
            .await
            .unwrap();
        let discovery = search_task(&f, item, "full_review");
        f.store.enqueue_task(&discovery, None).await.unwrap();
        let ctx = context(&f, CancellationToken::new());
        let mut batch = RecordBatch::default();
        search::run_search(&ctx, &discovery, &mut batch)
            .await
            .unwrap();
        f.store
            .commit_task(
                &discovery.id,
                TaskState::Completed,
                &batch,
                CostActual::default(),
                None,
                None,
            )
            .await
            .unwrap();
        let error = reflection::review(&ctx, item, ReviewStrategy::Full, None)
            .await
            .unwrap_err();
        assert!(
            error.to_string().contains("every acquisition prerequisite"),
            "{error}"
        );
    }
    let searches = f.store.list_search_records(&f.run_id).await.unwrap();
    assert!(searches.iter().any(|s| s.query.contains("Thermal drift")));
    assert!(
        searches
            .iter()
            .any(|s| s.query.contains("Electrode fouling"))
    );
    let tasks = f.store.list_tasks(&f.run_id).await.unwrap();
    let acquisitions = tasks
        .iter()
        .filter(|task| task.strategy == "acquire")
        .collect::<Vec<_>>();
    assert_eq!(
        acquisitions.len(),
        1,
        "both discoveries reuse the same work acquisition"
    );
    let acquisition = acquisitions[0];
    let ctx = context(&f, CancellationToken::new());
    let mut batch = RecordBatch::default();
    search::run_search(&ctx, acquisition, &mut batch)
        .await
        .unwrap();
    f.store
        .commit_task(
            &acquisition.id,
            TaskState::Completed,
            &batch,
            CostActual::default(),
            None,
            None,
        )
        .await
        .unwrap();
    for item in [&first, &second] {
        let reviewed = reflection::review(&ctx, item, ReviewStrategy::Full, None)
            .await
            .unwrap();
        assert!(reviewed.review.assessment_text.contains("Query coverage:"));
        let prompt = f.provider.seen_prompts().last().unwrap().clone();
        assert!(prompt.contains("FRESH_ACQUISITION_READABLE_TEXT"));
    }
    assert_eq!(requests.lock().unwrap().len(), 4);
}

#[tokio::test]
async fn full_review_with_connector_grants_cannot_skip_targeted_discovery() {
    let f = fixture_with(MockProvider::new(), |goal| {
        goal.permissions.network = true;
        goal.permissions
            .allowed_tools
            .push("search:openalex".into());
    })
    .await;
    seed_source(
        &f,
        "Supplied",
        "A supplied observation is not a targeted search.",
    )
    .await;
    let item = seed_item(&f, "Needs discovery").await;
    f.store
        .insert_review(&review_record(&f, &item, Some(ReviewVerdict::Pass)))
        .await
        .unwrap();
    let error = reflection::review(
        &context(&f, CancellationToken::new()),
        &item,
        ReviewStrategy::Full,
        None,
    )
    .await
    .unwrap_err();
    assert!(
        error.to_string().contains("hypothesis-specific discovery"),
        "{error}"
    );
    assert_eq!(f.provider.call_count(), 0);
}

#[tokio::test]
async fn narrower_review_permissions_do_not_bypass_an_existing_acquisition_barrier() {
    let f = fixture(MockProvider::new()).await;
    seed_source(&f, "Supplied", "Old supplied material.").await;
    let item = seed_item(&f, "Pending acquisition").await;
    f.store
        .insert_review(&review_record(&f, &item, Some(ReviewVerdict::Pass)))
        .await
        .unwrap();
    let mut discovery = search_task(&f, &item, "full_review");
    discovery.state = TaskState::Completed;
    f.store.enqueue_task(&discovery, None).await.unwrap();
    let mut acquisition = search_task(&f, &item, "full_review");
    acquisition.strategy = "acquire".into();
    acquisition.input_refs = vec!["doi:10.1234/pending".into()];
    acquisition.depends_on = vec![discovery.id.clone()];
    f.store.enqueue_task(&acquisition, None).await.unwrap();
    f.store
        .insert_decision(&discovery_audit(&f, &discovery, &[acquisition.id]))
        .await
        .unwrap();
    let error = reflection::review(
        &context(&f, CancellationToken::new()),
        &item,
        ReviewStrategy::Full,
        None,
    )
    .await
    .unwrap_err();
    assert!(
        error.to_string().contains("every acquisition prerequisite"),
        "{error}"
    );
    assert_eq!(f.provider.call_count(), 0);
}

#[test]
fn initial_screen_cannot_assert_source_evidence_it_did_not_read() {
    let review: ReviewOutput = serde_json::from_value(serde_json::json!({
        "assessment_text": "A fabricated source-grounded initial screen.",
        "verdict": "pass",
        "evidence": [{"source_id": "src_unread", "claim": "the mechanism works", "relation": "supports"}]
    })).unwrap();
    let error = review.validate_for(ReviewStrategy::Initial).unwrap_err();
    assert!(
        error
            .to_string()
            .contains("cannot claim to have consulted evidence"),
        "{error}"
    );
}
