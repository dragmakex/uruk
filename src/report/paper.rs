//! Per-paper reports: what one recorded source contributed to a run.
//!
//! Deterministic like every export here ("reports do not require a model
//! call"). The human report is concise but buildable: the top ideas this run
//! drew from the paper, each with its claim, mechanism, what trying it would
//! involve, and exactly where in the paper to read. The agent report carries
//! every recorded detail: every indexed passage, every linked item, evidence,
//! review observations, and ratings.

use super::reading;
use crate::Result;
use crate::records::*;
use crate::store::{Store, StoredPassage};

const TOP_IDEAS: usize = 5;
/// Passages quoted in the human report, per idea.
const READ_SNIPPETS: usize = 3;
/// Passage text bound per quote, so the report stays readable.
const SNIPPET_CHARS: usize = 400;

/// One idea this run drew from the paper.
struct PaperIdea {
    summary_title: String,
    item: ResearchItem,
    rating: Option<f64>,
    matches_played: u32,
    stale_rating: bool,
    /// Evidence recorded for this item that cites the paper.
    evidence: Vec<(Evidence, EvidenceLink)>,
    /// Observations from this paper recorded by this item's reviews.
    observations: Vec<(String, Locator)>,
}

pub struct PaperReport {
    pub markdown: String,
    pub agentic: serde_json::Value,
}

/// Ideas of one run that cite `source`, ranked like the live board: rated
/// first, descending Elo, ties by immutable ID. Only active rankable items.
async fn paper_ideas(
    store: &Store,
    run_id: &RunId,
    source_id: &SourceId,
    plan: Option<&Plan>,
) -> Result<Vec<PaperIdea>> {
    let mut summaries: Vec<_> = store
        .item_summaries(run_id, plan.map(|p| &p.id))
        .await?
        .into_iter()
        .filter(|s| s.kind.is_rankable() && s.disposition == "active")
        .collect();
    summaries.sort_by(|a, b| match (a.rating, b.rating) {
        (Some(x), Some(y)) => y.total_cmp(&x).then_with(|| a.id.cmp(&b.id)),
        (Some(_), None) => std::cmp::Ordering::Less,
        (None, Some(_)) => std::cmp::Ordering::Greater,
        (None, None) => a.id.cmp(&b.id),
    });

    let mut ideas = Vec::new();
    for summary in summaries {
        let item = store.get_item(&summary.id).await?;
        let reviews = store.list_reviews_for_item(&summary.id).await?;
        if !item.reportable(&reviews) {
            continue;
        }
        let reading_hit = item
            .hypothesis
            .iter()
            .flat_map(|h| &h.reading)
            .any(|n| &n.source_id == source_id);
        let item_sources = &item.source_ids;
        let mut evidence = Vec::new();
        for link in store.list_evidence_links(&summary.id).await? {
            let Ok(e) = store.get_evidence(&link.evidence_id).await else {
                continue;
            };
            if e.source_ids.contains(source_id) || (e.source_ids.is_empty() && reading_hit) {
                evidence.push((e, link));
            }
        }
        let mut observations = Vec::new();
        for review in reviews {
            for o in &review.observations {
                if &o.source_id == source_id {
                    observations.push((o.observation.clone(), o.locator.clone()));
                }
            }
        }
        let cites_paper = reading_hit
            || item_sources.contains(source_id)
            || !evidence.is_empty()
            || !observations.is_empty();
        if !cites_paper {
            continue;
        }
        ideas.push(PaperIdea {
            summary_title: item.title.clone(),
            item,
            rating: summary.rating,
            matches_played: summary.matches_played,
            stale_rating: summary.stale_rating,
            evidence,
            observations,
        });
    }
    Ok(ideas)
}

/// Where in the paper the idea lives: recorded reading notes, review
/// observations, and a few indexed passages near the cited work.
fn where_to_read(out: &mut String, idea: &PaperIdea, passages: &[StoredPassage]) {
    out.push_str("**Where to read**\n\n");
    let mut lines = 0usize;
    if let Some(h) = &idea.item.hypothesis {
        for note in &h.reading {
            let locator = if note.locator.trim().is_empty() {
                String::new()
            } else {
                format!(" ({})", note.locator.trim())
            };
            out.push_str(&format!(
                "- {}{}: {}\n",
                if lines == 0 { "Start here" } else { "Read for" },
                locator,
                note.reason
            ));
            lines += 1;
        }
    }
    for (observation, locator) in &idea.observations {
        out.push_str(&format!(
            "- Observed at {}: {}\n",
            locator.render(),
            observation
        ));
        lines += 1;
    }
    if lines == 0 {
        out.push_str(
            "- No specific locator was recorded for this idea; the indexed \
             passages below are where this run's work touched the paper.\n",
        );
    }
    let mut quoted = 0usize;
    for passage in passages {
        if quoted >= READ_SNIPPETS {
            break;
        }
        let trimmed = passage.text.trim();
        if trimmed.is_empty() {
            continue;
        }
        let text: String = if trimmed.chars().count() > SNIPPET_CHARS {
            let cut: String = trimmed.chars().take(SNIPPET_CHARS).collect();
            let cut = cut.trim_end();
            format!("{cut}…")
        } else {
            trimmed.to_string()
        };
        out.push_str(&format!("> {}\n>\n", text.replace('\n', " ")));
        quoted += 1;
    }
    if quoted > 0 {
        out.push('\n');
    }
}

