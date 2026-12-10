//! Supervisor: plan, select the next useful work, and stop (SPEC §5, §6).
//!
//! Scheduling is Urukai policy; launching, waiting, retrying, and cancellation
//! belong to the runtime. Every selection and its rationale is persisted
//! before dispatch.

use super::outputs::RawExecRequest;
use crate::Result;
use crate::records::*;
use crate::store::{BudgetUsage, Store};
use crate::tools::ExecRequest;
use std::collections::{BTreeMap, BTreeSet};
use time::OffsetDateTime;

/// Weights for campaign work selection (SPEC §6).
///
/// "Numerical weights are Urukai configuration, not paper-prescribed
/// constants." All must be non-negative.
#[derive(Debug, Clone)]
pub struct Weights {
    /// An item with no review at all.
    pub unreviewed_item: f64,
    /// An item whose rating is stale after new evidence.
    pub stale_rating: f64,
    /// A candidate with few comparisons relative to its peers.
    pub tournament_coverage: f64,
    /// Clustering work, and a generation boost while directions are thin.
    pub underexplored_cluster: f64,
    /// A review that asked for a check that has not run.
    pub requested_check: f64,
    /// Baseline weight for generating more candidates.
    pub generation: f64,
    /// Share of capacity held for exploration, so low-ranked or new
    /// directions cannot starve (SPEC §6).
    pub exploration_reserve: f64,
}

impl Default for Weights {
    fn default() -> Self {
        Self {
            unreviewed_item: 3.0,
            stale_rating: 2.5,
            tournament_coverage: 2.0,
            underexplored_cluster: 1.5,
            requested_check: 2.0,
            generation: 1.0,
            exploration_reserve: 0.2,
        }
    }
}

impl Weights {
    /// Reject a misconfiguration rather than silently scheduling nothing.
    pub fn validate(&self) -> Result<()> {
        let all = [
            ("unreviewed_item", self.unreviewed_item),
            ("stale_rating", self.stale_rating),
            ("tournament_coverage", self.tournament_coverage),
            ("underexplored_cluster", self.underexplored_cluster),
            ("requested_check", self.requested_check),
            ("generation", self.generation),
            ("exploration_reserve", self.exploration_reserve),
        ];
        for (name, value) in all {
            if value < 0.0 || !value.is_finite() {
                return Err(crate::Error::validation(format!(
                    "scheduling weight {name} must be non-negative and finite, got {value}"
                )));
            }
        }
        if self.exploration_reserve > 1.0 {
            return Err(crate::Error::validation(
                "exploration_reserve is a share and must not exceed 1.0",
            ));
        }
        Ok(())
    }
}

/// A unit of work the Supervisor proposes, before it becomes a Task.
#[derive(Debug, Clone)]
pub struct WorkItem {
    pub role: Role,
    pub strategy: String,
    /// Records this work consumes.
    pub input_refs: Vec<String>,
    pub priority: f64,
    pub rationale: String,
    /// Whether this work is part of the exploration reserve.
    pub exploratory: bool,
    /// Role-specific payload (a `Tool` task's execution request).
    pub payload: Option<serde_json::Value>,
}

impl WorkItem {
    fn new(
        role: Role,
        strategy: &str,
        input_refs: Vec<String>,
        priority: f64,
        rationale: String,
    ) -> Self {
        Self {
            role,
            strategy: strategy.to_string(),
            input_refs,
            priority,
            rationale,
            exploratory: false,
            payload: None,
        }
    }
}

/// Ceiling on the candidate pool, so a campaign converges rather than
/// generating indefinitely. A Urukai configuration choice, not a paper value.
pub const MAX_CANDIDATES: usize = 12;

/// How often the same work may fail before it is no longer re-proposed.
const MAX_FAILURES_PER_WORK: usize = 2;

