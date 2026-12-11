mod common;

use common::*;
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;
use uruk::agents::{
    evolution::{self, EvolutionStrategy},
    generation,
};
use uruk::provider::MockProvider;
use uruk::records::*;

fn proposal() -> Value {
    json!({
        "title": "Conditional thermal explanation",
        "claim": "If housing expansion changes detector spacing, temperature changes the measured offset",
        "mechanism": "If the housing expands with temperature and spacing determines offset, warming changes spacing and therefore offset. If spacing is insensitive, this chain fails.",
        "assumptions": [
            "Housing expands over the observed temperature range; measure its dimensions during warming",
            "Offset depends on spacing; move the detector at constant temperature"
        ],
        "scope": "Within the housing's elastic range",
        "predictions": ["At fixed temperature, increasing spacing shifts the offset"],
        "falsifiers": ["Offset stays constant when spacing is deliberately varied"],
        "validation_plan": "Vary spacing at constant temperature and compare offset to an unmoved reference; then warm both housings",
        "grounding": [],
        "limitations": "The two causal links have not been measured",
        "provisional": true
    })
}

fn evolved_proposal() -> Value {
    let mut value = proposal();
    value["changes"] = json!(
        "Replace passive temperature correction with direct spacing control; retain both parent mechanisms as alternatives"
    );
    value["assumptions_retained"] = json!(["spacing determines the offset"]);
    value["assumptions_rejected"] = json!(["temperature correction alone is sufficient"]);
    value["borrowed_vs_new_evidence"] = json!(
        "Parent accounts motivate spacing control; neither establishes that this child works"
    );
    value["discriminating_test"] = json!(
        "Warm the housing with spacing clamped: the child predicts constant offset, the passive parent predicts drift"
    );
    value["remaining_limitations"] = json!("Actuator stability remains unverified");
    value
}

fn feedback(f: &Fixture) -> Feedback {
    Feedback {
        id: FeedbackId::new(),
        schema_version: SCHEMA_VERSION,
        run_id: f.run_id.clone(),
        revision: 3,
        critiques: vec![Critique {
            issue: "separate spacing effects from electronics drift".into(),
            supporting_records: vec![],
            exceptions: vec!["not applicable when no detector is used".into()],
            recommended_check: Some("hold electronics temperature fixed".into()),
            occurrences: 2,
        }],
        gaps: vec!["missing spacing calibration".into()],
        target_roles: vec!["evolution".into(), "generation".into()],
        produced_by: None,
        created_at: time::OffsetDateTime::now_utc(),
    }
}

#[tokio::test]
async fn literature_rejects_a_real_but_unshown_source() {
    let f = fixture(MockProvider::new()).await;
    let shown = seed_source(
        &f,
        "Relevant measurements",
        "Measurements disagree because temperature changes detector spacing.",
    )
    .await;
    let hidden = seed_source(&f, "Unrelated botany", "Leaves contain chlorophyll.").await;
    f.store
        .index_source_passages(
            &shown,
            "Measurements disagree because temperature changes detector spacing.",
        )
        .await
        .unwrap();
    f.store
        .index_source_passages(&hidden, "Leaves contain chlorophyll.")
        .await
        .unwrap();
    let mut reply = proposal();
    reply["grounding"] =
        json!([{"source_id": hidden.id, "locator": "p. 1", "supports": "spacing changes"}]);
    f.provider
        .as_ref()
        .clone()
        .merge_rules(MockProvider::new().default_reply(reply.to_string()));
    let ctx = context(&f, CancellationToken::new());
    let error = generation::from_literature(&ctx, None, None)
        .await
        .unwrap_err();
    assert!(error.to_string().contains("was not supplied"));
    let prompt = &f.provider.seen_prompts()[0];
    assert!(prompt.contains(shown.id.as_str()));
    assert!(!prompt.contains(hidden.id.as_str()));
}

#[tokio::test]
async fn literature_accepts_only_the_supplied_passage_identity() {
    let f = fixture(MockProvider::new()).await;
    let source = seed_source(
        &f,
        "Measurements",
        "Measurements disagree because detector spacing changes.",
    )
    .await;
    f.store
        .index_source_passages(
            &source,
            "Measurements disagree because detector spacing changes.",
        )
        .await
        .unwrap();
    let mut reply = proposal();
    reply["grounding"] = json!([{"source_id": source.id, "locator": "chars 0..66", "supports": "spacing affects measurements"}]);
    f.provider
        .as_ref()
        .clone()
        .merge_rules(MockProvider::new().default_reply(reply.to_string()));
    let result = generation::from_literature(&context(&f, CancellationToken::new()), None, None)
        .await
        .unwrap();
    assert_eq!(result.item.source_ids, vec![source.id]);
}

