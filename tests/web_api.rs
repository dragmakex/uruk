//! Web API adapter checks: routes, view models, errors, and SSE.
//!
//! Everything runs offline against a temporary SQLite store and the mock
//! provider, through `tower::ServiceExt::oneshot` (no sockets).

mod common;

use axum::body::Body;
use axum::http::{Request, StatusCode, header};
use http_body_util::BodyExt;
use std::sync::Arc;
use time::OffsetDateTime;
use tower::ServiceExt;
use uruk::provider::MockProvider;
use uruk::records::{
    ContentHash, CostActual, CostReservation, Mode, Role, RunState, SCHEMA_VERSION, Task, TaskId,
    TaskState,
};
use uruk::web::{AppState, WebConfig, router};

/// A router over a fresh on-disk store (so exports and resumes work), plus
/// the fixture that seeded it. The fixture run is owned by the browser
/// behind [`common::BROWSER_TOKEN`], which [`get`] and [`post_json`]
/// present; cross-browser isolation itself is covered in `web_owner.rs`.
async fn seeded_app(mode: Mode) -> (axum::Router, common::Fixture) {
    let fixture = common::fixture_owned(mode, MockProvider::new(), common::BROWSER_TOKEN).await;
    let state = AppState::new(
        fixture.store.clone(),
        fixture.provider.clone(),
        WebConfig {
            sse_poll: std::time::Duration::from_millis(20),
            ..WebConfig::default()
        },
    );
    (router(state), fixture)
}

async fn empty_app() -> (axum::Router, tempfile::TempDir) {
    let dir = tempfile::tempdir().expect("tempdir");
    let store = uruk::store::Store::open(dir.path().join(".uruk/state.sqlite"))
        .await
        .expect("open store");
    let state = AppState::new(store, Arc::new(MockProvider::new()), WebConfig::default());
    (router(state), dir)
}

async fn body_json(response: axum::response::Response) -> serde_json::Value {
    let bytes = response
        .into_body()
        .collect()
        .await
        .expect("collect body")
        .to_bytes();
    serde_json::from_slice(&bytes).expect("response body is JSON")
}

fn get(uri: &str) -> Request<Body> {
    Request::builder()
        .uri(uri)
        .header(
            header::COOKIE,
            format!("uruk_browser={}", common::BROWSER_TOKEN),
        )
        .body(Body::empty())
        .expect("request")
}

fn post_json(uri: &str, body: serde_json::Value) -> Request<Body> {
    Request::builder()
        .method("POST")
        .uri(uri)
        .header(header::CONTENT_TYPE, "application/json")
        .header(
            header::COOKIE,
            format!("uruk_browser={}", common::BROWSER_TOKEN),
        )
        .body(Body::from(body.to_string()))
        .expect("request")
}

#[tokio::test]
async fn health_reports_ok_and_version() {
    let (app, _dir) = empty_app().await;
    let response = app.oneshot(get("/api/health")).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let body = body_json(response).await;
    assert_eq!(body["ok"], true);
    assert_eq!(body["version"], env!("CARGO_PKG_VERSION"));
}

#[tokio::test]
async fn run_listing_is_empty_for_a_fresh_project() {
    let (app, _dir) = empty_app().await;
    let response = app.oneshot(get("/api/runs")).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let body = body_json(response).await;
    assert_eq!(body["ok"], true);
    assert_eq!(body["runs"], serde_json::json!([]));
}

#[tokio::test]
async fn run_listing_includes_goal_and_state() {
    let (app, fixture) = seeded_app(Mode::Campaign).await;
    let response = app.oneshot(get("/api/runs")).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let body = body_json(response).await;
    let runs = body["runs"].as_array().expect("runs array");
    assert_eq!(runs.len(), 1);
    assert_eq!(runs[0]["id"], fixture.run_id.as_str());
    assert_eq!(runs[0]["state"], "running");
    assert_eq!(runs[0]["question"], fixture.goal.question);
    assert_eq!(runs[0]["mode"], "campaign");
}

#[tokio::test]
async fn unknown_run_returns_not_found_with_stable_error_kind() {
    let (app, _dir) = empty_app().await;
    let response = app.oneshot(get("/api/runs/run_missing")).await.unwrap();
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    let body = body_json(response).await;
    assert_eq!(body["ok"], false);
    assert_eq!(body["kind"], "not_found");
    assert!(body["error"].as_str().unwrap_or("").contains("run_missing"));
}

#[tokio::test]
async fn unknown_route_returns_json_not_found() {
    let (app, _dir) = empty_app().await;
    let response = app.oneshot(get("/api/nope")).await.unwrap();
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    let body = body_json(response).await;
    assert_eq!(body["ok"], false);
    assert_eq!(body["kind"], "not_found");
}

#[tokio::test]
async fn run_snapshot_reports_goal_plan_agents_and_budget_facts() {
    let (app, fixture) = seeded_app(Mode::Campaign).await;
    let uri = format!("/api/runs/{}", fixture.run_id);
    let response = app.oneshot(get(&uri)).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let body = body_json(response).await;

    assert_eq!(body["ok"], true);
    let snap = &body["snapshot"];
    assert_eq!(snap["run"]["id"], fixture.run_id.as_str());
    assert_eq!(snap["run"]["state"], "running");
    assert_eq!(snap["goal"]["question"], fixture.goal.question);
    assert_eq!(snap["goal"]["budget"]["max_model_calls"], 40);
    assert_eq!(snap["goal"]["budget"]["max_iterations"], 4);

    // The plan's roles become agent panels with the supervisor first. The
    // run is live but has no tasks yet: the supervisor is waiting and every
    // worker is idle.
    let agents = snap["agents"].as_array().expect("agents");
    assert_eq!(agents[0]["role"], "supervisor");
    assert_eq!(agents[0]["state"], "waiting");
    assert!(agents.len() > 1, "plan roles become agent panels");
    for agent in &agents[1..] {
        assert_eq!(agent["state"], "idle");
        assert_eq!(agent["counts"]["running"], 0);
    }

    // No invented facts: usage starts settled at zero with unknown cost.
    assert_eq!(snap["usage"]["model_calls"], 0);
    assert_eq!(snap["usage"]["cost_usd"], serde_json::Value::Null);
    assert_eq!(snap["stats"]["items"], 0);
    assert_eq!(snap["stats"]["leader"], serde_json::Value::Null);
}

