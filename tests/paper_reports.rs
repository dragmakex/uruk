//! Paper reports: one recorded source, both shapes, from persisted records.

use common::{Fixture, fixture, seed_item, seed_source};
use uruk::provider::MockProvider;
use uruk::records::*;
use uruk::report;

mod common;

/// Seed an item that draws on the source: a reading note plus one
/// supporting evidence record, and a rating so it leads the report.
async fn seed_citing_item(f: &Fixture, source: &Source) -> ResearchItem {
    let item = citing_item(f, "The cited idea", &source.id, 0).await;

    let evidence = Evidence {
        id: EvidenceId::new(),
        schema_version: SCHEMA_VERSION,
        run_id: f.run_id.clone(),
        kind: EvidenceKind::ExternalExperiment,
        content: "The cited study reports the shift".into(),
        method: "recorded study".into(),
        inputs: vec![],
        source_ids: vec![source.id.clone()],
        artifact_ids: vec![],
        limitations: Some("One dataset".into()),
        produced_by: None,
        created_at: time::OffsetDateTime::now_utc(),
    };
    f.store.insert_evidence(&evidence).await.unwrap();
    f.store
        .link_evidence(&EvidenceLink {
            evidence_id: evidence.id,
            item_id: item.id.clone(),
            claim: "The mean shifts after treatment".into(),
            relation: EvidenceRelation::Supports,
            justification: "matches the scoped prediction".into(),
            limits: Some("One dataset".into()),
        })
        .await
        .unwrap();

    let plan = f.plan.clone();
    f.store.ensure_rating(&item.id, &plan.id).await.unwrap();
    item
}

/// A rankable hypothesis that draws on `source` via a reading note.
async fn citing_item(f: &Fixture, title: &str, source_id: &SourceId, n: usize) -> ResearchItem {
    let content = format!("{title}: a candidate explanation with a stated mechanism");
    let item = ResearchItem {
        id: ItemId::new(),
        schema_version: SCHEMA_VERSION,
        run_id: f.run_id.clone(),
        kind: ItemKind::Hypothesis,
        title: title.into(),
        content_hash: ContentHash::of_str(&content),
        content,
        hypothesis: Some(HypothesisFields {
            claim: "The mean shifts after treatment".into(),
            mechanism: "The treatment lowers the loss floor".into(),
            assumptions: vec!["Conditions are independent".into()],
            validation_plan: "Repeat the measurement at two conditions".into(),
            reading: vec![ReadingNote {
                source_id: source_id.clone(),
                locator: if n == 0 { "p. 4".into() } else { String::new() },
                reason: format!("Reason {n}"),
            }],
            ..Default::default()
        }),
        parent_ids: vec![],
        derivation: None,
        source_ids: vec![],
        author: Author::Researcher,
        produced_by: None,
        goal_id: f.goal.id.clone(),
        created_at: time::OffsetDateTime::now_utc(),
    };
    f.store.insert_item(&item).await.unwrap();
    item
}

#[tokio::test]
async fn a_paper_report_explains_what_the_run_drew_from_the_source() {
    let f = fixture(uruk::records::Mode::Campaign, MockProvider::new()).await;
    let source = seed_source(&f, "The recorded study", "Measured contents.").await;
    let item = seed_citing_item(&f, &source).await;

    let built = report::build_paper_report(&f.store, &f.run_id, &source)
        .await
        .unwrap();
    let md = &built.markdown;

    assert!(md.starts_with("# The recorded study"), "{md}");
    assert!(md.contains("1 idea(s) cite it"), "{md}");
    assert!(md.contains(&format!("## 1. {}", item.title)), "{md}");
    assert!(md.contains("**The idea**"), "{md}");
    assert!(md.contains("The mean shifts after treatment"), "{md}");
    assert!(md.contains("**How it works**"), "{md}");
    assert!(md.contains("The treatment lowers the loss floor"), "{md}");
    assert!(md.contains("**What trying it would involve**"), "{md}");
    assert!(
        md.contains("Repeat the measurement at two conditions"),
        "{md}"
    );
    assert!(md.contains("Conditions are independent"), "{md}");
    assert!(md.contains("**Supports this idea**"), "{md}");
    assert!(md.contains("matches the scoped prediction"), "{md}");
    assert!(
        md.contains("What this does not establish: One dataset"),
        "{md}"
    );
    // Reading guidance and the access note are present.
    assert!(md.contains("Start here (p. 4): Reason 0"), "{md}");
    assert!(md.contains("Full text was available to this run."), "{md}");

    // The agent report carries the same markdown plus every record.
    let agent = &built.agentic;
    assert_eq!(agent["report"], "paper");
    assert_eq!(agent["run_id"], f.run_id.as_str());
    assert_eq!(agent["human_report_markdown"], md.as_str());
    assert_eq!(agent["ideas"].as_array().unwrap().len(), 1);
    assert_eq!(agent["ideas"][0]["item"]["id"], item.id.as_str());
    assert!(agent["passages"].is_array());
}

#[tokio::test]
async fn a_source_no_hypothesis_drew_on_is_a_recorded_outcome() {
    let f = fixture(uruk::records::Mode::Campaign, MockProvider::new()).await;
    let source = seed_source(&f, "An untouched paper", "Some contents.").await;
    seed_item(&f, "An unrelated idea").await;

    let built = report::build_paper_report(&f.store, &f.run_id, &source)
        .await
        .unwrap();
    assert!(
        built.markdown.contains("# An untouched paper"),
        "{}",
        built.markdown
    );
    assert!(
        built
            .markdown
            .contains("No hypothesis in this run drew on this paper yet"),
        "{}",
        built.markdown
    );
    let ideas = built.agentic["ideas"].as_array().unwrap();
    assert!(ideas.is_empty(), "{ideas:?}");
}

#[tokio::test]
async fn paper_report_ideas_are_ranked_and_capped_at_five() {
    let f = fixture(uruk::records::Mode::Campaign, MockProvider::new()).await;
    let source = seed_source(&f, "A popular study", "Contents.").await;
    let plan = f.plan.clone();
    for i in 0..7 {
        let item = citing_item(&f, &format!("Cited idea {i}"), &source.id, i).await;
        f.store.ensure_rating(&item.id, &plan.id).await.unwrap();
    }

    let built = report::build_paper_report(&f.store, &f.run_id, &source)
        .await
        .unwrap();
    // The agent report carries the full set; the human report details the
    // top five and says so.
    assert_eq!(built.agentic["ideas"].as_array().unwrap().len(), 7);
    assert!(
        built.markdown.contains("7 idea(s) cite it"),
        "{}",
        built.markdown
    );
    assert_eq!(built.markdown.matches("## ").count(), 5);
    assert!(
        built
            .markdown
            .contains("The 7 citing ideas are ranked by Elo; the top 5 are"),
        "{}",
        built.markdown
    );
}