#[tokio::test]
async fn debate_rejects_even_a_database_source_not_supplied_to_the_panel() {
    let f = fixture(MockProvider::new()).await;
    let source = seed_source(&f, "Stored study", "Temperature changes spacing.").await;
    let mut hypothesis = proposal();
    hypothesis["grounding"] = json!([{"source_id": source.id, "locator": "p. 1", "supports": "temperature changes spacing"}]);
    let reply = json!({"status": "final", "contribution": "Conditional explanation", "hypothesis": hypothesis});
    f.provider
        .as_ref()
        .clone()
        .merge_rules(MockProvider::new().default_reply(reply.to_string()));
    let error = generation::through_debate(&context(&f, CancellationToken::new()), 1, 3, None)
        .await
        .unwrap_err();
    assert!(error.to_string().contains("was not supplied"));
    assert!(!f.provider.seen_prompts()[0].contains(source.id.as_str()));
}

#[tokio::test]
async fn assumptions_preserves_testable_conditional_chain_in_hypothesis_fields() {
    let expected = proposal();
    let f = fixture(
        MockProvider::new().rule("testable conditional subassumptions", expected.to_string()),
    )
    .await;
    let result = generation::from_assumptions(&context(&f, CancellationToken::new()), None)
        .await
        .unwrap();
    let fields = result.item.hypothesis.unwrap();
    assert_eq!(fields.claim, expected["claim"].as_str().unwrap());
    assert_eq!(fields.mechanism, expected["mechanism"].as_str().unwrap());
    assert_eq!(
        fields.assumptions,
        vec![
            expected["assumptions"][0].as_str().unwrap(),
            expected["assumptions"][1].as_str().unwrap()
        ]
    );
    assert_eq!(
        fields.falsifiers,
        vec!["Offset stays constant when spacing is deliberately varied"]
    );
    assert!(result.provisional);
}

#[tokio::test]
async fn expansion_uses_existing_hypotheses_overview_and_selective_feedback() {
    let f = fixture(MockProvider::new().rule(
        "expanding the existing research frontier",
        proposal().to_string(),
    ))
    .await;
    let parent = seed_item(&f, "Thermal spacing incumbent").await;
    let mut ctx = context(&f, CancellationToken::new());
    ctx.feedback = Some(feedback(&f));
    ctx.overview_hints = vec!["Unexplored actuator hysteresis".into()];
    let result = generation::expand_research(&ctx, None).await.unwrap();
    assert_eq!(result.item.parent_ids, vec![parent.id.clone()]);
    let prompt = &f.provider.seen_prompts()[0];
    for expected in [
        parent.id.as_str(),
        parent.content.as_str(),
        "Unexplored actuator hysteresis",
        "separate spacing effects from electronics drift",
        "not applicable when no detector is used",
        "hold electronics temperature fixed",
        "missing spacing calibration",
    ] {
        assert!(prompt.contains(expected), "missing {expected}");
    }
}

#[tokio::test]
async fn expansion_requires_real_existing_hypotheses_before_calling_provider() {
    let f = fixture(MockProvider::new().default_reply(proposal().to_string())).await;
    let error = generation::expand_research(&context(&f, CancellationToken::new()), None)
        .await
        .unwrap_err();
    assert!(error.to_string().contains("existing hypothesis"));
    assert_eq!(f.provider.call_count(), 0);
}