/// Build the initial plan for a goal (SPEC §4.1).
///
/// The plan is deterministic policy, not a model call: a run must be able to
/// produce and export one without a provider (SPEC §9.1). Every run is a
/// campaign over the full role set.
pub fn build_plan(goal: &Goal, revision: u32) -> Plan {
    let roles = [
        Role::Generation,
        Role::Reflection,
        Role::Ranking,
        Role::Evolution,
        Role::Proximity,
        Role::MetaReview,
    ]
    .iter()
    .map(|role| role.as_str().to_string())
    .collect();
    let methods = [
        "grounded generation and simulated scientific debate",
        "multi-strategy review",
        "evidence-aware pairwise comparison and debate",
        "immutable evolution with linked children",
        "proximity clustering and duplicate detection",
        "meta-review feedback and research overview into later generation",
    ]
    .map(String::from)
    .to_vec();
    let priorities = [
        "review unreviewed candidates before ranking them",
        "refresh comparisons invalidated by new evidence",
        "preserve exploration capacity for new directions",
    ]
    .map(String::from)
    .to_vec();

    let stopping = vec![
        StopCondition::RoundsCompleted,
        StopCondition::BudgetExhausted,
        StopCondition::WorkExhausted,
        StopCondition::Cancelled,
    ];

    let outputs = if goal.deliverables.is_empty() {
        vec!["REPORT.md".to_string()]
    } else {
        goal.deliverables.clone()
    };

    let rationale =
        "the full feedback system, selected from research state each iteration".to_string();

    Plan {
        id: PlanId::new(),
        schema_version: SCHEMA_VERSION,
        run_id: goal.run_id.clone(),
        goal_id: goal.id.clone(),
        revision,
        roles,
        methods,
        priorities,
        outputs,
        stopping_conditions: stopping,
        rubric: goal.rubric.clone(),
        rationale,
        created_at: OffsetDateTime::now_utc(),
    }
}

/// What has already been scheduled, so the same work is not proposed twice
/// and failed work is re-proposed only a bounded number of times.
struct Ledger<'a> {
    tasks: &'a [Task],
}

impl Ledger<'_> {
    /// Input-less work (another generation, another synthesis) is a distinct
    /// stochastic trial each round, so a completed one does not block the
    /// next. Work over specific inputs runs once unless it failed.
    ///
    /// A failure is re-proposed only when a fresh trial could plausibly
    /// succeed: an output the role could not accept. Work the provider
    /// would not serve ([`FailureKind::Provider`], already retried by the
    /// adapter) or the budget could not cover ([`FailureKind::Budget`]) is
    /// terminal; proposing it again would only repeat the outbound attempts
    /// under a new task id.
    fn allows(&self, role: Role, strategy: &str, inputs: &[String]) -> bool {
        let same = |t: &&Task| t.role == role && t.strategy == strategy && t.input_refs == inputs;
        if self.tasks.iter().filter(same).any(|t| {
            matches!(
                t.failure_kind(),
                Some(FailureKind::Provider | FailureKind::Budget)
            )
        }) {
            return false;
        }
        let repeatable = inputs.is_empty();
        let blocking = self.tasks.iter().filter(same).any(|t| {
            let open = !t.state.is_terminal();
            let done = t.state != TaskState::Failed;
            open || (!repeatable && done)
        });
        if blocking {
            return false;
        }
        let failures = self
            .tasks
            .iter()
            .filter(same)
            .filter(|t| t.state == TaskState::Failed)
            .count();
        failures < MAX_FAILURES_PER_WORK
    }
}

/// The final deliverable (SPEC §6: final Meta-review runs only if permitted
/// and budgeted).
pub fn deliverable_work(goal: &Goal, weights: &Weights) -> WorkItem {
    WorkItem::new(
        Role::MetaReview,
        "deliverable",
        vec![],
        weights.unreviewed_item + 10.0,
        format!(
            "produce the requested deliverable: {}",
            goal.deliverables.join("; ")
        ),
    )
}