/// A pending Generation task on the fixture run, ready to enqueue.
fn pending_generation_task(fixture: &common::Fixture) -> Task {
    Task {
        id: TaskId::new(),
        schema_version: SCHEMA_VERSION,
        run_id: fixture.run_id.clone(),
        role: Role::Generation,
        strategy: "literature".into(),
        goal_id: fixture.goal.id.clone(),
        plan_id: fixture.plan.id.clone(),
        input_refs: vec![],
        input_hash: ContentHash::of_str("reasoning-test"),
        prompt_id: None,
        prompt_hash: None,
        model: Some("deepseek-test".into()),
        provider: Some("swissai".into()),
        payload: None,
        feedback_id: None,
        depends_on: vec![],
        priority: 1.0,
        priority_rationale: "test".into(),
        permissions: fixture.goal.permissions.clone(),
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
async fn run_snapshot_counts_each_roles_starts_and_committed_records() {
    let (app, fixture) = seeded_app(Mode::Campaign).await;
    let task = pending_generation_task(&fixture);
    fixture.store.enqueue_task(&task, None).await.unwrap();
    assert!(fixture.store.claim_task(&task.id).await.unwrap());
    fixture
        .store
        .complete_task(
            &task.id,
            TaskState::Completed,
            vec!["item_a".into(), "review_b".into()],
            CostActual::default(),
            None,
        )
        .await
        .unwrap();

    let uri = format!("/api/runs/{}", fixture.run_id);
    let body = body_json(app.oneshot(get(&uri)).await.unwrap()).await;
    let agents = body["snapshot"]["agents"].as_array().expect("agents");
    let generation = agents
        .iter()
        .find(|agent| agent["role"] == "generation")
        .expect("generation panel");
    assert_eq!(generation["starts"], 1);
    assert_eq!(generation["records"], 2);
    let supervisor = &agents[0];
    assert_eq!(supervisor["starts"], 0);
    assert_eq!(supervisor["records"], 0);
}

/// A provider reply as the request log stores it, with `reasoning` as the
/// model's explicit reasoning (`None` for a reply without any).
fn provider_reply(reasoning: Option<&str>) -> serde_json::Value {
    let mut message = serde_json::json!({"content": "answer"});
    if let Some(reasoning) = reasoning {
        message["reasoning_content"] = reasoning.into();
    }
    serde_json::json!({
        "content": {"body": {"choices": [{"message": message}], "model": "deepseek-test"}}
    })
}

/// Record one provider reply for `task`.
async fn log_provider_reply(
    fixture: &common::Fixture,
    task: &Task,
    log_id: &str,
    started_at: &str,
    reply: serde_json::Value,
) {
    sqlx::query(
        "INSERT INTO request_logs
         (id,request_id,logical_id,direction,run_id,task_id,attempt,started_at,
          finished_at,status,outcome,request,response)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
    )
    .bind(log_id)
    .bind(format!("request_{log_id}"))
    .bind(format!("logical_{log_id}"))
    .bind("provider")
    .bind(fixture.run_id.as_str())
    .bind(task.id.as_str())
    .bind(1_i64)
    .bind(started_at)
    .bind(started_at)
    .bind(200_i64)
    .bind("success")
    .bind("{}")
    .bind(reply.to_string())
    .execute(fixture.store.pool())
    .await
    .unwrap();
}

#[tokio::test]
async fn task_reasoning_returns_the_owned_tasks_provider_trace() {
    let (app, fixture) = seeded_app(Mode::Campaign).await;
    let task = pending_generation_task(&fixture);
    fixture.store.enqueue_task(&task, None).await.unwrap();
    log_provider_reply(
        &fixture,
        &task,
        "log_reasoning_route",
        "2026-11-06T10:00:00Z",
        provider_reply(Some("Inspect the evidence before ranking it.")),
    )
    .await;

    let uri = format!("/api/runs/{}/tasks/{}/reasoning", fixture.run_id, task.id);
    let response = app.oneshot(get(&uri)).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let body = body_json(response).await;
    assert_eq!(body["task"]["id"], task.id.as_str());
    assert_eq!(body["task"]["role"], "generation");
    assert_eq!(body["reasoning"][0]["model"], "deepseek-test");
    assert_eq!(
        body["reasoning"][0]["content"],
        "Inspect the evidence before ranking it."
    );
}

#[tokio::test]
async fn task_reasoning_pages_newest_first_and_counts_only_replies_with_reasoning() {
    let (app, fixture) = seeded_app(Mode::Campaign).await;
    let task = pending_generation_task(&fixture);
    fixture.store.enqueue_task(&task, None).await.unwrap();
    for (log_id, started_at, reasoning) in [
        ("log_first", "2026-11-06T10:00:00Z", Some("first thought")),
        ("log_silent", "2026-11-06T10:01:00Z", None),
        ("log_latest", "2026-11-06T10:02:00Z", Some("latest thought")),
    ] {
        log_provider_reply(&fixture, &task, log_id, started_at, provider_reply(reasoning)).await;
    }

    let uri = format!("/api/runs/{}/tasks/{}/reasoning", fixture.run_id, task.id);
    let page = |query: &'static str| {
        let app = app.clone();
        let uri = format!("{uri}{query}");
        async move { app.oneshot(get(&uri)).await.unwrap() }
    };

    let newest = body_json(page("?offset=0&limit=1").await).await;
    assert_eq!(newest["total"], 2, "the reply without reasoning is no trace");
    assert_eq!(newest["reasoning"].as_array().unwrap().len(), 1);
    assert_eq!(newest["reasoning"][0]["content"], "latest thought");

    let older = body_json(page("?offset=1&limit=1").await).await;
    assert_eq!(older["reasoning"][0]["content"], "first thought");

    assert_eq!(page("?limit=0").await.status(), StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn last_finished_follows_time_order_where_rfc3339_trims_trailing_zeros() {
    let (app, fixture) = seeded_app(Mode::Campaign).await;
    // ".65" is the earlier instant, yet "…05.65Z" sorts after "…05.652Z" as
    // text, and it is also the later-created task.
    for (strategy, finished_at) in [
        ("finished_later", "2026-11-06T10:00:05.652Z"),
        ("finished_earlier", "2026-11-06T10:00:05.65Z"),
    ] {
        let mut task = pending_generation_task(&fixture);
        task.strategy = strategy.into();
        fixture.store.enqueue_task(&task, None).await.unwrap();
        assert!(fixture.store.claim_task(&task.id).await.unwrap());
        fixture
            .store
            .complete_task(
                &task.id,
                TaskState::Completed,
                vec![],
                CostActual::default(),
                None,
            )
            .await
            .unwrap();
        sqlx::query("UPDATE tasks SET body = json_set(body, '$.finished_at', ?) WHERE id = ?")
            .bind(finished_at)
            .bind(task.id.as_str())
            .execute(fixture.store.pool())
            .await
            .unwrap();
    }

    let uri = format!("/api/runs/{}", fixture.run_id);
    let body = body_json(app.oneshot(get(&uri)).await.unwrap()).await;
    let generation = body["snapshot"]["agents"]
        .as_array()
        .expect("agents")
        .iter()
        .find(|agent| agent["role"] == "generation")
        .expect("generation panel");
    assert_eq!(generation["last_finished"]["strategy"], "finished_later");
    assert_eq!(generation["counts"]["completed"], 2);
}

#[tokio::test]
async fn run_listing_pages_and_filters_by_state() {
    let (app, fixture) = seeded_app(Mode::Campaign).await;
    let list = |query: &'static str| {
        let app = app.clone();
        async move { app.oneshot(get(&format!("/api/runs{query}"))).await.unwrap() }
    };

    let running = body_json(list("?state=running&offset=0&limit=1").await).await;
    assert_eq!(running["total"], 1);
    assert_eq!(running["runs"][0]["id"], fixture.run_id.as_str());

    let completed = body_json(list("?state=completed").await).await;
    assert_eq!(completed["total"], 0);
    assert_eq!(completed["runs"], serde_json::json!([]));

    let unknown = list("?state=sideways").await;
    assert_eq!(unknown.status(), StatusCode::BAD_REQUEST);
    assert_eq!(body_json(unknown).await["kind"], "validation");
}

#[tokio::test]
async fn source_listings_return_only_the_requested_page() {
    let (app, fixture) = seeded_app(Mode::Task).await;
    for name in ["source-a", "source-b", "source-c"] {
        common::seed_source(&fixture, name, "text").await;
    }
    for uri in [
        format!("/api/runs/{}/sources", fixture.run_id),
        "/api/library".to_string(),
    ] {
        let uri = format!("{uri}?offset=2&limit=2");
        let page = body_json(app.clone().oneshot(get(&uri)).await.unwrap()).await;
        assert_eq!(page["total"], 3, "{uri}");
        assert_eq!(page["offset"], 2, "{uri}");
        assert_eq!(page["sources"].as_array().unwrap().len(), 1, "{uri}");
    }
}

#[tokio::test]
async fn run_snapshot_ranks_items_by_rating_and_counts_reviews() {
    let (app, fixture) = seeded_app(Mode::Campaign).await;

    let low = common::seed_item(&fixture, "Low-rated candidate").await;
    let high = common::seed_item(&fixture, "High-rated candidate").await;
    common::seed_review(&fixture, &high).await;

    // Enrol both and play one deduped match so ratings diverge.
    let plan_id = fixture.plan.id.clone();
    fixture
        .store
        .ensure_rating(&low.id, &plan_id)
        .await
        .unwrap();
    fixture
        .store
        .ensure_rating(&high.id, &plan_id)
        .await
        .unwrap();
    let m = uruk::records::Match {
        id: uruk::records::MatchId::new(),
        schema_version: uruk::records::SCHEMA_VERSION,
        run_id: fixture.run_id.clone(),
        item_a: high.id.clone(),
        item_b: low.id.clone(),
        rubric_id: plan_id,
        evidence_snapshot: uruk::records::ContentHash::of_str("evidence"),
        order_randomized: false,
        method: uruk::records::MatchMethod::Pairwise,
        judge_model: "mock".into(),
        outcome: uruk::records::MatchOutcome::WinA,
        rationale: "test match".into(),
        rating_a_before: 0.0,
        rating_b_before: 0.0,
        rating_a_after: 0.0,
        rating_b_after: 0.0,
        produced_by: None,
        created_at: time::OffsetDateTime::now_utc(),
    };
    fixture
        .store
        .commit_match(&m, "web-api-test-match", uruk::records::DEFAULT_K)
        .await
        .unwrap();

    let uri = format!("/api/runs/{}", fixture.run_id);
    let response = app.oneshot(get(&uri)).await.unwrap();
    let body = body_json(response).await;
    let items = body["snapshot"]["items"].as_array().expect("items");
    assert_eq!(items.len(), 2);
    assert_eq!(items[0]["id"], high.id.as_str(), "winner ranks first");
    assert_eq!(items[0]["review_count"], 1);
    assert!(items[0]["rating"].as_f64().unwrap() > items[1]["rating"].as_f64().unwrap());

    let stats = &body["snapshot"]["stats"];
    assert_eq!(stats["items"], 2);
    assert_eq!(stats["matches"], 1);
    assert_eq!(stats["leader"]["item_id"], high.id.as_str());
}

#[tokio::test]
async fn tournament_feed_reports_each_match_with_its_rating_movement() {
    let (app, fixture) = seeded_app(Mode::Campaign).await;
    let first = common::seed_item(&fixture, "Alpha candidate").await;
    let second = common::seed_item(&fixture, "Beta candidate").await;
    let plan_id = fixture.plan.id.clone();
    for item in [&first, &second] {
        fixture
            .store
            .ensure_rating(&item.id, &plan_id)
            .await
            .unwrap();
    }
    let m = uruk::records::Match {
        id: uruk::records::MatchId::new(),
        schema_version: uruk::records::SCHEMA_VERSION,
        run_id: fixture.run_id.clone(),
        item_a: first.id.clone(),
        item_b: second.id.clone(),
        rubric_id: plan_id,
        evidence_snapshot: uruk::records::ContentHash::of_str("evidence"),
        order_randomized: true,
        method: uruk::records::MatchMethod::Debate,
        judge_model: "judge-test".into(),
        outcome: uruk::records::MatchOutcome::WinA,
        rationale: "Alpha explains the observed effect; Beta does not.".into(),
        rating_a_before: 0.0,
        rating_b_before: 0.0,
        rating_a_after: 0.0,
        rating_b_after: 0.0,
        produced_by: None,
        created_at: time::OffsetDateTime::now_utc(),
    };
    fixture
        .store
        .commit_match(&m, "tournament-feed-test", uruk::records::DEFAULT_K)
        .await
        .unwrap();

    let uri = format!("/api/runs/{}/tournament", fixture.run_id);
    let response = app.oneshot(get(&uri)).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let body = body_json(response).await;
    assert_eq!(body["ok"], true);

    let matches = body["tournament"]["matches"]
        .as_array()
        .expect("matches array");
    assert_eq!(matches.len(), 1, "one recorded match, one feed entry");
    let entry = &matches[0];
    assert_eq!(entry["method"], "debate");
    assert_eq!(entry["outcome"], "win_a");
    assert_eq!(entry["judge_model"], "judge-test");
    assert_eq!(entry["order_randomized"], true);
    assert_eq!(entry["first"]["item_id"], first.id.as_str());
    assert_eq!(entry["first"]["title"], "Alpha candidate");
    assert_eq!(entry["second"]["title"], "Beta candidate");

    // The winner gains what the loser loses: the feed reports real Elo.
    let gain = entry["first"]["delta"].as_f64().unwrap();
    let loss = entry["second"]["delta"].as_f64().unwrap();
    assert!(gain > 0.0, "winner gains rating, got {gain}");
    assert!(loss < 0.0, "loser loses rating, got {loss}");
    assert!((gain + loss).abs() < 1e-9, "zero-sum: {gain} vs {loss}");
    assert_eq!(
        entry["first"]["rating_after"].as_f64().unwrap(),
        uruk::records::INITIAL_ELO + gain
    );
}

#[tokio::test]
async fn tournament_feed_is_empty_for_a_run_with_no_matches() {
    let (app, fixture) = seeded_app(Mode::Campaign).await;
    let uri = format!("/api/runs/{}/tournament", fixture.run_id);
    let response = app.oneshot(get(&uri)).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let body = body_json(response).await;
    // Nothing happened, so the feed says nothing: no placeholder entries.
    assert_eq!(body["tournament"]["matches"].as_array().unwrap().len(), 0);
}

#[tokio::test]
async fn stop_marks_the_run_cancelled_and_records_the_decision() {
    let (app, fixture) = seeded_app(Mode::Campaign).await;
    let uri = format!("/api/runs/{}/stop", fixture.run_id);
    let response = app
        .clone()
        .oneshot(post_json(&uri, serde_json::json!({})))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let body = body_json(response).await;
    assert_eq!(body["ok"], true);

    let run = fixture.store.get_run(&fixture.run_id).await.unwrap();
    assert_eq!(run.state, RunState::Cancelled);

    let decisions = fixture
        .store
        .list_decisions_of_kind(&fixture.run_id, uruk::records::DecisionKind::Stop)
        .await
        .unwrap();
    assert_eq!(decisions.len(), 1);
}

#[tokio::test]
async fn stop_of_an_unknown_run_is_not_found() {
    let (app, _dir) = empty_app().await;
    let response = app
        .oneshot(post_json("/api/runs/run_ghost/stop", serde_json::json!({})))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    let body = body_json(response).await;
    assert_eq!(body["kind"], "not_found");
}

#[tokio::test]
async fn start_run_rejects_an_empty_goal() {
    let (app, _dir) = empty_app().await;
    let response = app
        .oneshot(post_json(
            "/api/runs",
            serde_json::json!({"goal": "   ", "mode": "campaign"}),
        ))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
    let body = body_json(response).await;
    assert_eq!(body["ok"], false);
    assert_eq!(body["kind"], "validation");
}

#[tokio::test]
async fn start_run_rejects_unknown_mode_and_ranking() {
    let (app, _dir) = empty_app().await;
    for payload in [
        serde_json::json!({"goal": "a real question", "mode": "swarm"}),
        serde_json::json!({"goal": "a real question", "ranking": "elaborate"}),
    ] {
        let response = app
            .clone()
            .oneshot(post_json("/api/runs", payload))
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::BAD_REQUEST);
        let body = body_json(response).await;
        assert_eq!(body["kind"], "validation");
    }
}

#[tokio::test]
async fn start_run_rejects_oversized_bodies() {
    let (app, _dir) = empty_app().await;
    let huge = "x".repeat(200 * 1024);
    let response = app
        .oneshot(post_json("/api/runs", serde_json::json!({"goal": huge})))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::PAYLOAD_TOO_LARGE);
    let body = body_json(response).await;
    assert_eq!(body["ok"], false);
    assert_eq!(body["kind"], "validation");
}

