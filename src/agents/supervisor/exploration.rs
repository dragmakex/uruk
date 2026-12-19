//! Project-local, fixed-per-run Dream-RSI policy. See docs/DREAM.md.
mod policy;
mod replay;
mod tree;

use super::WorkItem;
use crate::{Error, Result, records::*, store::Store};
use policy::{Policy, Prefix};
use replay::Evaluation;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use tree::World;

const SCHEMA: &str = "dream-rsi/1";
const METHODS: [&str; 10] = [
    "literature",
    "assumptions",
    "debate",
    "expansion",
    "feasibility",
    "analogy",
    "grounding",
    "combination",
    "simplification",
    "divergent",
];

fn strategy(role: Role, name: &str) -> Option<usize> {
    METHODS
        .iter()
        .position(|&s| s == name)
        .filter(|&i| match role {
            Role::Generation => i < 4,
            Role::Evolution => i >= 4,
            _ => false,
        })
}

#[derive(Clone, Copy, Serialize)]
struct Action {
    method: usize,
    parent: Option<usize>,
    cost: u32,
}

/// The small restart projection deliberately ignores historical trial data.
#[derive(Serialize, Deserialize)]
struct Head {
    schema: String,
    active: Policy,
    rollback: Option<Policy>,
    evaluated: BTreeSet<ContentHash>,
}

impl Head {
    fn decode(pin: &str) -> Result<Self> {
        let head: Self = serde_json::from_str(pin)?;
        if head.schema != SCHEMA {
            return Err(Error::validation("unsupported exploration policy"));
        }
        Ok(head)
    }
}

#[derive(Serialize)]
struct Pin {
    #[serde(flatten)]
    head: Head,
    previous_run: Option<RunId>,
    decision: &'static str,
    worlds: Vec<World>,
    holdout_count: usize,
    training: Vec<Evaluation>,
    finalist: Option<usize>,
    holdout: Vec<Evaluation>,
    recovery: Vec<Evaluation>,
}

impl Pin {
    fn learn(&mut self) {
        let fresh = self
            .worlds
            .iter()
            .take_while(|w| !self.head.evaluated.contains(&w.question_hash))
            .count();
        // Paired challenge against the actual predecessor on new outcomes only.
        if let Some(previous) = self.head.rollback
            && fresh > 0
        {
            let new = &self.worlds[..fresh];
            let live = Evaluation::run(self.head.active, new, None);
            let prior = Evaluation::run(previous, new, None);
            let regressed = prior.quality > live.quality || prior.improves(&live);
            self.recovery = vec![live, prior];
            if regressed {
                self.head.active = previous;
                self.head.rollback = None;
                self.head
                    .evaluated
                    .extend(new.iter().map(|w| w.question_hash.clone()));
                self.decision = "rollback";
                return;
            }
        }
        if self.worlds.len() < 4 || fresh < 2 {
            return;
        }
        self.holdout_count = 2;
        let (held, training) = self.worlds.split_at(self.holdout_count);
        let (trials, best) = replay::develop(self.head.active, training);
        self.head
            .evaluated
            .extend(self.worlds.iter().map(|w| w.question_hash.clone()));
        self.finalist = Some(best);
        self.training = trials;
        self.decision = "retain";
        if best == 0 {
            return;
        }
        let incumbent = Evaluation::run(self.head.active, held, None);
        let challenger = Evaluation::run(self.training[best].policy, held, None);
        if challenger.improves(&incumbent) {
            self.head.rollback = Some(self.head.active);
            self.head.active = challenger.policy;
            self.decision = "promote";
        }
        self.holdout = vec![incumbent, challenger];
    }
}

fn question_key(question: &str) -> ContentHash {
    ContentHash::of_str(
        &question
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ")
            .to_lowercase(),
    )
}

