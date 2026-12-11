mod common;

use common::*;
use time::OffsetDateTime;
use tokio_util::sync::CancellationToken;
use uruk::agents::ranking;
use uruk::provider::MockProvider;
use uruk::records::*;
use uruk::store::{ProximityBatch, ProximityEdge, RecordBatch};

async fn comparison(f: &Fixture, a: &ResearchItem, b: &ResearchItem) -> Match {
    let snapshot = f
        .store
        .judgement_snapshot(&f.run_id, &f.plan.id, &a.id, &b.id)
        .await
        .unwrap();
    Match {
        id: MatchId::new(),
        schema_version: SCHEMA_VERSION,
        run_id: f.run_id.clone(),
        item_a: a.id.clone(),
        item_b: b.id.clone(),
        rubric_id: f.plan.id.clone(),
        evidence_snapshot: snapshot.input_hash().unwrap(),
        judgement_snapshot: Some(snapshot),
        order_randomized: false,
        method: MatchMethod::Pairwise,
        judge_model: "test".into(),
        outcome: MatchOutcome::WinA,
        rationale: "first candidate is better supported".into(),
        rating_a_before: 0.0,
        rating_b_before: 0.0,
        rating_a_after: 0.0,
        rating_b_after: 0.0,
        produced_by: None,
        created_at: OffsetDateTime::now_utc(),
    }
}

fn evidence(f: &Fixture, source_ids: Vec<SourceId>) -> Evidence {
    Evidence {
        id: EvidenceId::new(),
        schema_version: SCHEMA_VERSION,
        run_id: f.run_id.clone(),
        kind: EvidenceKind::RetrievedLiterature,
        content: "A controlled measurement contradicts the predicted sign; effect = -0.73.".into(),
        method: "independent measurement, prespecified protocol".into(),
        inputs: vec!["protocol:v2".into()],
        source_ids,
        artifact_ids: vec![],
        limitations: Some("only the stated temperature range was tested".into()),
        produced_by: None,
        created_at: OffsetDateTime::now_utc(),
    }
}

fn link(item: &ResearchItem, evidence: &Evidence) -> EvidenceLink {
    EvidenceLink {
        evidence_id: evidence.id.clone(),
        item_id: item.id.clone(),
        claim: "predicted positive sign".into(),
        relation: EvidenceRelation::Contradicts,
        justification: "measured sign is negative".into(),
        limits: Some("bounded temperature range".into()),
    }
}

#[tokio::test]
async fn old_match_cannot_clear_newer_evidence_invalidation() {
    let f = fixture(MockProvider::new()).await;
    let a = seed_item(&f, "a").await;
    let b = seed_item(&f, "b").await;
    f.store.ensure_rating(&a.id, &f.plan.id).await.unwrap();
    f.store.ensure_rating(&b.id, &f.plan.id).await.unwrap();
    let old = comparison(&f, &a, &b).await;
    let new_evidence = evidence(&f, vec![]);
    f.store.insert_evidence(&new_evidence).await.unwrap();
    f.store
        .link_evidence(&link(&a, &new_evidence))
        .await
        .unwrap();
    f.store.commit_match(&old, "old", DEFAULT_K).await.unwrap();
    let rating = f
        .store
        .get_rating(&a.id, &f.plan.id)
        .await
        .unwrap()
        .unwrap();
    assert!(
        rating.stale,
        "an old snapshot cannot acknowledge newly arrived evidence"
    );
    let refreshed = comparison(&f, &a, &b).await;
    f.store
        .commit_match(&refreshed, "fresh", DEFAULT_K)
        .await
        .unwrap();
    assert!(
        !f.store
            .get_rating(&a.id, &f.plan.id)
            .await
            .unwrap()
            .unwrap()
            .stale
    );
}

#[tokio::test]
async fn inactive_candidates_preserve_audit_without_changing_either_rating() {
    let f = fixture(MockProvider::new()).await;
    let a = seed_item(&f, "a").await;
    let b = seed_item(&f, "b").await;
    f.store.ensure_rating(&a.id, &f.plan.id).await.unwrap();
    f.store.ensure_rating(&b.id, &f.plan.id).await.unwrap();
    for (index, disposition) in [
        Disposition::Blocked,
        Disposition::Archived,
        Disposition::Duplicate(b.id.clone()),
    ]
    .into_iter()
    .enumerate()
    {
        f.store
            .set_disposition(&a.id, &Disposition::Active, None)
            .await
            .unwrap();
        let judged = comparison(&f, &a, &b).await;
        f.store
            .set_disposition(&a.id, &disposition, Some("changed while judging"))
            .await
            .unwrap();
        f.store
            .commit_match(&judged, &format!("inactive-{index}"), DEFAULT_K)
            .await
            .unwrap();
        for item in [&a, &b] {
            let rating = f
                .store
                .get_rating(&item.id, &f.plan.id)
                .await
                .unwrap()
                .unwrap();
            assert_eq!((rating.rating, rating.matches_played), (INITIAL_ELO, 0));
        }
    }
    let matches = f.store.list_matches(&f.run_id).await.unwrap();
    assert!(
        matches
            .iter()
            .all(|m| m.outcome == MatchOutcome::InsufficientBasis
                && m.rationale.contains("Rating not applied:")
                && m.judgement_snapshot.is_some())
    );
}