#[tokio::test]
async fn start_run_creates_and_dispatches_a_run_to_completion() {
    // The mock provider's unscripted replies make a short honest run: the
    // scheduler still exercises planning, tasks, and the final export.
    let dir = tempfile::tempdir().expect("tempdir");
    let store = uruk::store::Store::open(dir.path().join(".uruk/state.sqlite"))
        .await
        .expect("open store");
    let provider = Arc::new(
        MockProvider::new()
            .rule("Requested deliverable:", common::synthesis_json())
            .default_reply(common::review_json("inconclusive", "mock run", false)),
    );
    let state = AppState::new(
        store.clone(),
        provider,
        WebConfig {
            sse_poll: std::time::Duration::from_millis(20),
            ..WebConfig::default()
        },
    );
    let app = router(state.clone());
    state.start_dispatcher();

    let response = app
        .clone()
        .oneshot(post_json(
            "/api/runs",
            serde_json::json!({
                "goal": "compare the two supplied approaches",
                "mode": "task",
                "ranking": "simple",
            }),
        ))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::CREATED);
    let body = body_json(response).await;
    assert_eq!(body["ok"], true);
    let run_id = uruk::records::RunId::from_raw(
        body["run_id"]
            .as_str()
            .expect("run_id in response")
            .to_string(),
    );

    // The scheduler runs in the background; poll the store until terminal.
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(30);
    loop {
        let run = store.get_run(&run_id).await.unwrap();
        if run.state.is_terminal() {
            assert_eq!(run.state, RunState::Completed);
            break;
        }
        assert!(
            std::time::Instant::now() < deadline,
            "run did not finish in time (state {})",
            run.state.as_str()
        );
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
    }

    // Completion exports the report, so the report route serves it.
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(10);
    loop {
        let response = app
            .clone()
            .oneshot(get(&format!("/api/runs/{run_id}/report")))
            .await
            .unwrap();
        if response.status() == StatusCode::OK {
            let body = body_json(response).await;
            assert_eq!(body["ok"], true);
            let markdown = body["markdown"].as_str().expect("markdown");
            assert!(markdown.contains("#"), "report is markdown");
            break;
        }
        assert!(
            std::time::Instant::now() < deadline,
            "report was not exported after completion"
        );
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
    }
}

