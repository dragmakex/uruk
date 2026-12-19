//! Fixed-budget, prefix-only simulation. The simulator owns the hidden nodes;
//! the decision rule receives no world, scores, or child counts.
use super::{
    policy::{Policy, Prefix},
    tree::World,
};
use serde::Serialize;
use std::collections::BTreeSet;

#[derive(Default, Serialize, Debug, PartialEq)]
pub(super) struct Trace {
    calls: u32,
    batches: Vec<Vec<usize>>,
    best: i32,
    value: i32,
}

fn rollout(policy: Policy, world: &World, cap: u32, width: usize, rounds: usize) -> Trace {
    let mut trace = Trace::default();
    let mut prefix = Prefix::default();
    let mut seen = BTreeSet::new();
    for _ in 0..rounds {
        // Expose only legal action keys. FIFO for repeated draws of a method.
        let mut offered = BTreeSet::new();
        let actions = world.nodes.iter().enumerate().filter_map(|(i, node)| {
            let a = node.action;
            (!seen.contains(&i)
                && a.parent.is_none_or(|p| seen.contains(&p))
                && node.context.iter().all(|p| seen.contains(p))
                && offered.insert((a.parent, a.method))
                && a.cost <= cap - trace.calls)
                .then_some((i, a))
        });
        let mut batch = Vec::new();
        for i in policy.order(&prefix, actions) {
            let cost = world.nodes[i].action.cost;
            if cost > cap - trace.calls {
                continue;
            }
            trace.calls += cost;
            batch.push(i);
            if policy.serial || batch.len() == width {
                break;
            }
        }
        if batch.is_empty() {
            break;
        }
        for &i in &batch {
            let node = &world.nodes[i];
            seen.insert(i);
            prefix.reveal(i, node.action, node.observation);
            trace.best = trace.best.max(node.reward);
        }
        trace.batches.push(batch);
    }
    let n = seen.len() as i32;
    trace.value = trace.best - 8 * n + 4 * n / (trace.batches.len().max(1) as i32);
    trace
}

#[derive(Serialize)]
pub(super) struct Evaluation {
    pub policy: Policy,
    parent: Option<usize>,
    traces: Vec<[Trace; 3]>,
    pub value: i32,
    pub quality: i32,
}

impl Evaluation {
    pub fn run(policy: Policy, worlds: &[World], parent: Option<usize>) -> Self {
        let traces: Vec<_> = worlds
            .iter()
            .map(|world| {
                [
                    rollout(policy, world, 2, 1, 1),
                    rollout(policy, world, 6, 2, 3),
                    rollout(policy, world, 12, 3, 6),
                ]
            })
            .collect();
        let value = traces.iter().flatten().map(|t| t.value).sum();
        let quality = traces.iter().flatten().map(|t| t.best).sum();
        Self {
            policy,
            parent,
            traces,
            value,
            quality,
        }
    }

    pub fn improves(&self, other: &Self) -> bool {
        self.value > other.value && self.quality >= other.quality && self.quality > 0
    }

    /// Use realized marginal improvements and failures along the incumbent's
    /// trajectories to propose a joint update before local coordinate search.
    fn credit_update(&self, worlds: &[World]) -> Policy {
        let mut credit = [0i32; 10];
        let mut trials = [0i32; 10];
        for (world, traces) in worlds.iter().zip(&self.traces) {
            for trace in traces {
                let mut best = 0;
                for batch in &trace.batches {
                    for &i in batch {
                        let node = &world.nodes[i];
                        let m = node.action.method;
                        trials[m] += 1;
                        credit[m] += if node.reward == 0 {
                            -5
                        } else if node.reward > best {
                            3
                        } else {
                            -1
                        };
                    }
                    for &i in batch {
                        best = best.max(world.nodes[i].reward);
                    }
                }
            }
        }
        let mut next = self.policy;
        for (i, bias) in next.bias.iter_mut().enumerate() {
            *bias = bias
                .saturating_add((credit[i] / trials[i].max(1)) as i8)
                .clamp(-24, 24);
        }
        next
    }
}

/// The developer is deterministic, not model-written executable code. Every
/// accepted mutation becomes the starting point for subsequent revisions.
pub(super) fn develop(incumbent: Policy, training: &[World]) -> (Vec<Evaluation>, usize) {
    let mut trials = vec![Evaluation::run(incumbent, training, None)];
    let mut best = 0;
    for step in [6i8, 2] {
        for axis in 0..19 {
            for delta in [step, -step] {
                let mut p = trials[best].policy;
                match axis {
                    0 => p = trials[best].credit_update(training),
                    1..=17 => {
                        let weight = match axis {
                            1..=10 => &mut p.bias[axis - 1],
                            11 => &mut p.refine,
                            12 => &mut p.depth,
                            13 => &mut p.gain,
                            14 => &mut p.anchor,
                            15 => &mut p.repeat,
                            16 => &mut p.cost,
                            _ => &mut p.failure,
                        };
                        *weight = weight.saturating_add(delta).clamp(-24, 24);
                    }
                    _ => p.serial = !p.serial,
                }
                if trials.iter().any(|e| e.policy == p) {
                    continue;
                }
                let trial = Evaluation::run(p, training, Some(best));
                if trial.improves(&trials[best]) {
                    best = trials.len();
                }
                trials.push(trial);
            }
        }
    }
    (trials, best)
}