#[tokio::test]
async fn judgement_persists_exact_score_free_prompt_inputs_and_full_evidence() {
    let f = fixture(MockProvider::new().default_reply(ranking_json("win_1"))).await;
    let a = seed_item(&f, "a").await;
    let b = seed_item(&f, "b").await;
    let mut review = seed_review(&f, &a).await;
    seed_review(&f, &b).await;
    let mut source = seed_source(&f, "measurement", "Observed a negative sign.").await;
    let record = evidence(&f, vec![source.id.clone()]);
    f.store.insert_evidence(&record).await.unwrap();
    let claim_link = link(&a, &record);
    f.store.link_evidence(&claim_link).await.unwrap();
    review.id = ReviewId::new();
    review.score = Some(0.8273194);
    review.assessment_text = "substantive criticism retained verbatim".into();
    review.evidence.push(claim_link);
    f.store.insert_review(&review).await.unwrap();
    let ctx = context(&f, CancellationToken::new());
    let judged = ranking::compare(&ctx, &a, &b, MatchMethod::Pairwise, 1, None)
        .await
        .unwrap();
    let snapshot = judged.r#match.judgement_snapshot.as_ref().unwrap();
    let prompt = &f.provider.seen_prompts()[0];
    for candidate in [&snapshot.first, &snapshot.second] {
        assert!(prompt.contains(&candidate.hypothesis_input().unwrap()));
        assert!(prompt.contains(&candidate.review_input().unwrap()));
    }
    assert!(prompt.contains(&record.content));
    assert!(prompt.contains("protocol:v2"));
    assert!(prompt.contains("bounded temperature range"));
    assert!(!prompt.contains("0.8273194"));
    assert_eq!(
        snapshot.input_hash().unwrap(),
        judged.r#match.evidence_snapshot
    );
    source.access_limitations = Some("newly discovered OCR omission".into());
    f.store.update_source(&source).await.unwrap();
    f.store
        .commit_match(&judged.r#match, &judged.dedupe_key, DEFAULT_K)
        .await
        .unwrap();
    let stored = f
        .store
        .list_matches(&f.run_id)
        .await
        .unwrap()
        .pop()
        .unwrap();
    assert_eq!(
        serde_json::to_value(stored.judgement_snapshot).unwrap(),
        serde_json::to_value(snapshot).unwrap()
    );
    assert!(
        f.store
            .get_rating(&a.id, &f.plan.id)
            .await
            .unwrap()
            .unwrap()
            .stale
    );
}

#[tokio::test]
async fn concurrent_matches_read_ratings_inside_the_commit_transaction() {
    let f = fixture(MockProvider::new()).await;
    let a = seed_item(&f, "a").await;
    let b = seed_item(&f, "b").await;
    let one = comparison(&f, &a, &b).await;
    let two = comparison(&f, &a, &b).await;
    let (left, right) = tokio::join!(
        f.store.commit_match(&one, "one", DEFAULT_K),
        f.store.commit_match(&two, "two", DEFAULT_K),
    );
    left.unwrap();
    right.unwrap();
    let (first_a, first_b) = apply_elo(INITIAL_ELO, INITIAL_ELO, MatchOutcome::WinA, DEFAULT_K);
    let (expected_a, expected_b) = apply_elo(first_a, first_b, MatchOutcome::WinA, DEFAULT_K);
    let actual_a = f
        .store
        .get_rating(&a.id, &f.plan.id)
        .await
        .unwrap()
        .unwrap();
    let actual_b = f
        .store
        .get_rating(&b.id, &f.plan.id)
        .await
        .unwrap()
        .unwrap();
    assert_eq!((actual_a.rating, actual_b.rating), (expected_a, expected_b));
    assert_eq!((actual_a.matches_played, actual_b.matches_played), (2, 2));
    assert!(!f.store.commit_match(&one, "one", DEFAULT_K).await.unwrap());
    assert_eq!(
        f.store
            .get_rating(&a.id, &f.plan.id)
            .await
            .unwrap()
            .unwrap()
            .matches_played,
        2
    );
}

fn cluster(f: &Fixture, members: &[&ResearchItem], label: &str) -> Cluster {
    Cluster {
        id: ClusterId::new(),
        schema_version: SCHEMA_VERSION,
        run_id: f.run_id.clone(),
        label: label.into(),
        item_ids: members.iter().map(|item| item.id.clone()).collect(),
        basis: "assessed relations".into(),
        created_at: OffsetDateTime::now_utc(),
    }
}

fn edge(a: &ResearchItem, b: &ResearchItem, similarity: f64) -> ProximityEdge {
    ProximityEdge {
        item_a: a.id.clone(),
        item_b: b.id.clone(),
        similarity,
        relation: if similarity == 0.0 {
            "distinct"
        } else {
            "related"
        }
        .into(),
        rationale: format!("similarity {similarity}"),
    }
}

#[tokio::test]
async fn overlapping_graph_versions_use_logical_pair_order_and_one_partition() {
    let f = fixture(MockProvider::new()).await;
    let a = seed_item(&f, "a").await;
    let b = seed_item(&f, "b").await;
    let c = seed_item(&f, "c").await;
    let older = ProximityBatch {
        id: "older".into(),
        run_id: f.run_id.clone(),
        version: 10,
        edges: vec![edge(&a, &b, 0.8), edge(&b, &c, 0.7)],
        clusters: vec![cluster(&f, &[&a, &b, &c], "old merged partition")],
    };
    let newer = ProximityBatch {
        id: "newer".into(),
        run_id: f.run_id.clone(),
        version: 20,
        // Reverse orientation must still replace the same unordered pair.
        edges: vec![edge(&b, &a, 0.0), edge(&a, &c, 0.6)],
        clusters: vec![
            cluster(&f, &[&a, &c], "new group"),
            cluster(&f, &[&b], "new singleton"),
        ],
    };
    f.store.insert_proximity_batch(&newer).await.unwrap();
    f.store.insert_proximity_batch(&older).await.unwrap();
    let edges = f.store.list_proximity_edges(&f.run_id).await.unwrap();
    let similarity = |x: &ResearchItem, y: &ResearchItem| {
        edges
            .iter()
            .find(|edge| {
                (edge.item_a == x.id && edge.item_b == y.id)
                    || (edge.item_a == y.id && edge.item_b == x.id)
            })
            .unwrap()
            .similarity
    };
    assert_eq!(similarity(&a, &b), 0.0);
    assert_eq!(similarity(&b, &c), 0.7);
    assert_eq!(similarity(&a, &c), 0.6);
    let clusters = f.store.list_clusters(&f.run_id).await.unwrap();
    assert_eq!(
        clusters
            .iter()
            .map(|cluster| &cluster.id)
            .collect::<Vec<_>>(),
        newer
            .clusters
            .iter()
            .map(|cluster| &cluster.id)
            .collect::<Vec<_>>()
    );
}

#[tokio::test]
async fn missing_or_mutated_snapshot_is_not_accepted_as_a_new_match() {
    let f = fixture(MockProvider::new()).await;
    let a = seed_item(&f, "a").await;
    let b = seed_item(&f, "b").await;
    let mut judged = comparison(&f, &a, &b).await;
    judged.judgement_snapshot = None;
    assert!(
        f.store
            .commit_match(&judged, "missing", DEFAULT_K)
            .await
            .is_err()
    );
    let mut judged = comparison(&f, &a, &b).await;
    judged.evidence_snapshot = ContentHash::of_str("not what the judge saw");
    assert!(
        f.store
            .commit_match(&judged, "changed", DEFAULT_K)
            .await
            .is_err()
    );
    assert!(f.store.list_matches(&f.run_id).await.unwrap().is_empty());
}

#[tokio::test]
async fn new_review_and_its_evidence_atomically_advance_inputs_and_block_rejection() {
    let f = fixture(MockProvider::new()).await;
    let a = seed_item(&f, "a").await;
    let b = seed_item(&f, "b").await;
    let mut review = seed_review(&f, &a).await;
    let before = f.store.evidence_versions(&f.run_id).await.unwrap()[a.id.as_str()];
    let record = evidence(&f, vec![]);
    review.id = ReviewId::new();
    review.verdict = Some(uruk::records::ReviewVerdict::Reject);
    review.evidence = vec![link(&a, &record)];
    let mut batch = RecordBatch::default();
    batch.evidence.push(record);
    batch.reviews.push(review);
    let task = Task {
        id: TaskId::new(),
        schema_version: SCHEMA_VERSION,
        run_id: f.run_id.clone(),
        role: Role::Reflection,
        strategy: "initial".into(),
        goal_id: f.goal.id.clone(),
        plan_id: f.plan.id.clone(),
        input_refs: vec![a.id.0.clone()],
        input_hash: ContentHash::of_str("review task"),
        prompt_id: None,
        prompt_hash: None,
        model: None,
        provider: None,
        payload: None,
        feedback_id: None,
        depends_on: vec![],
        priority: 1.0,
        priority_rationale: "test".into(),
        permissions: Permissions::default(),
        reservation: CostReservation::default(),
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
    f.store.claim_task(&task.id).await.unwrap();
    f.store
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
    assert!(f.store.evidence_versions(&f.run_id).await.unwrap()[a.id.as_str()] > before);
    assert_eq!(
        f.store.get_disposition(&a.id).await.unwrap(),
        Disposition::Blocked
    );
    let snapshot = f
        .store
        .judgement_snapshot(&f.run_id, &f.plan.id, &a.id, &b.id)
        .await
        .unwrap();
    assert_eq!(
        snapshot.first.evidence[0].content,
        batch.evidence[0].content
    );
}