#[tokio::test]
async fn report_of_an_unexported_run_is_not_found() {
    let (app, fixture) = seeded_app(Mode::Task).await;
    let uri = format!("/api/runs/{}/report", fixture.run_id);
    let response = app.oneshot(get(&uri)).await.unwrap();
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    let body = body_json(response).await;
    assert_eq!(body["kind"], "not_found");
}

#[tokio::test]
async fn sources_and_library_list_seeded_sources() {
    let (app, fixture) = seeded_app(Mode::Task).await;
    let source = common::seed_source(&fixture, "paper-a", "measured effect text").await;

    let uri = format!("/api/runs/{}/sources", fixture.run_id);
    let response = app.clone().oneshot(get(&uri)).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let body = body_json(response).await;
    let sources = body["sources"].as_array().expect("sources");
    assert_eq!(sources.len(), 1);
    assert_eq!(sources[0]["id"], source.id.as_str());
    assert_eq!(sources[0]["access"], "full_text");

    let response = app.oneshot(get("/api/library")).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let body = body_json(response).await;
    let entries = body["sources"].as_array().expect("library sources");
    assert_eq!(entries.len(), 1);
    assert_eq!(entries[0]["run_id"], fixture.run_id.as_str());
}

#[tokio::test]
async fn passages_route_returns_hits_for_indexed_text() {
    let (app, fixture) = seeded_app(Mode::Task).await;
    let source = common::seed_source(&fixture, "paper-b", "thermal drift dominates").await;
    fixture
        .store
        .index_source_passages(&source, "thermal drift dominates the measurement budget")
        .await
        .unwrap();

    let uri = format!(
        "/api/runs/{}/passages?q=thermal+drift&limit=5",
        fixture.run_id
    );
    let response = app.clone().oneshot(get(&uri)).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let body = body_json(response).await;
    let passages = body["passages"].as_array().expect("passages");
    assert_eq!(passages.len(), 1);
    assert_eq!(passages[0]["source_id"], source.id.as_str());

    // A blank query is a validation error, not an empty success.
    let uri = format!("/api/runs/{}/passages?q=&limit=5", fixture.run_id);
    let response = app.oneshot(get(&uri)).await.unwrap();
    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn sse_emits_an_initial_snapshot_event_immediately() {
    let (app, fixture) = seeded_app(Mode::Campaign).await;
    let uri = format!("/api/runs/{}/events", fixture.run_id);
    let response = app.oneshot(get(&uri)).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.headers()[header::CONTENT_TYPE],
        "text/event-stream"
    );
    // Compressing proxies would buffer the stream instead of relaying it.
    assert_eq!(
        response.headers()[header::CACHE_CONTROL],
        "no-cache, no-transform"
    );

    let mut body = response.into_body().into_data_stream();
    let first = tokio::time::timeout(std::time::Duration::from_secs(5), async {
        use futures_util::StreamExt;
        let mut buffer = Vec::new();
        while let Some(chunk) = body.next().await {
            buffer.extend_from_slice(&chunk.expect("sse chunk"));
            if buffer.windows(2).any(|w| w == b"\n\n") {
                break;
            }
        }
        String::from_utf8(buffer).expect("utf8 sse frame")
    })
    .await
    .expect("first SSE frame arrives promptly");

    assert!(first.contains("event: snapshot"), "frame: {first}");
    let data_line = first
        .lines()
        .find(|l| l.starts_with("data: "))
        .expect("data line");
    let snapshot: serde_json::Value =
        serde_json::from_str(data_line.trim_start_matches("data: ")).expect("snapshot JSON");
    assert_eq!(snapshot["run"]["id"], fixture.run_id.as_str());
}

