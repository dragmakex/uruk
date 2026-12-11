//! Reviews and the Reflection strategies (SPEC §5, §15.4).

use super::evidence::EvidenceLink;
use super::ids::*;
use serde::{Deserialize, Serialize};
use time::OffsetDateTime;

/// Reflection strategies from the paper (SPEC §5 Reflection table).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReviewStrategy {
    /// Cheap goal-alignment, correctness, novelty, feasibility, safety screen.
    Initial,
    /// Source-grounded review including prior work and conflicting evidence.
    Full,
    /// Decompose and independently check assumptions.
    DeepVerification,
    /// Does the proposal explain existing observations better than alternatives?
    Observation,
    /// Walk the mechanism; identify failure modes without claiming execution.
    Simulation,
    /// Revisit using accumulated evidence and comparison patterns.
    Recurrent,
    /// A review supplied by the researcher, accepted with attribution
    /// (SPEC §5). Not a paper strategy.
    Researcher,
}

impl ReviewStrategy {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Initial => "initial",
            Self::Full => "full",
            Self::DeepVerification => "deep_verification",
            Self::Observation => "observation",
            Self::Simulation => "simulation",
            Self::Recurrent => "recurrent",
            Self::Researcher => "researcher",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        Some(match s {
            "initial" => Self::Initial,
            "full" => Self::Full,
            "deep_verification" => Self::DeepVerification,
            "observation" => Self::Observation,
            "simulation" => Self::Simulation,
            "recurrent" => Self::Recurrent,
            "researcher" => Self::Researcher,
            _ => return None,
        })
    }

    /// Whether this strategy requires retrieved or supplied sources.
    pub fn requires_sources(self) -> bool {
        matches!(self, Self::Full | Self::Observation)
    }
}

/// One observation extracted from an article, with its location (SPEC §15.4).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ObservationNote {
    pub source_id: SourceId,
    /// Required locator: SPEC §15.4 adaptation demands one per observation.
    pub locator: super::source::Locator,
    pub observation: String,
    /// Whether the cause is already established in the literature.
    pub cause_established: bool,
    /// Would we see this observation if the hypothesis were true?
    pub consistent_with_hypothesis: bool,
    /// Would we see it anyway, hypothesis or not? If so, it is neutral.
    pub expected_regardless: bool,
    pub alternative_explanations: Vec<String>,
}

/// Explicit screening or verification outcome. Historical reviews may omit it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReviewVerdict {
    Pass,
    Reject,
    Uncertain,
}

/// A defect found by deep verification, classified by severity (SPEC §5).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Objection {
    pub description: String,
    /// A fatal premise invalidates the item; a repairable detail does not.
    pub fatal: bool,
    /// Whether this objection identifies a failure of a central premise,
    /// rather than a repairable implementation detail.
    #[serde(default)]
    pub fundamental: bool,
    /// Why repairing the failure would require abandoning the central claim.
    #[serde(default)]
    pub rationale: Option<String>,
    /// Which assumption or sub-assumption it targets.
    pub targets: Option<String>,
    /// A bounded action that would resolve it.
    pub suggested_check: Option<String>,
}

impl Objection {
    pub fn is_fundamental_failure(&self) -> bool {
        self.fatal
            && self.fundamental
            && !self.description.trim().is_empty()
            && self
                .targets
                .as_deref()
                .is_some_and(|s| !s.trim().is_empty())
            && self
                .rationale
                .as_deref()
                .is_some_and(|s| !s.trim().is_empty())
    }
}

/// A review of one item version (SPEC §4.2 `Review`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Review {
    pub id: ReviewId,
    pub schema_version: u32,
    pub run_id: RunId,
    /// The exact immutable item version reviewed.
    pub item_id: ItemId,
    /// Hash of the reviewed content, so a stale review is detectable.
    pub item_hash: ContentHash,
    pub strategy: ReviewStrategy,
    /// Missing historical verdicts are unknown, never an implicit pass.
    #[serde(default)]
    pub verdict: Option<ReviewVerdict>,
    /// Narrative assessment.
    pub assessment_text: String,
    /// Evidence the reviewer considered, with per-claim relations.
    pub evidence: Vec<EvidenceLink>,
    pub objections: Vec<Objection>,
    /// Issues the review could not resolve.
    pub unknowns: Vec<String>,
    /// Bounded follow-up actions.
    pub next_actions: Vec<String>,
    /// Computational checks the reviewer asked for, as structured requests
    /// the Supervisor may turn into approved `Tool` tasks (SPEC §5).
    #[serde(default)]
    pub execution_requests: Vec<serde_json::Value>,
    /// Observation-strategy output (SPEC §15.4). Empty set is allowed.
    pub observations: Vec<ObservationNote>,
    /// Numeric score, when the strategy produces one.
    ///
    /// SPEC §7 step 2: withheld from pairwise judges because scores are not
    /// comparable across reviews. Persisted, never forwarded to Ranking.
    pub score: Option<f32>,
    /// Who performed the review; researcher reviews are attributed.
    pub author: super::item::Author,
    pub produced_by: Option<TaskId>,
    #[serde(with = "time::serde::rfc3339")]
    pub created_at: OffsetDateTime,
}

impl Review {
    /// Only an explicit, internally consistent initial pass admits later work.
    pub fn passes_initial(&self) -> bool {
        self.strategy == ReviewStrategy::Initial
            && self.verdict == Some(ReviewVerdict::Pass)
            && !self.objections.iter().any(|o| o.fatal)
    }

    /// Screening rejection or a justified fatal fundamental verification failure.
    pub fn invalidates(&self) -> bool {
        self.verdict == Some(ReviewVerdict::Reject)
            && (self.strategy == ReviewStrategy::Initial
                || (self.strategy == ReviewStrategy::DeepVerification
                    && self
                        .objections
                        .iter()
                        .any(Objection::is_fundamental_failure)))
    }

    /// The score-free view supplied to a pairwise or debate judge (SPEC §7).
    ///
    /// Retains evidence and substantive criticism; drops the numeric score.
    pub fn judge_view(&self) -> JudgeReviewView {
        JudgeReviewView {
            strategy: self.strategy,
            assessment_text: self.assessment_text.clone(),
            objections: self
                .objections
                .iter()
                .map(|o| o.description.clone())
                .collect(),
            unknowns: self.unknowns.clone(),
            evidence_count: self.evidence.len(),
        }
    }
}

/// A review as presented to a tournament judge: substance without scores.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JudgeReviewView {
    pub strategy: ReviewStrategy,
    pub assessment_text: String,
    pub objections: Vec<String>,
    pub unknowns: Vec<String>,
    pub evidence_count: usize,
}
