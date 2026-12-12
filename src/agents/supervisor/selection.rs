use super::{MAX_FAILURES_PER_WORK, Weights, WorkItem};
use crate::Result;
use crate::agents::{outputs::RawExecRequest, search};
use crate::records::*;
use crate::store::Store;
use crate::tools::ExecRequest;
use rand::{Rng, SeedableRng};
use rand_chacha::ChaCha8Rng;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};

struct Ledger<'a>(&'a [Task]);

impl Ledger<'_> {
    fn allows(&self, role: Role, strategy: &str, inputs: &[String]) -> bool {
        let same = |t: &&Task| t.role == role && t.strategy == strategy && t.input_refs == inputs;
        if self.0.iter().filter(same).any(|t| {
            !t.state.is_terminal()
                || (t.state != TaskState::Failed && !inputs.is_empty())
                || matches!(
                    t.failure_kind(),
                    Some(FailureKind::Provider | FailureKind::Budget | FailureKind::Worker)
                )
        }) {
            return false;
        }
        self.0
            .iter()
            .filter(same)
            .filter(|t| t.state == TaskState::Failed)
            .count()
            < MAX_FAILURES_PER_WORK
    }

    fn pair_busy(&self, a: &str, b: &str) -> bool {
        self.0.iter().any(|t| {
            t.role == Role::Ranking
                && !t.state.is_terminal()
                && t.input_refs.len() >= 2
                && ((t.input_refs[0] == a && t.input_refs[1] == b)
                    || (t.input_refs[0] == b && t.input_refs[1] == a))
        })
    }
}

fn reviews_of<'a>(reviews: &'a [Review], id: &'a ItemId) -> impl Iterator<Item = &'a Review> {
    reviews.iter().filter(move |r| &r.item_id == id)
}

/// A candidate needs a generation and a screening call at minimum. This is
/// an opportunity ceiling, not a quota; sampling keeps deeper work reachable.
/// Persisted candidates and in-flight producers both consume opportunities.
fn candidate_slots(goal: &Goal, items: &[ResearchItem], tasks: &[Task]) -> usize {
    let working = goal
        .budget
        .max_model_calls
        .saturating_sub(goal.budget.reserve_calls_for_output);
    let capacity = (working / 2) as usize;
    let generated = items
        .iter()
        .filter(|i| {
            matches!(&i.author, Author::Agent { role, .. }
        if role == Role::Generation.as_str() || role == Role::Evolution.as_str())
        })
        .count();
    let producing = tasks
        .iter()
        .filter(|t| matches!(t.role, Role::Generation | Role::Evolution) && !t.state.is_terminal())
        .count();
    capacity.saturating_sub(generated + producing)
}

fn strategy_statistics<'a>(
    tasks: &'a [Task],
    items: &[ResearchItem],
    reviews: &[Review],
) -> BTreeMap<(&'static str, &'a str), (f64, f64)> {
    let passing: BTreeSet<_> = reviews
        .iter()
        .filter(|r| r.passes_initial())
        .map(|r| r.item_id.as_str())
        .collect();
    let mut produced: BTreeMap<&str, bool> = BTreeMap::new();
    for item in items {
        if let Some(task) = &item.produced_by {
            *produced.entry(task.as_str()).or_default() |= passing.contains(item.id.as_str());
        }
    }
    let mut stats = BTreeMap::new();
    for task in tasks.iter().filter(|t| t.state.is_terminal()) {
        let (trials, reward) = stats
            .entry((task.role.as_str(), task.strategy.as_str()))
            .or_insert((0.0, 0.0));
        *trials += 1.0;
        if task.state == TaskState::Completed {
            *reward += 0.5;
            if produced.get(task.id.as_str()).copied().unwrap_or(true) {
                *reward += 0.5;
            }
        }
    }
    stats
}