#[tokio::test]
async fn sse_settles_with_an_end_event_once_the_run_is_terminal() {
    let (app, fixture) = seeded_app(Mode::Campaign).await;
    fixture
        .store
        .set_run_state(
            &fixture.run_id,
            RunState::Cancelled,
            Some(uruk::records::StopCondition::Cancelled),
        )
        .await
        .unwrap();

    let uri = format!("/api/runs/{}/events", fixture.run_id);
    let response = app.oneshot(get(&uri)).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);

    // A terminal run's stream yields the snapshot, then `end`, then closes.
    let whole = tokio::time::timeout(std::time::Duration::from_secs(5), async {
        response
            .into_body()
            .collect()
            .await
            .expect("stream closes")
            .to_bytes()
    })
    .await
    .expect("terminal SSE stream closes on its own");
    let text = String::from_utf8(whole.to_vec()).expect("utf8");
    assert!(text.contains("event: snapshot"), "stream: {text}");
    assert!(text.contains("event: end"), "stream: {text}");
}

#[tokio::test]
async fn sse_for_an_unknown_run_is_not_found() {
    let (app, _dir) = empty_app().await;
    let response = app
        .oneshot(get("/api/runs/run_ghost/events"))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn responses_carry_a_request_id() {
    let (app, _dir) = empty_app().await;
    let response = app.oneshot(get("/api/health")).await.unwrap();
    assert!(
        response.headers().contains_key("x-request-id"),
        "request id header is set"
    );
}

#[tokio::test]
async fn stop_of_a_finished_run_is_a_validation_error() {
    let (app, fixture) = seeded_app(Mode::Campaign).await;
    fixture
        .store
        .set_run_state(
            &fixture.run_id,
            RunState::Completed,
            Some(uruk::records::StopCondition::DeliverableSatisfied),
        )
        .await
        .unwrap();

    let uri = format!("/api/runs/{}/stop", fixture.run_id);
    let response = app
        .oneshot(post_json(&uri, serde_json::json!({})))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
    let body = body_json(response).await;
    assert_eq!(body["kind"], "validation");

    let run = fixture.store.get_run(&fixture.run_id).await.unwrap();
    assert_eq!(run.state, RunState::Completed, "finished state is kept");
}

#[tokio::test]
async fn a_wrong_method_still_gets_the_stable_json_error_body() {
    let (app, _dir) = empty_app().await;
    let response = app
        .oneshot(post_json("/api/health", serde_json::json!({})))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::METHOD_NOT_ALLOWED);
    let body = body_json(response).await;
    assert_eq!(body["ok"], false);
    assert_eq!(body["kind"], "validation");
}

#[tokio::test]
async fn a_request_timeout_still_gets_the_stable_json_error_body() {
    let dir = tempfile::tempdir().expect("tempdir");
    let store = uruk::store::Store::open(dir.path().join(".uruk/state.sqlite"))
        .await
        .expect("open store");
    let state = AppState::new(
        store,
        Arc::new(MockProvider::new()),
        WebConfig {
            request_timeout: std::time::Duration::ZERO,
            ..WebConfig::default()
        },
    );
    let response = router(state).oneshot(get("/api/runs")).await.unwrap();
    assert_eq!(response.status(), StatusCode::REQUEST_TIMEOUT);
    let body = body_json(response).await;
    assert_eq!(body["ok"], false);
    assert_eq!(body["kind"], "timeout");
}

#[tokio::test]
async fn starts_use_their_own_bounded_timeout() {
    let dir = tempfile::tempdir().expect("tempdir");
    let store = uruk::store::Store::open(dir.path().join(".uruk/state.sqlite"))
        .await
        .expect("open store");
    let state = AppState::new(
        store,
        Arc::new(MockProvider::new()),
        WebConfig {
            request_timeout: std::time::Duration::ZERO,
            start_timeout: std::time::Duration::from_secs(30),
            ..WebConfig::default()
        },
    );
    let response = router(state)
        .oneshot(post_json(
            "/api/runs",
            serde_json::json!({"goal": "preview me", "dry_run": true}),
        ))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);

    let dir = tempfile::tempdir().expect("tempdir");
    let store = uruk::store::Store::open(dir.path().join(".uruk/state.sqlite"))
        .await
        .expect("open store");
    let state = AppState::new(
        store,
        Arc::new(MockProvider::new()),
        WebConfig {
            start_timeout: std::time::Duration::ZERO,
            ..WebConfig::default()
        },
    );
    let response = router(state)
        .oneshot(post_json(
            "/api/runs",
            serde_json::json!({"goal": "start me"}),
        ))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::REQUEST_TIMEOUT);
    let body = body_json(response).await;
    assert_eq!(body["kind"], "timeout");
}

