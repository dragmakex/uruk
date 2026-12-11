//! Evolution: create children, never edit a ranked parent (SPEC §5).
//!
//! "Children state what changed, why, and which assumptions/evidence were
//! inherited or rejected. They require their own review; they do not inherit a
//! parent's support or rating."

use super::context::AgentContext;
use super::generation::build_item;
use super::outputs::{self, EvolvedHypothesis};
use super::reflection::render_item;
use crate::prompts::ids;
use crate::records::*;
use crate::{Error, Result};

/// A child item plus the cost of producing it.
#[derive(Debug, Clone)]
pub struct Evolved {
    pub child: ResearchItem,
    pub cost: CostActual,
    /// A test whose outcome differs between parent and child.
    pub discriminating_test: String,
    pub remaining_limitations: String,
}

/// Which evolution strategy to apply.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EvolutionStrategy {
    /// Improve practical implementability (2025 Fig. A.6).
    Feasibility,
    /// Transfer a principle by analogy into a new mechanism (2025 Fig. A.7).
    Analogy,
    Grounding,
    Combination,
    Simplification,
    Divergent,
}

impl EvolutionStrategy {
    pub fn parse(strategy: &str) -> Result<Self> {
        match strategy {
            "feasibility" => Ok(Self::Feasibility),
            "analogy" => Ok(Self::Analogy),
            "grounding" => Ok(Self::Grounding),
            "combination" => Ok(Self::Combination),
            "simplification" => Ok(Self::Simplification),
            "divergent" => Ok(Self::Divergent),
            _ => Err(Error::validation(format!(
                "unknown evolution strategy {strategy:?}"
            ))),
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Feasibility => "feasibility",
            Self::Analogy => "analogy",
            Self::Grounding => "grounding",
            Self::Combination => "combination",
            Self::Simplification => "simplification",
            Self::Divergent => "divergent",
        }
    }

    fn template(self) -> &'static str {
        match self {
            Self::Feasibility => ids::EVOLUTION_FEASIBILITY,
            Self::Analogy => ids::EVOLUTION_ANALOGY,
            Self::Grounding => ids::EVOLUTION_GROUNDING,
            Self::Combination => ids::EVOLUTION_COMBINATION,
            Self::Simplification => ids::EVOLUTION_SIMPLIFICATION,
            Self::Divergent => ids::EVOLUTION_DIVERGENT,
        }
    }
}

/// Improve an item's feasibility, producing a linked child (2025 Fig. A.6).
pub async fn improve_feasibility(
    ctx: &AgentContext,
    parent: &ResearchItem,
    task_id: Option<TaskId>,
) -> Result<Evolved> {
    evolve(
        ctx,
        std::slice::from_ref(parent),
        EvolutionStrategy::Feasibility,
        task_id,
    )
    .await
}

/// Produce one new candidate by analogy from several inspirations (Fig. A.7).
pub async fn through_analogy(
    ctx: &AgentContext,
    inspirations: &[ResearchItem],
    task_id: Option<TaskId>,
) -> Result<Evolved> {
    evolve(ctx, inspirations, EvolutionStrategy::Analogy, task_id).await
}