fn sample(
    proposals: Vec<WorkItem>,
    tasks: &[Task],
    items: &[ResearchItem],
    reviews: &[Review],
    seed: u64,
    limit: usize,
) -> Vec<WorkItem> {
    let (mut tools, proposals): (Vec<_>, Vec<_>) =
        proposals.into_iter().partition(|w| w.role == Role::Tool);
    let stats = strategy_statistics(tasks, items, reviews);
    let mut masses: BTreeMap<&str, (f64, f64)> = BTreeMap::new();
    let weighted: Vec<_> = proposals
        .into_iter()
        .filter_map(|work| {
            let (trials, reward) = stats
                .get(&(work.role.as_str(), work.strategy.as_str()))
                .copied()
                .unwrap_or((0.0, 0.0));
            // A Bayesian prior leaves unsuccessful and untried strategies reachable.
            let weight = work.priority * (0.5 + (reward + 1.0) / (trials + 2.0));
            if weight <= 0.0 {
                return None;
            }
            let entry = masses.entry(work.role.as_str()).or_default();
            entry.0 += weight;
            entry.1 = entry.1.max(weight);
            Some((work, weight))
        })
        .collect();
    let mut rng = ChaCha8Rng::seed_from_u64(seed);
    let mut draws: Vec<_> = weighted
        .into_iter()
        .map(|(mut work, weight)| {
            let (total, max) = masses[work.role.as_str()];
            // Normalize within roles so a large review backlog cannot eliminate
            // exploration. This is sampling, not a fixed per-role quota.
            let mass = weight / total * max;
            let uniform = rng.gen_range(f64::MIN_POSITIVE..1.0_f64);
            let draw = -uniform.ln() / mass;
            work.rationale
                .push_str(&format!("; outcome-informed sampling weight {weight:.3}"));
            work.priority = 1.0 / (1.0 + draw);
            (draw, work)
        })
        .collect();
    draws.sort_by(|a, b| a.0.total_cmp(&b.0));
    tools.extend(draws.into_iter().take(limit).map(|(_, w)| w));
    tools
}