/// Select the next useful work from current research state (SPEC §6).
///
/// Considers missing reviews, new evidence, uncertain assumptions, tournament
/// coverage, underexplored clusters, and requested checks — not only the
/// highest Elo. `iteration` lets alternating strategies (literature/debate,
/// same-cluster/cross-cluster pairs) vary deterministically.
pub async fn select_work(
    store: &Store,
    run_id: &RunId,
    goal: &Goal,
    plan: &Plan,
    weights: &Weights,
    limit: usize,
    iteration: u32,
) -> Result<Vec<WorkItem>> {
    weights.validate()?;

    // Only roles the plan selected may be scheduled.
    let enabled = |role: Role| plan.roles.iter().any(|r| r == role.as_str());

    let items = store.list_items(run_id).await?;
    let tasks = store.list_tasks(run_id).await?;
    let ledger = Ledger { tasks: &tasks };
    let all_reviews = store.list_reviews(run_id).await?;
    let sources = store.list_sources(run_id).await?;
    let clusters = store.list_clusters(run_id).await?;

    let mut candidates: Vec<&ResearchItem> = Vec::new();
    for item in &items {
        if item.kind.is_rankable()
            && matches!(store.get_disposition(&item.id).await?, Disposition::Active)
        {
            candidates.push(item);
        }
    }
    let reviews_of =
        |id: &ItemId| -> Vec<&Review> { all_reviews.iter().filter(|r| &r.item_id == id).collect() };
    let full_text_source = sources.iter().find(|s| s.access == AccessLevel::FullText);

    let mut work: Vec<WorkItem> = Vec::new();

    // --- Search: one federated discovery per run ---
    // Gated on the network permission and the per-connector allowlist; the
    // acquisition tasks are enqueued by the discover task itself, dependent
    // on it and priority-ordered by fused rank.
    if crate::search::any_connector_enabled(&goal.permissions)
        && [Role::Generation, Role::Reflection, Role::MetaReview]
            .iter()
            .any(|r| enabled(*r))
    {
        let inputs = vec![format!("goal_rev:{}", goal.revision)];
        if ledger.allows(Role::Search, "discover", &inputs) {
            work.push(WorkItem::new(
                Role::Search,
                "discover",
                inputs,
                weights.unreviewed_item + 5.0,
                "federated literature discovery".to_string(),
            ));
        }
    }

    // --- Reflection: every candidate earns reviews, strategy by strategy ---
    if enabled(Role::Reflection) {
        for item in &candidates {
            let reviews = reviews_of(&item.id);
            let has = |s: ReviewStrategy| reviews.iter().any(|r| r.strategy == s);
            let mut propose = |strategy: ReviewStrategy,
                               inputs: Vec<String>,
                               priority: f64,
                               rationale: String| {
                if ledger.allows(Role::Reflection, strategy.as_str(), &inputs) {
                    work.push(WorkItem::new(
                        Role::Reflection,
                        strategy.as_str(),
                        inputs,
                        priority,
                        rationale,
                    ));
                }
            };
            let me = vec![item.id.0.clone()];

            if reviews.is_empty() {
                propose(
                    ReviewStrategy::Initial,
                    me,
                    weights.unreviewed_item,
                    format!("item {} has no review yet", item.id),
                );
                continue;
            }

            if !has(ReviewStrategy::Full) && !sources.is_empty() {
                propose(
                    ReviewStrategy::Full,
                    me.clone(),
                    weights.unreviewed_item - 0.5,
                    format!("item {} awaits a source-grounded review", item.id),
                );
            } else if !has(ReviewStrategy::DeepVerification)
                && reviews
                    .iter()
                    .any(|r| !r.next_actions.is_empty() || r.objections.iter().any(|o| o.fatal))
            {
                propose(
                    ReviewStrategy::DeepVerification,
                    me.clone(),
                    weights.requested_check,
                    format!("reviews of {} raised checks or fatal objections", item.id),
                );
            }

            if !has(ReviewStrategy::Observation)
                && has(ReviewStrategy::Full)
                && let Some(src) = full_text_source
            {
                {
                    propose(
                        ReviewStrategy::Observation,
                        vec![item.id.0.clone(), src.id.0.clone()],
                        weights.requested_check - 0.5,
                        format!("check {} against the observations in {}", item.id, src.id),
                    );
                }
            }

            let has_plan = item
                .hypothesis
                .as_ref()
                .is_some_and(|h| !h.validation_plan.trim().is_empty());
            if !has(ReviewStrategy::Simulation)
                && has_plan
                && (has(ReviewStrategy::Full) || has(ReviewStrategy::DeepVerification))
            {
                propose(
                    ReviewStrategy::Simulation,
                    me.clone(),
                    weights.requested_check - 0.5,
                    format!(
                        "walk through the mechanism and validation plan of {}",
                        item.id
                    ),
                );
            }

            // Evidence linked to the item that no review has yet interpreted
            // must be consumed by a review rather than assumed (SPEC §5
            // Reflection: "It consumes the returned evidence").
            let cited: BTreeSet<&str> = reviews
                .iter()
                .flat_map(|r| r.evidence.iter().map(|l| l.evidence_id.as_str()))
                .collect();
            let uncited = store
                .list_evidence_links(&item.id)
                .await?
                .into_iter()
                .filter(|l| !cited.contains(l.evidence_id.as_str()))
                .count();
            if uncited > 0 {
                propose(
                    ReviewStrategy::Recurrent,
                    me.clone(),
                    weights.stale_rating + 0.5,
                    format!(
                        "{uncited} evidence record(s) for {} await a review",
                        item.id
                    ),
                );
            }
        }
    }

    // --- Tool: computational checks reviewers asked for, within permissions ---
    if goal.permissions.execute {
        for item in &candidates {
            for review in reviews_of(&item.id) {
                for (n, raw) in review.execution_requests.iter().enumerate() {
                    let Ok(req) = serde_json::from_value::<RawExecRequest>(raw.clone()) else {
                        continue;
                    };
                    if !goal.permissions.allows_tool(&req.program) {
                        tracing::info!(program = %req.program, review = %review.id,
                            "requested tool is not approved; not scheduled");
                        continue;
                    }
                    let inputs = vec![item.id.0.clone(), review.id.0.clone(), n.to_string()];
                    if !ledger.allows(Role::Tool, "exec", &inputs) {
                        continue;
                    }
                    let mut exec = ExecRequest::new(req.program.clone(), req.args.clone());
                    exec.inputs = req.inputs.clone();
                    let mut w = WorkItem::new(
                        Role::Tool,
                        "exec",
                        inputs,
                        weights.requested_check + 1.0,
                        format!("review {} requested a check: {}", review.id, req.purpose),
                    );
                    w.payload = Some(serde_json::json!({
                        "request": exec,
                        "target_item": item.id.0,
                        "target_claim": req.target_claim,
                        "purpose": req.purpose,
                    }));
                    work.push(w);
                }
            }
        }
    }

    // --- Verification: one closed-loop replay after an experiment earns support ---
    if goal.permissions.execute {
        let experiments = store.list_experiments(run_id).await?;
        for experiment in &experiments {
            let inputs = vec![experiment.id.to_string()];
            let already_verified = experiments.iter().any(|e| {
                e.reproduction
                    .as_ref()
                    .is_some_and(|r| r.original_experiment_id == experiment.id)
            });
            if already_verified
                || !ledger.allows(Role::Tool, "verify", &inputs)
                || super::verification::supported_targets(store, run_id, experiment)
                    .await?
                    .is_empty()
            {
                continue;
            }
            work.push(WorkItem::new(
                Role::Tool,
                "verify",
                inputs,
                weights.requested_check + 3.0,
                format!(
                    "re-execute supported experiment {} and record a measured reproduction verdict",
                    experiment.id
                ),
            ));
        }
    }

    // --- Ranking: stale ratings first, then coverage, cross-cluster on odd rounds ---
    if enabled(Role::Ranking) && candidates.len() >= 2 {
        let mut pool: Vec<(&ResearchItem, Option<Rating>)> = Vec::new();
        for c in &candidates {
            if !reviews_of(&c.id).is_empty() {
                pool.push((c, store.get_rating(&c.id, &plan.id).await?));
            }
        }
        if pool.len() >= 2 {
            let rating_of = |r: &Option<Rating>| r.as_ref().map_or(INITIAL_ELO, |r| r.rating);
            let played_of = |r: &Option<Rating>| r.as_ref().map_or(0, |r| r.matches_played);
            let cluster_of: BTreeMap<&str, &str> = clusters
                .iter()
                .flat_map(|c| c.item_ids.iter().map(move |i| (i.as_str(), c.id.as_str())))
                .collect();

            let mut chosen: Option<(usize, usize, &str, f64, String)> = None;

            if let Some(si) = pool
                .iter()
                .position(|(_, r)| r.as_ref().is_some_and(|r| r.stale))
            {
                let (stale, sr) = &pool[si];
                let peer = pool
                    .iter()
                    .enumerate()
                    .filter(|(j, _)| *j != si)
                    .min_by(|(_, a), (_, b)| {
                        (rating_of(&a.1) - rating_of(sr))
                            .abs()
                            .total_cmp(&(rating_of(&b.1) - rating_of(sr)).abs())
                    })
                    .map(|(j, _)| j);
                if let Some(j) = peer {
                    chosen = Some((
                        si,
                        j,
                        "refresh",
                        weights.stale_rating,
                        format!(
                            "rating for {} is stale after new claim-relevant evidence",
                            stale.id
                        ),
                    ));
                }
            }

            if chosen.is_none() {
                let mut best: Option<(usize, usize, f64, u32)> = None;
                for i in 0..pool.len() {
                    for j in (i + 1)..pool.len() {
                        let played = played_of(&pool[i].1) + played_of(&pool[j].1);
                        let cross = match (
                            cluster_of.get(pool[i].0.id.as_str()),
                            cluster_of.get(pool[j].0.id.as_str()),
                        ) {
                            (Some(a), Some(b)) => a != b,
                            _ => false,
                        };
                        let bonus = if cross && iteration % 2 == 1 {
                            0.5
                        } else {
                            0.0
                        };
                        let score = played as f64 - bonus;
                        if best.is_none_or(|b| score < b.2) {
                            best = Some((i, j, score, played));
                        }
                    }
                }
                if let Some((i, j, _, played)) = best {
                    let cross = cluster_of.get(pool[i].0.id.as_str())
                        != cluster_of.get(pool[j].0.id.as_str());
                    chosen = Some((
                        i,
                        j,
                        "pairwise",
                        weights.tournament_coverage + 1.0 / (1.0 + played as f64),
                        format!(
                            "least-compared reviewed candidates ({played} matches so far){}",
                            if cross && !clusters.is_empty() {
                                "; cross-cluster comparison"
                            } else {
                                ""
                            }
                        ),
                    ));
                }
            }

            if let Some((i, j, mut strategy, priority, rationale)) = chosen {
                // Multi-turn debate for consequential comparisons: both
                // candidates already rated and among the top two (SPEC §7).
                let mut ranked: Vec<&(&ResearchItem, Option<Rating>)> = pool.iter().collect();
                ranked.sort_by(|a, b| rating_of(&b.1).total_cmp(&rating_of(&a.1)));
                let top: BTreeSet<&str> = ranked
                    .iter()
                    .take(2)
                    .map(|(it, _)| it.id.as_str())
                    .collect();
                let both_top =
                    top.contains(pool[i].0.id.as_str()) && top.contains(pool[j].0.id.as_str());
                if strategy == "pairwise"
                    && both_top
                    && played_of(&pool[i].1) >= 1
                    && played_of(&pool[j].1) >= 1
                {
                    strategy = "debate";
                }
                let mut inputs = vec![pool[i].0.id.0.clone(), pool[j].0.id.0.clone()];
                inputs.sort();
                if ledger.allows(Role::Ranking, strategy, &inputs) {
                    work.push(WorkItem::new(
                        Role::Ranking,
                        strategy,
                        inputs,
                        priority,
                        rationale,
                    ));
                }
            }
        }
    }

    // --- Proximity: re-cluster when the population changed ---
    if enabled(Role::Proximity) && candidates.len() >= 2 {
        let ids: BTreeSet<&str> = candidates.iter().map(|c| c.id.as_str()).collect();
        let covered: BTreeSet<&str> = clusters
            .iter()
            .flat_map(|c| c.item_ids.iter().map(|i| i.as_str()))
            .collect();
        if !ids.is_subset(&covered) {
            let inputs: Vec<String> = ids.iter().map(|s| s.to_string()).collect();
            if ledger.allows(Role::Proximity, "cluster", &inputs) {
                work.push(WorkItem::new(
                    Role::Proximity,
                    "cluster",
                    inputs,
                    weights.underexplored_cluster,
                    format!(
                        "{} candidate(s) are not yet clustered",
                        ids.len() - covered.len().min(ids.len())
                    ),
                ));
            }
        }
    }

    // --- Generation: exploration reserve, alternating strategies ---
    if enabled(Role::Generation) {
        let agent_generated = items
            .iter()
            .filter(|i| matches!(&i.author, Author::Agent { role, .. } if role == Role::Generation.as_str()))
            .count();
        if agent_generated < MAX_CANDIDATES && items.len() < MAX_CANDIDATES {
            let strategy = if all_reviews.len() >= 2 && iteration % 2 == 1 {
                "debate"
            } else {
                "literature"
            };
            let singleton_share = if clusters.is_empty() {
                0.0
            } else {
                clusters.iter().filter(|c| c.item_ids.len() == 1).count() as f64
                    / clusters.len() as f64
            };
            if ledger.allows(Role::Generation, strategy, &[]) {
                let mut w = WorkItem::new(
                    Role::Generation,
                    strategy,
                    vec![],
                    weights.generation * (1.0 + weights.exploration_reserve)
                        + weights.underexplored_cluster * singleton_share,
                    "exploration reserve: keep new directions reachable".to_string(),
                );
                w.exploratory = true;
                work.push(w);
            }
        }
    }

    // --- Evolution: feasibility children first, then one analogy over the field ---
    if enabled(Role::Evolution) {
        let reviewed: Vec<&ResearchItem> = candidates
            .iter()
            .copied()
            .filter(|c| !reviews_of(&c.id).is_empty())
            .collect();
        let without_child = reviewed
            .iter()
            .find(|c| !items.iter().any(|i| i.parent_ids.contains(&c.id)));
        if let Some(parent) = without_child {
            let inputs = vec![parent.id.0.clone()];
            if ledger.allows(Role::Evolution, "feasibility", &inputs) {
                work.push(WorkItem::new(
                    Role::Evolution,
                    "feasibility",
                    inputs,
                    weights.generation,
                    format!("{} is reviewed but has produced no child yet", parent.id),
                ));
            }
        } else if reviewed.len() >= 2 {
            let mut inputs: Vec<String> = reviewed.iter().take(3).map(|i| i.id.0.clone()).collect();
            inputs.sort();
            if ledger.allows(Role::Evolution, "analogy", &inputs) {
                work.push(WorkItem::new(
                    Role::Evolution,
                    "analogy",
                    inputs,
                    weights.generation * 0.9,
                    "every reviewed candidate has a child; seek one genuinely different \
                     mechanism by analogy"
                        .to_string(),
                ));
            }
        }
    }

    // --- Meta-review: feedback and overview as reviews accumulate ---
    if enabled(Role::MetaReview) {
        let feedback_revision = store.next_feedback_revision(run_id).await?;
        if all_reviews.len() >= 2
            && (feedback_revision as usize) <= all_reviews.len() / 2
            && ledger.allows(Role::MetaReview, "synthesize", &[])
        {
            work.push(WorkItem::new(
                Role::MetaReview,
                "synthesize",
                vec![],
                weights.unreviewed_item,
                format!(
                    "{} review(s) accumulated since feedback revision {feedback_revision}",
                    all_reviews.len()
                ),
            ));
        }
        if let Some(fb) = store.latest_feedback(run_id).await? {
            let inputs = vec![fb.id.0.clone()];
            if ledger.allows(Role::MetaReview, "overview", &inputs) {
                work.push(WorkItem::new(
                    Role::MetaReview,
                    "overview",
                    inputs,
                    weights.unreviewed_item - 1.0,
                    format!("research overview after feedback revision {}", fb.revision),
                ));
            }
        }
    }

    work.sort_by(|a, b| b.priority.total_cmp(&a.priority));
    work.truncate(limit);
    Ok(work)
}