/// Produce an independently reviewable child retaining every supplied parent.
pub async fn evolve(
    ctx: &AgentContext,
    parents: &[ResearchItem],
    strategy: EvolutionStrategy,
    task_id: Option<TaskId>,
) -> Result<Evolved> {
    if parents.is_empty() || (strategy == EvolutionStrategy::Combination && parents.len() < 2) {
        return Err(Error::validation(
            "evolution needs parents; combination needs at least two",
        ));
    }
    let mut rendered = String::new();
    let mut reviews = String::new();
    let mut query = ctx.goal.question.clone();
    for parent in parents {
        rendered.push_str(&format!(
            "\n\n--- Parent {} ---\n{}",
            parent.id,
            render_item(parent)
        ));
        reviews.push_str(&format!(
            "\nParent {}:\n{}",
            parent.id,
            render_reviews(ctx, parent).await?
        ));
        query.push_str(&format!("\n{}\n{}", parent.title, parent.content));
    }
    // Parent prerequisites acquire hypothesis-targeted search data. This query
    // selects relevant passages from that data without performing new retrieval.
    let grounding = ctx.grounding_input(&query, 8).await?;
    let template = strategy.template();
    let mut bindings = ctx
        .base_bindings_for(template)
        .set("articles_with_reasoning", &grounding.text);
    let constraints = render_constraints(ctx);
    for (key, value) in [
        ("hypothesis", rendered.as_str()),
        ("hypotheses", rendered.as_str()),
        ("reviews", reviews.as_str()),
        ("constraints", constraints.as_str()),
    ] {
        if ctx.template_uses(template, key) {
            bindings = bindings.set(key, value);
        }
    }
    let completion = ctx.call(template, bindings).await?;
    let evolved: EvolvedHypothesis = outputs::parse(&completion.text)?;
    evolved.validate()?;
    grounding.validate(
        evolved
            .hypothesis
            .grounding
            .iter()
            .map(|g| g.source_id.as_str()),
    )?;
    if evolved.discriminating_test.trim().is_empty()
        && evolved.discriminating_prediction.trim().is_empty()
    {
        return Err(Error::validation(
            "evolved item requires a discriminating test or prediction",
        ));
    }
    let mut result = finish(
        ctx,
        evolved,
        parents.iter().map(|parent| parent.id.clone()).collect(),
        strategy,
        completion.cost,
        task_id,
    )?;
    result.child.author = Author::Agent {
        role: Role::Evolution.as_str().to_string(),
        strategy: strategy.as_str().to_string(),
    };
    Ok(result)
}

fn finish(
    ctx: &AgentContext,
    evolved: EvolvedHypothesis,
    parents: Vec<ItemId>,
    strategy: EvolutionStrategy,
    cost: CostActual,
    task_id: Option<TaskId>,
) -> Result<Evolved> {
    let discriminating_test = if evolved.discriminating_test.trim().is_empty() {
        evolved.discriminating_prediction.clone()
    } else {
        evolved.discriminating_test.clone()
    };
    let mut derivation = evolved.derivation();
    if !evolved.borrowed_vs_new_evidence.trim().is_empty() {
        derivation.push_str(&format!(
            "\nEvidence provenance: {}",
            evolved.borrowed_vs_new_evidence
        ));
    }
    derivation.push_str(&format!("\nDiscriminating test: {discriminating_test}"));
    if !evolved.remaining_limitations.trim().is_empty() {
        derivation.push_str(&format!(
            "\nRemaining limitations: {}",
            evolved.remaining_limitations
        ));
    }
    let child = build_item(
        ctx,
        &evolved.hypothesis,
        parents,
        Some(derivation),
        strategy.as_str(),
        task_id,
    );

    // A child starts unrated and unreviewed. Nothing here copies the parent's
    // assessment, rating, or evidence links (SPEC §5).

    Ok(Evolved {
        child,
        cost,
        discriminating_test,
        remaining_limitations: evolved.remaining_limitations,
    })
}

async fn render_reviews(ctx: &AgentContext, item: &ResearchItem) -> Result<String> {
    let reviews = ctx.store.list_reviews_for_item(&item.id).await?;
    if reviews.is_empty() {
        return Ok("(no reviews yet for this item)".to_string());
    }
    let mut out = String::new();
    for r in &reviews {
        out.push_str(&format!(
            "[{}] {}\n",
            r.strategy.as_str(),
            r.assessment_text
        ));
        for o in &r.objections {
            out.push_str(&format!(
                "- objection{}: {}\n",
                if o.fatal { " (fatal)" } else { "" },
                o.description
            ));
        }
        out.push('\n');
    }
    Ok(out)
}

fn render_constraints(ctx: &AgentContext) -> String {
    let mut parts = Vec::new();

    if !ctx.plan.rubric.constraints.is_empty() {
        parts.push(ctx.plan.rubric.constraints.join("; "));
    }

    // State the actual execution envelope, so "contemporary technology" is not
    // read as a licence to assume capabilities this run does not have.
    let p = &ctx.permissions;
    parts.push(format!(
        "Execution available: {}. Network retrieval: {}. Approved tools: {}.",
        if p.execute { "yes" } else { "no" },
        if p.network { "yes" } else { "no" },
        if p.allowed_tools.is_empty() {
            "none".to_string()
        } else {
            p.allowed_tools.join(", ")
        }
    ));

    let b = &ctx.goal.budget;
    parts.push(format!(
        "Remaining budget envelope: at most {} model calls for the whole run.",
        b.max_model_calls
    ));

    parts.join("\n")
}