/// What trying the idea would involve, from the recorded hypothesis fields.
fn what_it_takes(out: &mut String, idea: &PaperIdea) {
    let Some(h) = &idea.item.hypothesis else {
        return;
    };
    if !h.validation_plan.trim().is_empty() {
        out.push_str(&format!(
            "**What trying it would involve**\n\n{}\n\n",
            h.validation_plan.trim()
        ));
    }
    if !h.assumptions.is_empty() {
        out.push_str("It rests on these assumptions:\n\n");
        for a in &h.assumptions {
            out.push_str(&format!("- {a}\n"));
        }
        out.push('\n');
    }
    if !h.predictions.is_empty() {
        out.push_str("If it works, you would expect:\n\n");
        for p in &h.predictions {
            out.push_str(&format!("- {p}\n"));
        }
        out.push('\n');
    }
}

/// The recorded evidence that bears on this idea via this paper.
fn what_the_paper_recorded(out: &mut String, idea: &PaperIdea) {
    if idea.evidence.is_empty() {
        return;
    }
    out.push_str("**What this run recorded against it**\n\n");
    for (evidence, link) in &idea.evidence {
        let relation = match link.relation {
            EvidenceRelation::Supports => "Supports this idea",
            EvidenceRelation::Contradicts => "Goes against this idea",
            EvidenceRelation::Inconclusive => "Does not settle the question",
            EvidenceRelation::Context => "Background information",
        };
        out.push_str(&format!(
            "- **{relation}**: {}\n  - How it was obtained: {}\n",
            link.justification, evidence.method
        ));
        for limit in [&link.limits, &evidence.limitations].into_iter().flatten() {
            out.push_str(&format!("  - What this does not establish: {limit}\n"));
        }
    }
    out.push('\n');
}

/// Build both report shapes for one recorded source.
pub async fn build(store: &Store, run_id: &RunId, source: &Source) -> Result<PaperReport> {
    let plan = store.current_plan(run_id).await?;
    let passage_count = store.count_source_passages(run_id, &source.id).await?;
    let passages = store
        .list_source_passages(run_id, &source.id, 0, usize::MAX)
        .await?;
    let all_ideas = paper_ideas(store, run_id, &source.id, plan.as_ref()).await?;
    let citing = all_ideas.len();
    let ideas: Vec<&PaperIdea> = all_ideas.iter().take(TOP_IDEAS).collect();

    let title = reading::title_plain(source);
    let mut markdown = format!(
        "# {title}\n\nWhat one recorded source contributed to this run. The \
         ideas below are the run's ranked work that cites this paper — Elo is \
         their comparison score in this run, not a probability that an idea \
         is correct.\n\n"
    );
    reading::details(&mut markdown, source);
    markdown.push_str(&format!(
        "{} passage(s) indexed from this paper; {} idea(s) cite it.\n\n",
        passage_count, citing
    ));

    if ideas.is_empty() {
        markdown.push_str(
            "No hypothesis in this run drew on this paper yet. This is a \
             recorded outcome, not an error: the run may still be early, or \
             the paper may have served as background only.\n",
        );
    } else if citing > ideas.len() {
        markdown.push_str(&format!(
            "The {citing} citing ideas are ranked by Elo; the top {} are \
             detailed below. The full set is in the agent report.\n\n",
            ideas.len()
        ));
    }
    for (index, idea) in ideas.iter().enumerate() {
        markdown.push_str(&format!("## {}. {}\n\n", index + 1, idea.summary_title));
        match idea.rating {
            Some(rating) => {
                markdown.push_str(&format!(
                    "**Elo {rating:.0}** · {} recorded comparison(s).{}\n\n",
                    idea.matches_played,
                    if idea.stale_rating {
                        " (stale: newer evidence arrived after this rating)"
                    } else {
                        ""
                    }
                ));
            }
            None => {
                markdown.push_str("**Not rated yet.**\n\n");
            }
        }
        let Some(h) = &idea.item.hypothesis else {
            markdown.push_str(&format!("{}\n\n", idea.item.content));
            continue;
        };
        markdown.push_str(&format!("**The idea**\n\n{}\n\n", h.claim));
        if !h.mechanism.trim().is_empty() {
            markdown.push_str(&format!("**How it works**\n\n{}\n\n", h.mechanism.trim()));
        }
        if !h.scope.trim().is_empty() {
            markdown.push_str(&format!("**Scope:** {}\n\n", h.scope.trim()));
        }
        what_it_takes(&mut markdown, idea);
        what_the_paper_recorded(&mut markdown, idea);
        where_to_read(&mut markdown, idea, &passages);
        if !h.limitations.trim().is_empty() {
            markdown.push_str(&format!(
                "**What this does not establish:** {}\n\n",
                h.limitations.trim()
            ));
        }
    }

    let agentic = serde_json::json!({
        "format_version": 1,
        "report": "paper",
        "run_id": run_id.as_str(),
        "source": source,
        "passages": passages,
        "ideas": all_ideas.iter().map(|idea| serde_json::json!({
            "item": &idea.item,
            "rating": idea.rating,
            "matches_played": idea.matches_played,
            "stale_rating": idea.stale_rating,
            "evidence": idea.evidence.iter().map(|(e, link)| serde_json::json!({
                "evidence": e,
                "link": link,
            })).collect::<Vec<_>>(),
            "observations": idea.observations.iter().map(|(o, locator)| serde_json::json!({
                "observation": o,
                "locator": locator,
            })).collect::<Vec<_>>(),
        })).collect::<Vec<_>>(),
        "human_report_markdown": markdown,
    });

    Ok(PaperReport { markdown, agentic })
}