#[allow(clippy::too_many_arguments)]
pub(super) async fn select(
    store: &Store,
    run_id: &RunId,
    goal: &Goal,
    plan: &Plan,
    weights: &Weights,
    limit: usize,
    _iteration: u32,
) -> Result<Vec<WorkItem>> {
    weights.validate()?;
    let enabled = |role: Role| plan.roles.iter().any(|r| r == role.as_str());
    let (items, tasks, reviews, sources, edges, decisions, versions) = tokio::try_join!(
        store.list_items(run_id),
        store.list_tasks(run_id),
        store.list_reviews(run_id),
        store.list_sources(run_id),
        store.list_proximity_edges(run_id),
        store.list_decisions(run_id),
        store.evidence_versions(run_id),
    )?;
    let ledger = Ledger(&tasks);
    let mut candidates = Vec::new();
    for item in &items {
        if item.kind.is_rankable()
            && store.get_disposition(&item.id).await? == Disposition::Active
            && !reviews
                .iter()
                .any(|r| r.item_id == item.id && r.invalidates())
        {
            candidates.push(item);
        }
    }
    let passes = |id: &ItemId| reviews_of(&reviews, id).any(Review::passes_initial);
    let has = |id: &ItemId, strategy| reviews_of(&reviews, id).any(|r| r.strategy == strategy);
    let mut work = Vec::new();
    let mut add = |role, strategy: &str, inputs: Vec<String>, weight, rationale: String| {
        if ledger.allows(role, strategy, &inputs) {
            work.push(WorkItem::new(role, strategy, inputs, weight, rationale));
        }
    };
    if search_enabled(goal)
        && [Role::Generation, Role::Reflection, Role::MetaReview]
            .iter()
            .any(|r| enabled(*r))
    {
        add(
            Role::Search,
            "discover",
            vec![format!("goal_rev:{}", goal.revision)],
            weights.generation,
            "discover literature for the research goal".into(),
        );
    }
    for item in &candidates {
        let inputs = vec![item.id.0.clone()];
        if enabled(Role::Reflection) {
            if !has(&item.id, ReviewStrategy::Initial) {
                add(
                    Role::Reflection,
                    "initial",
                    inputs.clone(),
                    weights.unreviewed_item,
                    format!("screen {} without external tools", item.id),
                );
            } else if !passes(&item.id)
                && reviews_of(&reviews, &item.id)
                    .any(|r| r.strategy == ReviewStrategy::Initial && r.verdict.is_none())
            {
                add(
                    Role::Reflection,
                    "initial",
                    vec![item.id.0.clone(), "explicit_screen".into()],
                    weights.unreviewed_item,
                    "legacy review has no explicit screening verdict".into(),
                );
            }
            if passes(&item.id) {
                let status = search::targeted_search_status(
                    &tasks,
                    &decisions,
                    &item.id,
                    &goal.id,
                    "full_review",
                );
                if !has(&item.id, ReviewStrategy::Full) {
                    if search_enabled(goal) && !status.scheduled {
                        add(
                            Role::Search,
                            "discover",
                            vec![item.id.0.clone()],
                            weights.unreviewed_item,
                            format!("hypothesis-specific prior-art search for {}", item.id),
                        );
                    } else if !status.pending && !sources.is_empty() {
                        add(
                            Role::Reflection,
                            "full",
                            inputs.clone(),
                            weights.unreviewed_item,
                            format!(
                                "review correctness and novelty of {} against available literature",
                                item.id
                            ),
                        );
                    }
                }
                if !has(&item.id, ReviewStrategy::DeepVerification)
                    && reviews_of(&reviews, &item.id)
                        .any(|r| !r.next_actions.is_empty() || !r.objections.is_empty())
                {
                    add(
                        Role::Reflection,
                        "deep_verification",
                        inputs.clone(),
                        weights.requested_check,
                        format!("independently verify assumptions of {}", item.id),
                    );
                }
                if has(&item.id, ReviewStrategy::Full)
                    && !has(&item.id, ReviewStrategy::Observation)
                    && let Some(source) = sources.iter().find(|s| s.access == AccessLevel::FullText)
                {
                    add(
                        Role::Reflection,
                        "observation",
                        vec![item.id.0.clone(), source.id.0.clone()],
                        weights.requested_check,
                        "test explanatory value against reported observations".into(),
                    );
                }
                if !has(&item.id, ReviewStrategy::Simulation)
                    && (has(&item.id, ReviewStrategy::Full)
                        || has(&item.id, ReviewStrategy::DeepVerification))
                    && item
                        .hypothesis
                        .as_ref()
                        .is_some_and(|h| !h.validation_plan.trim().is_empty())
                {
                    add(
                        Role::Reflection,
                        "simulation",
                        inputs.clone(),
                        weights.requested_check,
                        "step through the proposed mechanism and validation plan".into(),
                    );
                }
                let links = store.list_evidence_links(&item.id).await?;
                let cited: BTreeSet<_> = reviews_of(&reviews, &item.id)
                    .flat_map(|r| r.evidence.iter().map(|e| e.evidence_id.as_str()))
                    .collect();
                if links
                    .iter()
                    .any(|l| !cited.contains(l.evidence_id.as_str()))
                {
                    add(
                        Role::Reflection,
                        "recurrent",
                        vec![
                            item.id.0.clone(),
                            format!(
                                "evidence:{}",
                                versions.get(item.id.as_str()).copied().unwrap_or(0)
                            ),
                        ],
                        weights.stale_rating,
                        "interpret new evidence rather than assume support".into(),
                    );
                }
            }
        }
    }
    // Checks are retained even if a later review invalidated their target.
    if goal.permissions.execute {
        for review in &reviews {
            for (n, raw) in review.execution_requests.iter().enumerate() {
                let request: RawExecRequest = serde_json::from_value(raw.clone())?;
                if !goal.permissions.allows_tool(&request.program) {
                    continue;
                }
                let inputs = vec![review.item_id.0.clone(), review.id.0.clone(), n.to_string()];
                if !ledger.allows(Role::Tool, "exec", &inputs) {
                    continue;
                }
                let mut exec = ExecRequest::new(request.program, request.args);
                exec.inputs = request.inputs;
                let mut proposal = WorkItem::new(
                    Role::Tool,
                    "exec",
                    inputs,
                    weights.requested_check,
                    format!("approved computational check requested by {}", review.id),
                );
                proposal.payload = Some(
                    serde_json::json!({"request":exec,"target_item":review.item_id,
                    "target_claim":request.target_claim,"purpose":request.purpose}),
                );
                work.push(proposal);
            }
        }
        let experiments = store.list_experiments(run_id).await?;
        for experiment in &experiments {
            if experiments.iter().any(|e| {
                e.reproduction
                    .as_ref()
                    .is_some_and(|r| r.original_experiment_id == experiment.id)
            }) {
                continue;
            }
            let inputs = vec![experiment.id.to_string()];
            if ledger.allows(Role::Tool, "verify", &inputs)
                && !crate::agents::verification::supported_targets(store, run_id, experiment)
                    .await?
                    .is_empty()
            {
                work.push(WorkItem::new(
                    Role::Tool,
                    "verify",
                    inputs,
                    weights.requested_check,
                    "replay a supported experiment without inferring scientific equivalence".into(),
                ));
            }
        }
    }
    let mut ranked = Vec::new();
    for item in candidates.iter().copied().filter(|i| passes(&i.id)) {
        let rating = store.get_rating(&item.id, &plan.id).await?;
        ranked.push((item, rating));
    }
    ranked.sort_by(|a, b| {
        b.1.as_ref()
            .map_or(INITIAL_ELO, |r| r.rating)
            .total_cmp(&a.1.as_ref().map_or(INITIAL_ELO, |r| r.rating))
            .then_with(|| b.0.created_at.cmp(&a.0.created_at))
            .then_with(|| a.0.id.as_str().cmp(b.0.id.as_str()))
    });
    if enabled(Role::Ranking) {
        for i in 0..ranked.len() {
            for j in i + 1..ranked.len() {
                let (a, ra) = &ranked[i];
                let (b, rb) = &ranked[j];
                if ledger.pair_busy(a.id.as_str(), b.id.as_str()) {
                    continue;
                }
                let (a, b, ra, rb) = if a.id.as_str() <= b.id.as_str() {
                    (*a, *b, ra, rb)
                } else {
                    (*b, *a, rb, ra)
                };
                let va = versions.get(a.id.as_str()).copied().unwrap_or(0);
                let vb = versions.get(b.id.as_str()).copied().unwrap_or(0);
                let inputs = vec![
                    a.id.0.clone(),
                    b.id.0.clone(),
                    format!("versions:{va}:{vb}"),
                ];
                let stale =
                    ra.as_ref().is_some_and(|r| r.stale) || rb.as_ref().is_some_and(|r| r.stale);
                let consequential = i < 3
                    && j < 3
                    && ra.as_ref().is_some_and(|r| r.matches_played > 0)
                    && rb.as_ref().is_some_and(|r| r.matches_played > 0)
                    && goal.budget.max_debate_turns > 1;
                let strategy = if stale {
                    "refresh"
                } else if consequential {
                    "debate"
                } else {
                    "pairwise"
                };
                if !ledger.allows(Role::Ranking, strategy, &inputs) {
                    continue;
                }
                let similarity = edges
                    .iter()
                    .find(|e| {
                        (e.item_a == a.id && e.item_b == b.id)
                            || (e.item_a == b.id && e.item_b == a.id)
                    })
                    .map_or(0.0, |e| e.similarity);
                let played = ra.as_ref().map_or(0, |r| r.matches_played)
                    + rb.as_ref().map_or(0, |r| r.matches_played);
                let weight = weights.tournament_coverage
                    * (1.0 + similarity)
                    * (1.0 + 1.0 / (1.0 + played as f64))
                    * (1.0 + 1.0 / (1.0 + (i + j) as f64))
                    + if stale { weights.stale_rating } else { 0.0 };
                work.push(WorkItem::new(Role::Ranking,strategy,inputs,weight,
                    format!("similarity {similarity:.3}; prioritize newer and leading candidates; input versions {va}/{vb}")));
            }
        }
    }
    if enabled(Role::Proximity) && candidates.len() >= 2 {
        let ids: Vec<_> = candidates.iter().map(|i| i.id.0.clone()).collect();
        if ledger.allows(Role::Proximity, "cluster", &ids) {
            let mut proposal = WorkItem::new(
                Role::Proximity,
                "cluster",
                ids,
                weights.underexplored_cluster,
                "update versioned pair similarities and current clusters".into(),
            );
            let comparisons = candidates.len().saturating_mul(candidates.len() - 1) / 2;
            proposal.payload = Some(serde_json::json!({"model_calls": comparisons.min(6)}));
            work.push(proposal);
        }
    }
    let width = limit.min(goal.budget.max_model_calls as usize);
    let slots = candidate_slots(goal, &items, &tasks).min(width);
    // Trials have one run-wide identity chain. Row counts cannot allocate it:
    // cancelled work and changes in producer occupancy leave gaps, and a
    // different iteration does not make a repeated numeric trial acceptable.
    let next_trial = tasks
        .iter()
        .filter(|task| task.role == Role::Generation)
        .filter_map(|task| task.payload.as_ref()?.get("trial")?.as_u64())
        .max()
        .map_or(0, |trial| trial.saturating_add(1));
    let mut trial = next_trial;
    for _ in 0..slots {
        if !enabled(Role::Generation) {
            break;
        }
        for strategy in ["literature", "debate", "assumptions", "expansion"] {
            if strategy == "expansion" && candidates.is_empty() {
                continue;
            }
            if strategy == "debate" && goal.budget.max_debate_turns < 2 {
                continue;
            }
            let attempts = tasks
                .iter()
                .filter(|t| t.role == Role::Generation && t.strategy == strategy);
            if attempts.clone().any(|t| {
                matches!(
                    t.failure_kind(),
                    Some(FailureKind::Provider | FailureKind::Budget | FailureKind::Worker)
                )
            }) || attempts.filter(|t| t.state == TaskState::Failed).count()
                >= MAX_FAILURES_PER_WORK
            {
                continue;
            }
            let mut proposal = WorkItem::new(
                Role::Generation,
                strategy,
                vec![],
                weights.generation,
                "explore independent directions using a paper generation strategy".into(),
            );
            proposal.exploratory = true;
            proposal.payload = Some(serde_json::json!({ "trial": trial }));
            trial = trial.saturating_add(1);
            work.push(proposal);
        }
    }
    if enabled(Role::Evolution) && slots > 0 {
        for (parent, _) in ranked.iter().take(width) {
            for strategy in [
                "feasibility",
                "analogy",
                "grounding",
                "combination",
                "simplification",
                "divergent",
            ] {
                let mut inputs = vec![parent.id.0.clone()];
                if strategy == "combination" {
                    if let Some((other, _)) = ranked.iter().find(|(i, _)| i.id != parent.id) {
                        inputs.push(other.id.0.clone());
                        inputs.sort();
                    } else {
                        continue;
                    }
                }
                if !ledger.allows(Role::Evolution, strategy, &inputs) {
                    continue;
                }
                if strategy == "grounding" && search_enabled(goal) {
                    let status = search::targeted_search_status(
                        &tasks,
                        &decisions,
                        &parent.id,
                        &goal.id,
                        "grounding",
                    );
                    if !status.scheduled {
                        let mut proposal = WorkItem::new(
                            Role::Search,
                            "discover",
                            vec![parent.id.0.clone()],
                            weights.generation,
                            "find literature addressing weaknesses before grounded evolution"
                                .into(),
                        );
                        proposal.payload = Some(serde_json::json!({"purpose":"grounding"}));
                        if ledger.allows(
                            Role::Search,
                            "discover",
                            &[parent.id.0.clone(), "grounding".into()],
                        ) {
                            proposal.input_refs.push("grounding".into());
                            work.push(proposal);
                        }
                        continue;
                    }
                    if status.pending {
                        continue;
                    }
                }
                work.push(WorkItem::new(
                    Role::Evolution,
                    strategy,
                    inputs,
                    weights.generation,
                    format!(
                        "{strategy}: refine top-ranked parent {} without changing it",
                        parent.id
                    ),
                ));
            }
        }
    }
    if enabled(Role::MetaReview) && reviews.len() >= 2 {
        let revision = store.next_feedback_revision(run_id).await?;
        if revision as usize <= reviews.len() / 2
            && ledger.allows(Role::MetaReview, "synthesize", &[])
        {
            work.push(WorkItem::new(
                Role::MetaReview,
                "synthesize",
                vec![],
                weights.unreviewed_item,
                "feed recurring review and tournament lessons into later work".into(),
            ));
        }
        if let Some(feedback) = store.latest_feedback(run_id).await? {
            let inputs = vec![feedback.id.0.clone()];
            if ledger.allows(Role::MetaReview, "overview", &inputs) {
                work.push(WorkItem::new(
                    Role::MetaReview,
                    "overview",
                    inputs,
                    weights.generation,
                    "map promising and underexplored research directions".into(),
                ));
            }
        }
    }
    for proposal in &mut work {
        if proposal.role == Role::Search
            && proposal.strategy == "discover"
            && proposal
                .input_refs
                .first()
                .is_some_and(|s| !s.starts_with("goal_rev:"))
            && proposal.payload.is_none()
        {
            proposal.payload = Some(serde_json::json!({"purpose":"full_review"}));
        }
    }
    let seed_bytes = Sha256::digest(
        format!(
            "{}:{}:{}:{}",
            run_id,
            tasks.len(),
            reviews.len(),
            items.len()
        )
        .as_bytes(),
    );
    let mut seed = [0; 8];
    seed.copy_from_slice(&seed_bytes[..8]);
    let mut selected = sample(
        work,
        &tasks,
        &items,
        &reviews,
        u64::from_le_bytes(seed),
        usize::MAX,
    );
    // Continue past unavailable producer opportunities instead of leaving a
    // free slot while independent review or comparison work is available.
    let mut remaining = slots;
    let mut model_count = 0;
    selected.retain(|w| {
        if w.role == Role::Tool {
            return true;
        }
        if model_count == limit {
            return false;
        }
        if matches!(w.role, Role::Generation | Role::Evolution) {
            if remaining == 0 {
                return false;
            }
            remaining -= 1;
        }
        model_count += 1;
        true
    });
    Ok(selected)
}

fn search_enabled(goal: &Goal) -> bool {
    crate::search::any_connector_enabled(&goal.permissions)
}