async fn pinned(store: &Store, goal: &Goal) -> Result<Policy> {
    let run = &goal.run_id;
    if let Some(pin) = store.exploration_choice(run).await? {
        return Ok(Head::decode(&pin)?.active);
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
        worlds: vec![],
        holdout_count: 0,
        training: vec![],
        finalist: None,
        holdout: vec![],
        recovery: vec![],
    };
    let mut seen = BTreeSet::from([question_key(&goal.question)]);
    for (id, question, choice) in store.exploration_history(run).await? {
        if pin.previous_run.is_none()
            && let Some(head) = choice.as_deref().and_then(|s| Head::decode(s).ok())
        {
            pin.previous_run = Some(id.clone());
            pin.head = head;
        }
        let question_hash = question_key(&question);
        if !seen.insert(question_hash.clone()) || pin.worlds.len() >= 12 {
            continue;
        }
        let (tasks, items, reviews) = tokio::try_join!(
            store.list_tasks(&id),
            store.list_items(&id),
            store.list_reviews(&id)
        )?;
        let nodes = tree::project(&tasks, &items, &reviews);
        if !nodes.is_empty() {
            pin.worlds.push(World {
                run: id,
                question_hash,
                nodes,
            });
        }
    }
    pin.learn();
    // First writer wins even if two schedulers raced on an empty choice.
    let stored = store
        .record_or_replay_choice(run, 0, "exploration", &serde_json::to_string(&pin)?)
        .await?;
    Ok(Head::decode(&stored)?.active)
}

/// Order only the already-permitted producer lane. Neither the offline developer
/// nor its policy can construct tasks, select a tool, or reserve resources.
pub(super) async fn prioritize(
    store: &Store,
    goal: &Goal,
    work: &mut Vec<WorkItem>,
    tasks: &[Task],
    items: &[ResearchItem],
    reviews: &[Review],
) -> Result<bool> {
    let policy = pinned(store, goal).await?;
    let mut prefix = Prefix::default();
    let mut ids = BTreeMap::new();
    let nodes = tree::project(tasks, items, reviews);
    for (i, node) in nodes.iter().enumerate() {
        prefix.reveal(i, node.action, node.observation);
        if let Some(id) = &node.item {
            ids.insert(id.as_str(), i);
        }
    }
    // Supplied candidates have no generating task; still require a real pass.
    for (i, item) in items
        .iter()
        .enumerate()
        .filter(|(_, item)| item.produced_by.is_none())
    {
        let id = i + nodes.len();
        ids.insert(item.id.as_str(), id);
        prefix.seed(id, tree::evaluate(item, reviews).0);
    }
    let busy: BTreeSet<_> = tasks
        .iter()
        .filter(|t| t.role == Role::Evolution && !t.state.is_terminal())
        .filter_map(|t| t.input_refs.first())
        .collect();
    let mut producers = Vec::new();
    let mut actions = Vec::new();
    let mut ordinary = Vec::new();
    for w in work.drain(..) {
        let Some(method) = strategy(w.role, &w.strategy) else {
            ordinary.push(w);
            continue;
        };
        let parent = if w.role == Role::Evolution {
            let Some(id) = w.input_refs.first().filter(|id| !busy.contains(id)) else {
                continue;
            };
            let Some(index) = ids.get(id.as_str()) else {
                continue;
            };
            Some(*index)
        } else {
            None
        };
        actions.push(Action {
            method,
            parent,
            cost: w.model_calls(goal)?.saturating_add(1),
        });
        producers.push(Some(w));
    }
    let hash = ContentHash::of_json(&policy)?;
    for (rank, i) in policy
        .order(&prefix, actions.into_iter().enumerate())
        .into_iter()
        .enumerate()
    {
        if let Some(mut w) = producers[i].take() {
            w.rationale.push_str(&format!(
                "; Dream-RSI {} preference {}",
                hash.short(),
                rank + 1
            ));
            ordinary.push(w);
        }
    }
    *work = ordinary;
    Ok(policy.serial)
}
