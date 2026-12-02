import type { RunSnapshot } from "@/lib/types";
import { formatDelta } from "@/lib/format";
import "./ranked-overview.css";

/** A bounded view of the service's ranking, never a second client-side sort. */
export function RankedOverview({ snapshot }: { snapshot: RunSnapshot }) {
  const items = snapshot.items.filter((item) =>
    (item.kind === "hypothesis" || item.kind === "proposal") && item.disposition === "active",
  ).slice(0, 5);
  const baseline = snapshot.ranking_baseline;
  return (
    <section className="ranked-overview" aria-label="Top five candidates">
      <h2>Leading candidates</h2>
      <p className="micro">Elo ranks comparisons, not scientific truth. {baseline
        ? `Δ since round ${baseline.iteration}.`
        : "Round comparison unavailable until a prior rating checkpoint exists."}</p>
      {items.length === 0 ? <p className="micro">No candidates yet. Generation has not recorded a proposal.</p> : (
        <ol className="ranked-overview-list">
          {items.map((item, index) => {
            const before = baseline?.ratings[item.id];
            const delta = before !== undefined && item.rating !== null ? item.rating - before : null;
            return (
              <li
                key={item.id}
                className={`candidate-card${index === 0 ? " is-leader" : ""}`}
              >
                <article aria-labelledby={`candidate-title-${item.id}`}>
                  <div className="candidate-card-head">
                    <span className="candidate-place">
                      {index === 0 ? "Leader" : `#${index + 1}`}
                    </span>
                    <span className="candidate-elo">
                      {item.rating === null
                        ? "Unrated"
                        : `Elo ${item.rating.toLocaleString("en-US", { maximumFractionDigits: 0 })}`}
                    </span>
                  </div>
                  <h3 id={`candidate-title-${item.id}`}>{item.title}</h3>
                  <div className="candidate-card-meta">
                    <span className="micro candidate-delta">
                      {delta === null ? "Δ unavailable" : `Δ ${formatDelta(delta)}`}
                      {item.stale_rating ? " (stale)" : ""}
                    </span>
                    <span className="micro candidate-history">
                      {item.matches_played} {item.matches_played === 1 ? "match" : "matches"}
                      {" · "}
                      {item.review_count} {item.review_count === 1 ? "review" : "reviews"}
                    </span>
                  </div>
                </article>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
