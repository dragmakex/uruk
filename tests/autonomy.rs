mod common;
use common::*;
use uruk::provider::MockProvider;
use uruk::records::*;
use uruk::runtime::{Scheduler, SchedulerConfig};

#[tokio::test]
async fn failed_screen_does_not_promote_a_candidate_to_report_findings() {
    let f = fixture_with(
        MockProvider::new()
            .rule(
                anchor::GENERATION_LITERATURE,
                hypothesis_json("Unscreened idea", "A tentative claim"),
            )
            .rule(anchor::META_DELIVERABLE, synthesis_json())
            .default_reply("malformed review"),
        |g| {
            g.budget.max_model_calls = 3;
            g.budget.reserve_calls_for_output = 1;
        },
    )
    .await;
    Scheduler::new(
        f.store.clone(),
        f.provider.clone(),
        SchedulerConfig::default(),
    )
    .run(&f.run_id)
    .await
    .unwrap();
    assert!(
        f.store
            .list_items(&f.run_id)
            .await
            .unwrap()
            .iter()
            .any(|i| i.title == "Unscreened idea")
    );
    let export = uruk::report::export_run(&f.store, &f.run_id).await.unwrap();
    let text = tokio::fs::read_to_string(export.dir.join("REPORT.md"))
        .await
        .unwrap();
    assert!(!text.contains("#### 1. Unscreened idea"));
}

#[tokio::test]
async fn pin_exploration_before_dispatch_even_with_no_history() {
    let f = fixture_with(campaign_provider("unused"), |g| g.budget.max_iterations = 1).await;
    Scheduler::new(
        f.store.clone(),
        f.provider.clone(),
        SchedulerConfig::default(),
    )
    .run(&f.run_id)
    .await
    .unwrap();
    let pinned = f
        .store
        .record_or_replay_choice(&f.run_id, 0, "exploration", "not pinned")
        .await
        .unwrap();
    let pin: serde_json::Value = serde_json::from_str(&pinned).unwrap();
    assert_eq!(pin["schema"], "dream-rsi/1");
    assert_eq!(pin["decision"], "insufficient_history");
    assert_eq!(pin["worlds"], serde_json::json!([]));
}

#[tokio::test]
async fn narrow_exploration_to_leave_room_for_every_screen_and_the_report() {
    let f = fixture_with(campaign_provider("unused"), |goal| {
        goal.budget.max_model_calls = 5;
        goal.budget.max_debate_turns = 3;
        goal.budget.reserve_calls_for_output = 1;
    })
    .await;
    let summary = Scheduler::new(
        f.store.clone(),
        f.provider.clone(),
        SchedulerConfig::default(),
    )
    .run(&f.run_id)
    .await
    .unwrap();
    let items = f.store.list_items(&f.run_id).await.unwrap();
    let candidates: Vec<_> = items.iter().filter(|i| i.kind.is_rankable()).collect();
    assert!(!candidates.is_empty());
    let reviews = f.store.list_reviews(&f.run_id).await.unwrap();
    for item in candidates {
        assert!(
            reviews
                .iter()
                .any(|r| r.item_id == item.id && r.passes_initial()),
            "unscreened candidate: {summary:?}"
        );
    }
    let tasks = f.store.list_tasks(&f.run_id).await.unwrap();
    assert!(
        !tasks.iter().any(|t| t.strategy == "debate"),
        "three turns leave no room to screen both candidates"
    );
    assert!(
        tasks
            .iter()
            .any(|t| t.strategy == "deliverable" && t.state == TaskState::Completed)
    );
    let usage = f.store.budget_usage(&f.run_id).await.unwrap();
    assert!(usage.model_calls <= 5);
    assert_eq!(usage.reserved_calls, 0);
    assert_eq!(
        f.store.current_goal(&f.run_id).await.unwrap().question,
        f.goal.question
    );
}