#[tokio::test]
async fn a_maximum_sized_valid_start_body_is_accepted() {
    let (app, _dir) = empty_app().await;
    let list: Vec<String> = (0..32)
        .map(|i| format!("{i:02}{}", "x".repeat(498)))
        .collect();
    let urls: Vec<String> = (0..16)
        .map(|i| format!("https://example.org/{i:02}/{}", "x".repeat(1975)))
        .collect();
    let body = serde_json::json!({
        "goal": "g".repeat(8_000),
        "deliverables": list,
        "preferences": list,
        "attributes": list,
        "constraints": list,
        "input_urls": urls,
        "allow_network": true,
        "dry_run": true
    });
    assert!(
        body.to_string().len() > 64 * 1024,
        "exercises the raised cap"
    );
    let response = app.oneshot(post_json("/api/runs", body)).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
}

#[tokio::test]
async fn an_unparsable_passages_query_is_a_json_validation_error() {
    let (app, fixture) = seeded_app(Mode::Task).await;
    let uri = format!("/api/runs/{}/passages?q=x&limit=abc", fixture.run_id);
    let response = app.oneshot(get(&uri)).await.unwrap();
    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
    let body = body_json(response).await;
    assert_eq!(body["ok"], false);
    assert_eq!(body["kind"], "validation");
}

#[tokio::test]
async fn web_started_runs_share_the_cli_project_identity() {
    let dir = tempfile::tempdir().expect("tempdir");
    let store = uruk::store::Store::open(dir.path().join(".uruk/state.sqlite"))
        .await
        .expect("open store");
    let state = AppState::new(
        store.clone(),
        Arc::new(MockProvider::new()),
        WebConfig::default(),
    );
    let response = router(state)
        .oneshot(post_json(
            "/api/runs",
            serde_json::json!({"goal": "what explains the drift"}),
        ))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::CREATED);
    let body = body_json(response).await;
    let run_id =
        uruk::records::RunId::from_raw(body["run_id"].as_str().expect("run_id").to_string());

    let run = store.get_run(&run_id).await.unwrap();
    assert_eq!(
        run.project_id,
        store.project_identity().0,
        "web runs land in the same project row the CLI uses"
    );
}

#[tokio::test]
async fn interrupted_runs_resume_when_the_server_starts() {
    // A run left `running` without a queue place: the serve-side sweep
    // must put it on the queue and the dispatcher must drive it, because
    // `uruk serve` is the project's only scheduler owner.
    let provider = MockProvider::new()
        .rule("Requested deliverable:", common::synthesis_json())
        .default_reply(common::review_json("inconclusive", "mock resume", false));
    let fixture = common::fixture(Mode::Task, provider).await;
    let state = AppState::new(
        fixture.store.clone(),
        fixture.provider.clone(),
        WebConfig::default(),
    );

    let resumed = uruk::web::resume_orphaned_runs(&state).await.unwrap();
    assert_eq!(resumed, vec![fixture.run_id.clone()]);
    state.start_dispatcher();

    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(30);
    loop {
        let run = fixture.store.get_run(&fixture.run_id).await.unwrap();
        if run.state.is_terminal() {
            assert_eq!(run.state, RunState::Completed);
            break;
        }
        assert!(
            std::time::Instant::now() < deadline,
            "orphaned run was not driven to completion (state {})",
            run.state.as_str()
        );
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
    }

    // Terminal and parked runs are left alone on the next sweep.
    let resumed_again = uruk::web::resume_orphaned_runs(&state).await.unwrap();
    assert!(
        resumed_again.is_empty(),
        "finished runs are not re-enqueued"
    );
    state.stop_dispatcher();
}

// --- report downloads: REPORT.pdf and REPORT.md as files ---

async fn body_bytes(response: axum::response::Response) -> Vec<u8> {
    response
        .into_body()
        .collect()
        .await
        .expect("collect body")
        .to_bytes()
        .to_vec()
}

fn header<'r>(response: &'r axum::response::Response, name: &str) -> &'r str {
    response
        .headers()
        .get(name)
        .unwrap_or_else(|| panic!("{name} header present"))
        .to_str()
        .expect("header is ASCII")
}

#[tokio::test]
async fn report_pdf_download_carries_pdf_headers_and_magic() {
    let (app, fixture) = seeded_app(Mode::Task).await;
    uruk::report::export_run(&fixture.store, &fixture.run_id)
        .await
        .unwrap();

    let response = app
        .oneshot(get(&format!("/api/runs/{}/report.pdf", fixture.run_id)))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(header(&response, "content-type"), "application/pdf");
    assert_eq!(
        header(&response, "content-disposition"),
        format!(
            "attachment; filename=\"urukai-report-{}.pdf\"",
            fixture.run_id
        )
    );
    let bytes = body_bytes(response).await;
    assert!(bytes.starts_with(b"%PDF-"), "PDF magic number");
    assert!(
        bytes.len() > 1_000,
        "nontrivial size ({} bytes)",
        bytes.len()
    );
}

#[tokio::test]
async fn report_pdf_of_an_unexported_run_is_not_found() {
    let (app, fixture) = seeded_app(Mode::Task).await;
    let response = app
        .oneshot(get(&format!("/api/runs/{}/report.pdf", fixture.run_id)))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    let body = body_json(response).await;
    assert_eq!(body["kind"], "not_found");
}

#[tokio::test]
async fn report_pdf_is_derived_on_demand_for_markdown_only_exports() {
    // Runs exported before the PDF twin existed have only REPORT.md on
    // disk; the route derives the same deterministic bytes on demand.
    let (app, fixture) = seeded_app(Mode::Task).await;
    uruk::report::export_run(&fixture.store, &fixture.run_id)
        .await
        .unwrap();
    let dir = fixture.store.run_dir(&fixture.run_id);
    let exported = tokio::fs::read(dir.join("REPORT.pdf")).await.unwrap();
    tokio::fs::remove_file(dir.join("REPORT.pdf"))
        .await
        .unwrap();

    let response = app
        .oneshot(get(&format!("/api/runs/{}/report.pdf", fixture.run_id)))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        body_bytes(response).await,
        exported,
        "on-demand rendering reproduces the exported bytes exactly"
    );
}

