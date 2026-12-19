//! Projection of immutable task/item/review facts. Never copy text into the policy.
use super::{Action, strategy};
use crate::records::*;
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Serialize)]
pub(super) struct World {
    pub run: RunId,
    pub question_hash: ContentHash,
    pub nodes: Vec<Node>,
}

#[derive(Clone, Serialize)]
pub(super) struct Node {
    pub task: TaskId,
    pub item: Option<ItemId>,
    pub action: Action,
    pub context: Vec<usize>,
    pub observation: Observation,
    // Later invalidation is a reward veto, never an input to a prefix decision.
    pub reward: i32,
}

#[derive(Clone, Copy, Serialize)]
pub(super) enum Observation {
    Failed,
    Unscreened,
    Rejected,
    Passed(i32),
}

impl Observation {
    pub fn score(self) -> i32 {
        match self {
            Self::Passed(n) => n,
            _ => 0,
        }
    }
}

// A fixed proxy; not review scores or end-of-run Elo (both would leak future work).
pub(super) fn evaluate(item: &ResearchItem, reviews: &[Review]) -> (Observation, i32) {
    let mut matched = reviews.iter().filter(|r| {
        r.item_id == item.id && r.item_hash == item.content_hash && r.run_id == item.run_id
    });
    let Some(initial) = matched
        .clone()
        .find(|r| r.strategy == ReviewStrategy::Initial && r.verdict.is_some())
    else {
        return (Observation::Unscreened, 0);
    };
    if !initial.passes_initial() {
        return (Observation::Rejected, 0);
    }
    let quality = 600
        + 200 * i32::from(!item.source_ids.is_empty())
        + 100 * i32::from(initial.objections.is_empty())
        + 100 * i32::from(initial.unknowns.is_empty());
    (
        Observation::Passed(quality),
        if matched.any(Review::invalidates) {
            0
        } else {
            quality
        },
    )
}

/// The first input is primary. Additional combination/expansion context must
/// also have been revealed. Supplied material belongs to the initial workspace.
pub(super) fn project(tasks: &[Task], items: &[ResearchItem], reviews: &[Review]) -> Vec<Node> {
    let by_task: BTreeMap<_, _> = items
        .iter()
        .filter(|i| i.kind.is_rankable())
        .filter_map(|i| Some((i.produced_by.as_ref()?, i)))
        .collect();
    let supplied: std::collections::BTreeSet<_> = items
        .iter()
        .filter(|i| i.produced_by.is_none())
        .map(|i| i.id.as_str())
        .collect();
    let mut index = BTreeMap::new();
    let mut nodes = Vec::new();
    for t in tasks {
        let Some(method) = strategy(t.role, &t.strategy) else {
            continue;
        };
        if !matches!(t.state, TaskState::Completed | TaskState::Failed) || t.attempts == 0 {
            continue;
        }
        let item = by_task
            .get(&t.id)
            .copied()
            .filter(|i| i.run_id == t.run_id && t.state == TaskState::Completed);
        let inputs: Vec<_> = if t.role == Role::Evolution {
            if t.input_refs.is_empty()
                || item.is_some_and(|i| {
                    !i.parent_ids
                        .iter()
                        .map(ItemId::as_str)
                        .eq(t.input_refs.iter().map(String::as_str))
                })
            {
                continue;
            }
            t.input_refs.iter().map(String::as_str).collect()
        } else {
            item.into_iter()
                .flat_map(|i| i.parent_ids.iter().map(ItemId::as_str))
                .collect()
        };
        let Some(mut context) = inputs
            .iter()
            .filter(|id| !supplied.contains(**id))
            .map(|id| index.get(id).copied())
            .collect::<Option<Vec<usize>>>()
        else {
            continue;
        };
        let parent = if t.role == Role::Evolution && !supplied.contains(inputs[0]) {
            Some(context.remove(0))
        } else {
            None
        };
        let (observation, reward) = item.map_or((Observation::Failed, 0), |i| evaluate(i, reviews));
        if let Some(i) = item {
            index.insert(i.id.as_str(), nodes.len());
        }
        nodes.push(Node {
            task: t.id.clone(),
            item: item.map(|i| i.id.clone()),
            action: Action {
                method,
                parent,
                cost: t.reservation.model_calls.max(1).saturating_add(1),
            },
            context,
            observation,
            reward,
        });
    }
    nodes
}