/// Whether the run should stop, and why (SPEC §6).
pub async fn should_stop(
    _store: &Store,
    _run_id: &RunId,
    goal: &Goal,
    usage: &BudgetUsage,
    iterations: u32,
) -> Result<Option<StopCondition>> {
    if iterations >= goal.budget.max_iterations {
        return Ok(Some(StopCondition::RoundsCompleted));
    }

    // The output reserve is not available to ordinary work, so exhaustion is
    // measured against the working ceiling; the final deliverable then draws
    // on the reserve.
    let working_ceiling = goal
        .budget
        .max_model_calls
        .saturating_sub(goal.budget.reserve_calls_for_output);

    if usage.committed_calls() >= working_ceiling {
        return Ok(Some(StopCondition::BudgetExhausted));
    }

    // A batch with unchanged research counters is not evidence that work
    // is exhausted: acquisitions, retries, and prerequisite work can all
    // leave them unchanged. The scheduler stops only after checking both
    // pending work and fresh proposals, or when an explicit limit is hit.

    Ok(None)
}

/// Record a scheduling decision before dispatch (SPEC §5 Supervisor).
pub fn scheduling_decision(run_id: &RunId, work: &WorkItem, task_id: &TaskId) -> Decision {
    Decision {
        id: DecisionId::new(),
        schema_version: SCHEMA_VERSION,
        run_id: run_id.clone(),
        kind: DecisionKind::Scheduling,
        actor: Actor::Supervisor,
        reason: work.rationale.clone(),
        referenced: {
            let mut refs = work.input_refs.clone();
            refs.push(task_id.0.clone());
            refs
        },
        payload: serde_json::json!({
            "role": work.role.as_str(),
            "strategy": work.strategy,
            "priority": work.priority,
            "exploratory": work.exploratory,
            "payload": work.payload,
        }),
        created_at: OffsetDateTime::now_utc(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn goal(question: &str, deliverables: &[&str]) -> Goal {
        Goal {
            id: GoalId::new(),
            schema_version: SCHEMA_VERSION,
            run_id: RunId::from_raw("run_1"),
            revision: 0,
            question: question.into(),
            deliverables: deliverables.iter().map(|s| s.to_string()).collect(),
            inputs: vec![],
            scope: None,
            exclusions: vec![],
            known_facts: vec![],
            assumptions: vec![],
            rubric: Rubric::default(),
            permissions: Permissions::default(),
            budget: Budget::default(),
            profile: None,
            revision_reason: None,
            created_at: OffsetDateTime::UNIX_EPOCH,
        }
    }

    #[test]
    fn campaign_uses_the_full_role_set() {
        let plan = build_plan(&goal("find explanations for X", &[]), 0);
        for role in [
            Role::Generation,
            Role::Reflection,
            Role::Ranking,
            Role::Evolution,
            Role::Proximity,
        ] {
            assert!(plan.roles.contains(&role.as_str().to_string()));
        }
        assert!(
            !plan
                .stopping_conditions
                .contains(&StopCondition::ProgressStalled)
        );
        assert!(
            plan.stopping_conditions
                .contains(&StopCondition::RoundsCompleted)
        );
    }

    #[test]
    fn negative_weights_are_rejected() {
        let w = Weights {
            unreviewed_item: -1.0,
            ..Default::default()
        };
        assert!(w.validate().is_err());
        assert!(Weights::default().validate().is_ok());
    }

    #[tokio::test]
    async fn output_call_reserve_stops_campaign_as_budget_exhausted() {
        let store = Store::open_in_memory().await.unwrap();
        let mut g = goal("find explanations for X", &[]);
        g.budget.max_model_calls = 2;
        g.budget.reserve_calls_for_output = 1;
        let usage = BudgetUsage {
            model_calls: 1,
            ..Default::default()
        };

        let stop = should_stop(&store, &g.run_id, &g, &usage, 1).await.unwrap();

        assert_eq!(stop, Some(StopCondition::BudgetExhausted));
    }

    #[tokio::test]
    async fn completing_every_campaign_round_is_not_budget_exhaustion() {
        let store = Store::open_in_memory().await.unwrap();
        let mut g = goal("find explanations for X", &[]);
        g.budget.max_iterations = 10;
        g.budget.max_model_calls = 2;
        g.budget.reserve_calls_for_output = 1;
        let usage = BudgetUsage {
            model_calls: 1,
            ..Default::default()
        };

        let stop = should_stop(&store, &g.run_id, &g, &usage, g.budget.max_iterations)
            .await
            .unwrap();

        assert_eq!(
            stop.map(|condition| condition.as_str()),
            Some("rounds_completed")
        );
    }
}