#[cfg(test)]
mod tests {
    use super::super::{
        Action,
        tree::{Node, Observation},
    };
    use super::*;
    use crate::records::*;

    fn node(method: usize, parent: Option<usize>, score: i32) -> Node {
        Node {
            task: TaskId::new(),
            item: Some(ItemId::new()),
            action: Action {
                method,
                parent,
                cost: 2,
            },
            context: vec![],
            observation: if score == 0 {
                Observation::Rejected
            } else {
                Observation::Passed(score)
            },
            reward: score,
        }
    }
    fn world(nodes: Vec<Node>) -> World {
        World {
            run: RunId::new(),
            question_hash: ContentHash::of_str("fixture"),
            nodes,
        }
    }

    #[test]
    fn hidden_outcomes_cannot_change_a_prefix_and_repeated_roots_are_fifo() {
        let mut w = world(vec![
            node(0, None, 700),
            node(0, None, 800),
            node(4, Some(0), 1000),
        ]);
        let policy = Policy::default();
        let first = rollout(policy, &w, 2, 3, 3);
        assert_eq!(first.batches, vec![vec![0]]);
        let trace = rollout(policy, &w, 6, 3, 3);
        assert_eq!(trace.batches, vec![vec![0], vec![2, 1]]);
        assert_eq!((trace.best, trace.calls, trace.value), (1000, 6, 982));
        w.nodes[2] = node(4, Some(0), 0);
        w.nodes[1] = node(0, None, 0);
        assert_eq!(rollout(policy, &w, 2, 3, 3), first);
        let changed = rollout(policy, &w, 6, 3, 3);
        assert_eq!(changed.batches, trace.batches);
        assert_eq!(changed.best, 700);
    }

    #[test]
    fn rejected_children_do_not_unlock_descendants_or_destroy_a_good_anchor() {
        let mut w = world(vec![
            node(0, None, 700),
            node(4, Some(0), 0),
            node(4, Some(1), 1000),
            node(5, Some(0), 800),
            node(2, None, 1000),
        ]);
        w.nodes[4].action.cost = 6;
        let trace = rollout(Policy::default(), &w, 6, 2, 3);
        assert_eq!(trace.batches, vec![vec![0], vec![1], vec![3]]);
        assert_eq!((trace.calls, trace.best), (6, 800));
    }

    #[test]
    fn combination_waits_for_both_parents_and_all_revisions_have_the_same_caps() {
        let mut w = world(vec![
            node(0, None, 700),
            node(1, None, 700),
            node(7, Some(0), 1000),
            node(2, None, 900),
        ]);
        w.nodes[2].context.push(1);
        w.nodes[3].action.cost = 5;
        let (trials, _) = develop(Policy::default(), &[w]);
        for (index, e) in trials.iter().enumerate() {
            assert!(e.parent.is_none_or(|i| i < index));
            for (trace, (cap, width, rounds)) in
                e.traces[0].iter().zip([(2, 1, 1), (6, 2, 3), (12, 3, 6)])
            {
                assert!(trace.calls <= cap && trace.batches.len() <= rounds);
                let mut seen = BTreeSet::new();
                for batch in &trace.batches {
                    assert!(batch.len() <= width);
                    if batch.contains(&2) {
                        assert!(seen.contains(&0) && seen.contains(&1));
                    }
                    for &i in batch {
                        assert!(seen.insert(i));
                    }
                }
                assert_eq!(
                    trace.calls,
                    seen.iter()
                        .map(|&i| if i == 3 { 5u32 } else { 2 })
                        .sum::<u32>()
                );
            }
        }
    }

    #[test]
    fn holdout_vetoes_overfit_without_changing_training_or_reusing_questions() {
        use super::super::{Head, Pin, SCHEMA};
        let mut worlds = Vec::new();
        for i in 0..4 {
            let mut w = world(vec![node(0, None, 0), node(1, None, 800)]);
            w.question_hash = ContentHash::of_str(&i.to_string());
            worlds.push(w);
        }
        let mut pin = Pin {
            head: Head {
                schema: SCHEMA.into(),
                active: Policy::default(),
                rollback: None,
                evaluated: BTreeSet::new(),
            },
            previous_run: None,
            decision: "insufficient_history",
            worlds,
            holdout_count: 0,
            training: vec![],
            finalist: None,
            holdout: vec![],
            recovery: vec![],
        };
        let (expected, winner) = develop(Policy::default(), &pin.worlds[2..]);
        for w in &mut pin.worlds[..2] {
            w.nodes = vec![node(0, None, 900), node(1, None, 0)];
        }
        pin.learn();
        assert_ne!(winner, 0);
        assert_eq!(pin.finalist, Some(winner));
        assert_eq!(
            serde_json::to_value(expected).unwrap(),
            serde_json::to_value(&pin.training).unwrap()
        );
        assert_eq!(pin.decision, "retain");
        assert_eq!(pin.head.active, Policy::default());
        pin.training.clear();
        pin.learn();
        assert!(pin.training.is_empty());
    }
}
