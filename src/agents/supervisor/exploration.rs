//! Compare equal-cost root branches without making extra model calls.
use crate::{Result, records::*, store::Store};
use std::collections::BTreeSet;

const BASE: &str = "literature-v1";
const ALTERNATE: &str = "assumptions-v1";

// The newest two distinct questions are held out from the older pair.
// A tie or regression in either window restores the baseline.
fn evaluate(scores: &[i8]) -> &'static str {
    match scores {
        [a, b, c, d] if a + b > 0 && c + d > 0 => ALTERNATE,
        _ => BASE,
    }
}

pub(super) async fn first_strategy(store: &Store, goal: &Goal) -> Result<&'static str> {
    let run = &goal.run_id;
    let choice = match store.exploration_choice(run).await? {
        Some(value) => value,
        None => {
            let mut seen = BTreeSet::from([goal.question.trim().to_lowercase()]);
            let mut scores = Vec::new();
            for (id, question) in store.exploration_history(run).await? {
                if !seen.insert(question.trim().to_lowercase()) {
                    continue;
                }
                let outcomes = store.root_screens(&id).await?;
                let score = |strategy: &str| {
                    let mut reviews = outcomes
                        .iter()
                        .filter(|(name, _)| name == strategy)
                        .map(|(_, r)| r);
                    let initial = reviews
                        .clone()
                        .find(|r| r.strategy == ReviewStrategy::Initial && r.verdict.is_some())?;
                    Some(i8::from(
                        initial.passes_initial() && !reviews.any(Review::invalidates),
                    ))
                };
                if let (Some(a), Some(b)) = (score("assumptions"), score("literature")) {
                    scores.push(a - b);
                    if scores.len() == 4 {
                        break;
                    }
                }
            }
            store
                .record_or_replay_choice(run, 0, "exploration", evaluate(&scores))
                .await?
        }
    };
    Ok(if choice == ALTERNATE {
        "assumptions"
    } else {
        "literature"
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn require_replay_and_holdout_improvement_and_revert_on_regression() {
        assert_eq!(evaluate(&[1, 0, 0, 1]), ALTERNATE);
        for scores in [
            &[1, 1, 1][..],
            &[1, 1, 0, 0],
            &[-1, 0, 1, 1],
            &[1, -1, 1, 1],
        ] {
            assert_eq!(evaluate(scores), BASE);
        }
    }
}