#[tokio::test]
async fn every_evolution_strategy_receives_feedback_and_preserves_immutable_lineage() {
    let f = fixture(MockProvider::new().default_reply(evolved_proposal().to_string())).await;
    let first = seed_item(&f, "Passive temperature correction").await;
    let second = seed_item(&f, "Spacing control inspiration").await;
    seed_review(&f, &first).await;
    let mut ctx = context(&f, CancellationToken::new());
    ctx.feedback = Some(feedback(&f));
    let parents = [first.clone(), second.clone()];
    for name in [
        "feasibility",
        "analogy",
        "grounding",
        "combination",
        "simplification",
        "divergent",
    ] {
        let task_id = TaskId::new();
        let result = evolution::evolve(
            &ctx,
            &parents,
            EvolutionStrategy::parse(name).unwrap(),
            Some(task_id.clone()),
        )
        .await
        .unwrap();
        assert_eq!(
            result.child.parent_ids,
            vec![first.id.clone(), second.id.clone()]
        );
        assert_ne!(result.child.id, first.id);
        assert_eq!(result.child.produced_by, Some(task_id));
        assert!(
            matches!(result.child.author, Author::Agent { ref role, ref strategy } if role == "evolution" && strategy == name)
        );
        assert!(
            result
                .child
                .derivation
                .as_deref()
                .unwrap()
                .contains("spacing determines the offset")
        );
        assert!(
            result
                .child
                .derivation
                .as_deref()
                .unwrap()
                .contains("neither establishes that this child works")
        );
        assert!(result.discriminating_test.contains("spacing clamped"));
        assert!(
            f.store
                .list_reviews_for_item(&result.child.id)
                .await
                .unwrap()
                .is_empty()
        );
        assert!(
            f.store
                .evidence_for_item(&result.child.id)
                .await
                .unwrap()
                .is_empty()
        );
    }
    for prompt in f.provider.seen_prompts() {
        assert!(prompt.contains("separate spacing effects from electronics drift"));
        assert!(prompt.contains("not applicable when no detector is used"));
        assert!(prompt.contains("Apply these selectively"));
        assert!(prompt.contains("hold electronics temperature fixed"));
        assert!(prompt.contains("missing spacing calibration"));
    }
    let stored = f.store.get_item(&first.id).await.unwrap();
    assert_eq!(stored.content_hash, first.content_hash);
    assert_eq!(stored.content, first.content);
}

#[tokio::test]
async fn evolution_rejects_a_child_without_a_discriminating_check() {
    let mut reply = evolved_proposal();
    reply["discriminating_test"] = json!("   ");
    let f = fixture(MockProvider::new().default_reply(reply.to_string())).await;
    let parent = seed_item(&f, "Passive correction").await;
    let error =
        evolution::improve_feasibility(&context(&f, CancellationToken::new()), &parent, None)
            .await
            .unwrap_err();
    assert!(error.to_string().contains("discriminating"));
}

#[tokio::test]
async fn assumptions_rejects_an_unknown_grounding_identity() {
    let mut reply = proposal();
    reply["grounding"] =
        json!([{"source_id": "src_fabricated", "locator": "p. 1", "supports": "a causal link"}]);
    let f = fixture(MockProvider::new().default_reply(reply.to_string())).await;
    let error = generation::from_assumptions(&context(&f, CancellationToken::new()), None)
        .await
        .unwrap_err();
    assert!(error.to_string().contains("was not supplied"));
}

#[tokio::test]
async fn evolution_rejects_grounding_named_only_in_a_parent() {
    let f = fixture(MockProvider::new()).await;
    let source = seed_source(
        &f,
        "Unshown botanical source",
        "Leaves contain chlorophyll.",
    )
    .await;
    let shown = seed_source(
        &f,
        "Detector study",
        "Measurements disagree because detector spacing changes.",
    )
    .await;
    f.store
        .index_source_passages(
            &shown,
            "Measurements disagree because detector spacing changes.",
        )
        .await
        .unwrap();
    let mut parent = seed_item(&f, "Passive correction").await;
    parent.source_ids.push(source.id.clone());
    let mut reply = evolved_proposal();
    reply["grounding"] = json!([{"source_id": source.id, "locator": "p. 1", "supports": "parent supports this child"}]);
    f.provider
        .as_ref()
        .clone()
        .merge_rules(MockProvider::new().default_reply(reply.to_string()));
    let error = evolution::evolve(
        &context(&f, CancellationToken::new()),
        &[parent],
        EvolutionStrategy::Grounding,
        None,
    )
    .await
    .unwrap_err();
    assert!(error.to_string().contains("was not supplied"));
}

#[tokio::test]
async fn evolution_receives_gap_only_feedback_without_forcing_a_recurring_critique() {
    let f = fixture(MockProvider::new().default_reply(evolved_proposal().to_string())).await;
    let parent = seed_item(&f, "Spacing explanation").await;
    let mut ctx = context(&f, CancellationToken::new());
    let mut guidance = feedback(&f);
    guidance.critiques.clear();
    ctx.feedback = Some(guidance);
    evolution::evolve(&ctx, &[parent], EvolutionStrategy::Simplification, None)
        .await
        .unwrap();
    let prompt = &f.provider.seen_prompts()[0];
    assert!(prompt.contains("missing spacing calibration"));
    assert!(prompt.contains("consider selectively"));
}
