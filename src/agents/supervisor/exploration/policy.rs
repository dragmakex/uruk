//! The same bounded decision rule runs against live proposals and replay prefixes.
use super::{Action, tree::Observation};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Policy {
    pub bias: [i8; 10],
    pub refine: i8,
    pub depth: i8,
    pub gain: i8,
    pub anchor: i8,
    pub repeat: i8,
    pub cost: i8,
    pub failure: i8,
    pub serial: bool,
}

impl Default for Policy {
    fn default() -> Self {
        Self {
            bias: [5, 4, 3, 4, 4, 3, 3, 3, 3, 3],
            refine: 1,
            depth: -1,
            gain: 2,
            anchor: 1,
            repeat: -3,
            cost: -1,
            failure: -2,
            serial: false,
        }
    }
}

#[derive(Default, Clone, Copy)]
struct Branch {
    depth: i32,
    last: i32,
    gain: i32,
    anchor: i32,
    failures: i32,
}

#[derive(Default)]
pub(super) struct Prefix {
    leaves: BTreeMap<usize, Branch>,
    uses: [i32; 10],
    failures: [i32; 10],
}

impl Prefix {
    pub fn seed(&mut self, id: usize, observation: Observation) {
        let last = observation.score() / 100;
        if last > 0 {
            self.leaves.insert(
                id,
                Branch {
                    depth: 1,
                    last,
                    anchor: last,
                    ..Default::default()
                },
            );
        }
    }
    pub fn reveal(&mut self, id: usize, action: Action, observation: Observation) {
        self.uses[action.method] += 1;
        let parent = action
            .parent
            .and_then(|i| self.leaves.get(&i).copied())
            .unwrap_or_default();
        if observation.score() == 0 {
            self.failures[action.method] += 1;
            if let Some(branch) = action.parent.and_then(|i| self.leaves.get_mut(&i)) {
                branch.failures += 1;
            }
            return;
        }
        if let Some(p) = action.parent {
            self.leaves.remove(&p);
        }
        let last = observation.score() / 100;
        self.leaves.insert(
            id,
            Branch {
                depth: parent.depth + 1,
                last,
                gain: if parent.depth == 0 {
                    0
                } else {
                    last - parent.last
                },
                anchor: parent.anchor.max(last),
                failures: 0,
            },
        );
    }
}

impl Policy {
    fn score(&self, p: &Prefix, a: Action, copy: i32) -> Option<i32> {
        let m = a.method;
        let mut rank = i32::from(self.bias[m])
            + i32::from(self.repeat) * (p.uses[m] + copy).min(6)
            + i32::from(self.failure) * p.failures[m].min(4)
            + i32::from(self.cost) * (a.cost.saturating_sub(2).min(10) as i32);
        if let Some(parent) = a.parent {
            let b = p.leaves.get(&parent)?;
            rank += i32::from(self.refine)
                + i32::from(self.depth) * b.depth.min(8)
                + i32::from(self.anchor) * (b.anchor - 7)
                + i32::from(self.gain) * b.gain
                + i32::from(self.failure) * b.failures.min(4);
        }
        Some(rank)
    }

    /// Stable ties follow the offered order. One refinement per primary leaf;
    /// fresh generation trials are independent even with the same method.
    pub fn order(&self, p: &Prefix, actions: impl Iterator<Item = (usize, Action)>) -> Vec<usize> {
        let mut copies = [0; 10];
        let mut ranked = Vec::new();
        for (i, a) in actions {
            let copy = &mut copies[a.method];
            if let Some(score) = self.score(p, a, *copy) {
                ranked.push((score, i, a.parent));
            }
            if a.parent.is_none() {
                *copy += 1;
            }
        }
        ranked.sort_by_key(|r| std::cmp::Reverse(r.0));
        let mut used = BTreeSet::new();
        ranked
            .into_iter()
            .filter(|(_, _, parent)| parent.is_none_or(|id| used.insert(id)))
            .map(|(_, i, _)| i)
            .collect()
    }
}
