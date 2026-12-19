//! Supervisor: plan, select the next useful work, and stop (SPEC §5, §6).
//!
//! Scheduling is Urukai policy; launching, waiting, retrying, and cancellation
//! belong to the runtime. Every selection and its rationale is persisted
//! before dispatch.

use crate::Result;
use crate::records::*;
use crate::store::{BudgetUsage, Store};
use time::OffsetDateTime;

mod exploration;
pub(crate) mod selection;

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
        ];
        for (name, value) in all {
            if value < 0.0 || !value.is_finite() {
                return Err(crate::Error::validation(format!(
                    "scheduling weight {name} must be non-negative and finite, got {value}"
                )));
            }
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
    pub(crate) fn model_calls(&self, goal: &Goal) -> Result<u32> {
        // Reserve every call this task can make before admission, rather
        // than discovering a multi-pair proximity task is unaffordable midway.
        let calls = match (self.role, self.strategy.as_str()) {
            (Role::Tool, _) | (Role::Search, "acquire") => 0,
            (Role::Proximity, "cluster") => {
                let bound = if self.input_refs.is_empty() {
                    6
                } else {
                    let n = self.input_refs.len();
                    n.saturating_mul(n.saturating_sub(1))
                        .saturating_div(2)
                        .min(6) as u32
                };
                match self
                    .payload
                    .as_ref()
                    .and_then(|payload| payload.get("model_calls"))
                {
                    Some(value) => value
                        .as_u64()
                        .and_then(|n| u32::try_from(n).ok())
                        .filter(|n| *n <= bound)
                        .ok_or_else(|| {
                            crate::Error::validation(format!(
                                "proximity model_calls must be an integer from 0 to {bound}"
                            ))
                        })?,
                    None => bound,
                }
            }
            (_, "debate") => goal.budget.max_debate_turns.clamp(1, 10),
            _ => 1,
        };

        Ok(calls)
    }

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

/// Select safe research work using seeded, outcome-informed weighted sampling.
/// Tool requests are retained independently of the model selection limit.
pub async fn select_work(
    store: &Store,
    run_id: &RunId,
    goal: &Goal,
    plan: &Plan,
    weights: &Weights,
    limit: usize,
    iteration: u32,
) -> Result<Vec<WorkItem>> {
    selection::select(
        store,
        run_id,
        goal,
        plan,
        weights,
        limit,
        iteration,
        u64::MAX,
    )
    .await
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
