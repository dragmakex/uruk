//! Shared eligibility policy for scheduling and dispatching reproduction.
use crate::Result;
use crate::records::*;
use crate::store::Store;

/// Only a successful original experiment whose recorded result is linked as
/// support for the claim is eligible. A context link is insufficient.
pub async fn supported_targets(
    store: &Store,
    run_id: &RunId,
    experiment: &Experiment,
) -> Result<Vec<ItemId>> {
    if experiment.run_id != *run_id
        || experiment.external
        || experiment.reproduction.is_some()
        || !experiment
            .execution
            .as_ref()
            .is_some_and(ExecutionRecord::may_support_claims)
    {
        return Ok(vec![]);
    }
    let mut targets = Vec::new();
    for id in &experiment.target_claims {
        let item = store.get_item(id).await?;
        if item.run_id != *run_id
            || !matches!(store.get_disposition(id).await?, Disposition::Active)
        {
            continue;
        }
        // A recorded result of this very experiment must support the claim.
        // A context link or a different observation is insufficient.
        let links = store.list_evidence_links(id).await?;
        for evidence_id in &experiment.evidence_ids {
            let Ok(evidence) = store.get_evidence(evidence_id).await else {
                continue;
            };
            if evidence.run_id != *run_id || evidence.kind != EvidenceKind::ComputationalResult {
                continue;
            }
            if links.iter().any(|link| {
                link.item_id == *id
                    && &link.evidence_id == evidence_id
                    && link.relation == EvidenceRelation::Supports
            }) {
                targets.push(id.clone());
                break;
            }
        }
    }
    Ok(targets)
}