#[tokio::test]
async fn report_pdf_never_serves_a_stale_or_tampered_twin() {
    let (app, fixture) = seeded_app(Mode::Task).await;
    uruk::report::export_run(&fixture.store, &fixture.run_id)
        .await
        .unwrap();
    let dir = fixture.store.run_dir(&fixture.run_id);
    let canonical_markdown = tokio::fs::read_to_string(dir.join("REPORT.md"))
        .await
        .unwrap();
    tokio::fs::write(dir.join("REPORT.pdf"), b"not the canonical PDF")
        .await
        .unwrap();

    let response = app
        .oneshot(get(&format!("/api/runs/{}/report.pdf", fixture.run_id)))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(header(&response, "x-content-type-options"), "nosniff");
    assert_eq!(header(&response, "cache-control"), "private, no-store");
    assert_eq!(
        body_bytes(response).await,
        uruk::report::render_report_pdf(&canonical_markdown),
        "REPORT.md is the sole source of truth"
    );
}

#[tokio::test]
async fn report_markdown_download_serves_the_exact_canonical_bytes() {
    let (app, fixture) = seeded_app(Mode::Task).await;
    uruk::report::export_run(&fixture.store, &fixture.run_id)
        .await
        .unwrap();
    let canonical = tokio::fs::read(fixture.store.run_dir(&fixture.run_id).join("REPORT.md"))
        .await
        .unwrap();

    let response = app
        .oneshot(get(&format!("/api/runs/{}/report.md", fixture.run_id)))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        header(&response, "content-type"),
        "text/markdown; charset=utf-8"
    );
    assert_eq!(
        header(&response, "content-disposition"),
        format!(
            "attachment; filename=\"urukai-report-{}.md\"",
            fixture.run_id
        )
    );
    assert_eq!(
        body_bytes(response).await,
        canonical,
        "the download is the canonical file, byte for byte"
    );
}

#[tokio::test]
async fn report_markdown_download_of_an_unexported_run_is_not_found() {
    let (app, fixture) = seeded_app(Mode::Task).await;
    let response = app
        .oneshot(get(&format!("/api/runs/{}/report.md", fixture.run_id)))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    let body = body_json(response).await;
    assert_eq!(body["kind"], "not_found");
}

#[tokio::test]
async fn agent_report_download_serves_the_exact_export_with_private_headers() {
    let (app, fixture) = seeded_app(Mode::Task).await;
    uruk::report::export_run(&fixture.store, &fixture.run_id)
        .await
        .unwrap();
    let canonical = tokio::fs::read(
        fixture
            .store
            .run_dir(&fixture.run_id)
            .join("AGENT_REPORT.json"),
    )
    .await
    .unwrap();
    let response = app
        .oneshot(get(&format!("/api/runs/{}/report.json", fixture.run_id)))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(header(&response, "content-type"), "application/json");
    assert_eq!(header(&response, "cache-control"), "private, no-store");
    assert_eq!(header(&response, "x-content-type-options"), "nosniff");
    assert!(header(&response, "content-disposition").contains("attachment;"));
    assert_eq!(body_bytes(response).await, canonical);
}

#[tokio::test]
async fn agent_report_of_an_unexported_run_is_not_found() {
    let (app, fixture) = seeded_app(Mode::Task).await;
    let response = app
        .oneshot(get(&format!("/api/runs/{}/report.json", fixture.run_id)))
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    assert_eq!(body_json(response).await["kind"], "not_found");
}

#[tokio::test]
async fn report_download_ids_cannot_traverse_outside_the_runs_directory() {
    // A traversal-shaped id must be answered exactly like a missing run,
    // before any filesystem path is formed from it.
    let (app, _dir) = empty_app().await;
    for uri in [
        "/api/runs/..%2F..%2F..%2Fetc%2Fpasswd/report.pdf",
        "/api/runs/..%2F..%2F..%2Fetc%2Fpasswd/report.md",
        "/api/runs/..%2F..%2F..%2Fetc%2Fpasswd/report.json",
    ] {
        let response = app.clone().oneshot(get(uri)).await.unwrap();
        assert_eq!(
            response.status(),
            StatusCode::NOT_FOUND,
            "{uri} must be indistinguishable from a missing run"
        );
        let body = body_json(response).await;
        assert_eq!(body["kind"], "not_found");
    }
}

#[tokio::test]
async fn candidate_history_answers_from_that_candidate_side_of_each_match() {
    let (app, fixture) = seeded_app(Mode::Campaign).await;
    let alpha = common::seed_item(&fixture, "Alpha candidate").await;
    let beta = common::seed_item(&fixture, "Beta candidate").await;
    let gamma = common::seed_item(&fixture, "Gamma candidate").await;
    let plan_id = fixture.plan.id.clone();
    for item in [&alpha, &beta, &gamma] {
        fixture
            .store
            .ensure_rating(&item.id, &plan_id)
            .await
            .unwrap();
    }

    let base = uruk::records::Match {
        id: uruk::records::MatchId::new(),
        schema_version: uruk::records::SCHEMA_VERSION,
        run_id: fixture.run_id.clone(),
        item_a: alpha.id.clone(),
        item_b: beta.id.clone(),
        rubric_id: plan_id,
        evidence_snapshot: uruk::records::ContentHash::of_str("evidence"),
        order_randomized: true,
        method: uruk::records::MatchMethod::Debate,
        judge_model: "judge-test".into(),
        outcome: uruk::records::MatchOutcome::WinA,
        rationale: "Alpha explains the observed effect; Beta does not.".into(),
        rating_a_before: 0.0,
        rating_b_before: 0.0,
        rating_a_after: 0.0,
        rating_b_after: 0.0,
        produced_by: None,
        created_at: time::OffsetDateTime::now_utc(),
    };
    fixture
        .store
        .commit_match(&base, "history-test-1", uruk::records::DEFAULT_K)
        .await
        .unwrap();

    // Second match: alpha is now `item_b`, so the perspective flips.
    let mut second = base.clone();
    second.id = uruk::records::MatchId::new();
    second.item_a = gamma.id.clone();
    second.item_b = alpha.id.clone();
    second.outcome = uruk::records::MatchOutcome::WinA;
    second.rationale = "Gamma survives the counterexample; Alpha does not.".into();
    second.created_at = base.created_at + time::Duration::seconds(5);
    fixture
        .store
        .commit_match(&second, "history-test-2", uruk::records::DEFAULT_K)
        .await
        .unwrap();

    let uri = format!(
        "/api/runs/{}/items/{}/matches",
        fixture.run_id,
        alpha.id.as_str()
    );
    let response = app.oneshot(get(&uri)).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let body = body_json(response).await;
    assert_eq!(body["ok"], true);

    let history = &body["history"];
    assert_eq!(history["item_id"], alpha.id.as_str());
    assert_eq!(history["title"], "Alpha candidate");
    let matches = history["matches"].as_array().expect("matches array");
    assert_eq!(matches.len(), 2, "only alpha's own matches");

    // Newest first.
    let latest = &matches[0];
    assert_eq!(latest["opponent_id"], gamma.id.as_str());
    assert_eq!(latest["opponent_title"], "Gamma candidate");
    // Gamma was `item_a` and won, so from alpha's side this is a loss.
    assert_eq!(latest["result"], "lost");
    assert!(
        latest["delta"].as_f64().unwrap() < 0.0,
        "a loss costs rating"
    );
    assert_eq!(latest["judge_model"], "judge-test");
    assert_eq!(
        latest["rationale"],
        "Gamma survives the counterexample; Alpha does not."
    );

    let earlier = &matches[1];
    assert_eq!(earlier["opponent_title"], "Beta candidate");
    assert_eq!(earlier["result"], "won");
    assert!(earlier["delta"].as_f64().unwrap() > 0.0);

    // Ratings line up across the entry: after - before == delta.
    let before = earlier["rating_before"].as_f64().unwrap();
    let after = earlier["rating_after"].as_f64().unwrap();
    let delta = earlier["delta"].as_f64().unwrap();
    assert!((after - before - delta).abs() < 1e-9);
}

