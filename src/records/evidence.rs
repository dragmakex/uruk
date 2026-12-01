//! Evidence, epistemic assessment, and workflow disposition (SPEC §4.3).

use super::ids::*;
use serde::{Deserialize, Serialize};
use time::OffsetDateTime;

/// Where an evidence item came from.
///
/// SPEC §4.3 requires these be distinguishable: an LLM simulation review is
/// reasoning, *not* an executed simulation.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EvidenceKind {
    /// Retrieved from literature (a paper, page, database record).
    RetrievedLiterature,
    /// Supplied by the researcher as an observation.
    SuppliedObservation,
    /// Produced by a computation Urukai actually executed.
    ComputationalResult,
    /// An experimental result performed outside Urukai and imported.
    ExternalExperiment,
    /// Output of a formal checker or proof tool.
    FormalVerification,
    /// A human's assessment, attributed.
    HumanAssessment,
    /// An agent's critique. Reasoning, not an empirical observation.
    AgentCritique,
}

impl EvidenceKind {
    /// Whether this kind can, on its own, justify `Supported` or `Refuted`.
    ///
    /// SPEC §4.3: "Supported and Refuted require claim-relevant evidence
    /// beyond agent opinion."
    pub fn is_empirical(self) -> bool {
        !matches!(self, Self::AgentCritique)
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::RetrievedLiterature => "retrieved_literature",
            Self::SuppliedObservation => "supplied_observation",
            Self::ComputationalResult => "computational_result",
            Self::ExternalExperiment => "external_experiment",
            Self::FormalVerification => "formal_verification",
            Self::HumanAssessment => "human_assessment",
            Self::AgentCritique => "agent_critique",
        }
    }
}

/// How one evidence item bears on one specific claim (SPEC §4.3).
///
/// An evidence item may support one claim while contradicting another, so this
/// lives on the link, never on the evidence itself.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EvidenceRelation {
    Supports,
    Contradicts,
    Inconclusive,
    Context,
}

impl EvidenceRelation {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Supports => "supports",
            Self::Contradicts => "contradicts",
            Self::Inconclusive => "inconclusive",
            Self::Context => "context",
        }
    }
}

/// A link from an evidence item to the specific claim it bears on.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EvidenceLink {
    pub evidence_id: EvidenceId,
    /// The item version this evidence bears on. Immutable target (SPEC §4.2).
    pub item_id: ItemId,
    /// The specific claim within that item, quoted or located.
    pub claim: String,
    pub relation: EvidenceRelation,
    /// Why this relation holds.
    pub justification: String,
    /// Scope limits: what this evidence does *not* establish.
    pub limits: Option<String>,
}

/// An observation or result, with provenance (SPEC §4.2 `Evidence`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Evidence {
    pub id: EvidenceId,
    pub schema_version: u32,
    pub run_id: RunId,
    pub kind: EvidenceKind,
    /// What was observed or produced.
    pub content: String,
    /// How it was obtained (method, protocol, query).
    pub method: String,
    /// Input identities: source IDs, dataset hashes, code revisions.
    pub inputs: Vec<String>,
    /// Sources this evidence derives from, when applicable.
    pub source_ids: Vec<SourceId>,
    /// Artifacts holding raw output (logs, data, figures).
    pub artifact_ids: Vec<ArtifactId>,
    /// Known limitations of this evidence.
    pub limitations: Option<String>,
    /// The task that produced it.
    pub produced_by: Option<TaskId>,
    #[serde(with = "time::serde::rfc3339")]
    pub created_at: OffsetDateTime,
}

/// Workflow disposition, kept separate from the evidence record (SPEC §4.3).
///
/// "A blocked tool says nothing about whether a claim is true."
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", tag = "state", content = "of")]
pub enum Disposition {
    Active,
    Blocked,
    Archived,
    /// Marked a duplicate of a representative item; provenance is preserved.
    Duplicate(ItemId),
}

impl Disposition {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Active => "active",
            Self::Blocked => "blocked",
            Self::Archived => "archived",
            Self::Duplicate(_) => "duplicate",
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item() -> ItemId {
        ItemId::from_raw("item_x")
    }

    fn link(relation: EvidenceRelation) -> EvidenceLink {
        EvidenceLink {
            evidence_id: EvidenceId::new(),
            item_id: item(),
            claim: "the claim".into(),
            relation,
            justification: "because".into(),
            limits: None,
        }
    }
}