#[tokio::test]
async fn candidate_history_for_a_candidate_with_no_matches_says_nothing() {
    let (app, fixture) = seeded_app(Mode::Campaign).await;
    let lone = common::seed_item(&fixture, "Unfought candidate").await;
    let uri = format!(
        "/api/runs/{}/items/{}/matches",
        fixture.run_id,
        lone.id.as_str()
    );
    let response = app.oneshot(get(&uri)).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let body = body_json(response).await;
    assert_eq!(body["history"]["title"], "Unfought candidate");
    assert_eq!(
        body["history"]["matches"].as_array().unwrap().len(),
        0,
        "no placeholder entries for a candidate that never fought"
    );
}

#[tokio::test]
async fn candidate_history_does_not_answer_for_another_runs_candidate() {
    let (app, fixture) = seeded_app(Mode::Campaign).await;
    let (_, other) = seeded_app(Mode::Campaign).await;
    let theirs = common::seed_item(&other, "Their candidate").await;

    let uri = format!(
        "/api/runs/{}/items/{}/matches",
        fixture.run_id,
        theirs.id.as_str()
    );
    let response = app.oneshot(get(&uri)).await.unwrap();
    // Unknown and cross-run ids answer the same way: no disclosure.
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn decisions_ledger_lists_who_decided_what_and_why_in_order() {
    let (app, fixture) = seeded_app(Mode::Campaign).await;
    let task = Task {
        id: TaskId::new(),
        schema_version: SCHEMA_VERSION,
        run_id: fixture.run_id.clone(),
        role: Role::Supervisor,
        strategy: "scheduling".into(),
        goal_id: fixture.goal.id.clone(),
        plan_id: fixture.plan.id.clone(),
        input_refs: vec![],
        input_hash: ContentHash::of_str("decisions-test"),
        prompt_id: None,
        prompt_hash: None,
        model: None,
        provider: None,
        payload: None,
        feedback_id: None,
        depends_on: vec![],
        priority: 1.0,
        priority_rationale: "test".into(),
        permissions: fixture.goal.permissions.clone(),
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
    };
    fixture.store.enqueue_task(&task, None).await.unwrap();

    let base = uruk::records::Decision {
        id: uruk::records::DecisionId::new(),
        schema_version: SCHEMA_VERSION,
        run_id: fixture.run_id.clone(),
        kind: uruk::records::DecisionKind::Scheduling,
        actor: uruk::records::Actor::Supervisor,
        reason: "Generation has the thinnest coverage of the mechanism.".into(),
        referenced: vec!["task_generation_01".into()],
        payload: serde_json::json!({ "role": "generation" }),
        created_at: OffsetDateTime::now_utc(),
    };
    let mut batch = uruk::store::RecordBatch::default();
    batch.decisions.push(base.clone());
    // A second decision by a named agent, so the actor label is exercised.
    let mut second = base.clone();
    second.id = uruk::records::DecisionId::new();
    second.kind = uruk::records::DecisionKind::MetaFeedback;
    second.actor = uruk::records::Actor::Agent("reflection".into());
    second.reason = "The rubric weights mechanism over plausibility.".into();
    second.referenced = vec![];
    second.created_at = base.created_at + time::Duration::seconds(3);
    batch.decisions.push(second.clone());
    fixture
        .store
        .commit_task(
            &task.id,
            TaskState::Completed,
            &batch,
            CostActual::default(),
            None,
            None,
        )
        .await
        .unwrap();

    let uri = format!("/api/runs/{}/decisions", fixture.run_id);
    let response = app.oneshot(get(&uri)).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let body = body_json(response).await;
    assert_eq!(body["ok"], true);

    let ledger = body["ledger"]["decisions"].as_array().expect("decisions");
    assert_eq!(ledger.len(), 2, "two decisions on the record");
    assert_eq!(ledger[0]["kind"], "scheduling");
    assert_eq!(ledger[0]["actor"], "supervisor");
    assert_eq!(
        ledger[0]["reason"],
        "Generation has the thinnest coverage of the mechanism."
    );
    assert_eq!(ledger[0]["referenced"][0], "task_generation_01");
    // The structured payload is not in the ledger: it is shaped per kind.
    assert!(ledger[0].get("payload").is_none());

    // Oldest first, and a named agent keeps its own name.
    assert_eq!(ledger[1]["kind"], "meta_feedback");
    assert_eq!(ledger[1]["actor"], "reflection");
}

#[tokio::test]
async fn decisions_ledger_is_empty_for_a_run_that_decided_nothing() {
    let (app, fixture) = seeded_app(Mode::Campaign).await;
    let uri = format!("/api/runs/{}/decisions", fixture.run_id);
    let response = app.oneshot(get(&uri)).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let body = body_json(response).await;
    assert_eq!(body["ledger"]["decisions"].as_array().unwrap().len(), 0);
}

#[tokio::test]
async fn decisions_ledger_does_not_answer_for_another_runs_id() {
    let (app, _fixture) = seeded_app(Mode::Campaign).await;
    let (_, other) = seeded_app(Mode::Campaign).await;
    let uri = format!("/api/runs/{}/decisions", other.run_id);
    let response = app.oneshot(get(&uri)).await.unwrap();
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
}
