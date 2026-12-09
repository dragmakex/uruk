import type { AgentPanel, Stats } from "@/lib/types";

/**
 * One honest sentence about what a panel's tasks are doing right now.
 * Derived strictly from recorded task facts; when there are none, it says
 * so instead of inventing activity.
 */
export function activityText(panel: AgentPanel): string {
  if (panel.current) {
    const attempts =
      panel.current.attempts > 1 ? `, attempt ${panel.current.attempts}` : "";
    return `Running ${panel.current.strategy}${attempts}.`;
  }
  if (panel.role === "supervisor" && panel.assignments !== null) {
    const running = panel.assignments.reduce(
      (total, assignment) => total + assignment.running,
      0,
    );
    const open = panel.assignments.reduce(
      (total, assignment) => total + assignment.open,
      0,
    );
    const count = running > 0 ? running : open;
    return count > 0
      ? `${count} worker task${count === 1 ? "" : "s"} ${running > 0 ? "running" : "open"}.`
      : "No open worker tasks.";
  }
  const queued = panel.counts.pending + panel.counts.blocked;
  if (queued > 0) {
    return `${queued} task${queued === 1 ? "" : "s"} queued.`;
  }
  if (panel.last_finished) {
    return `Last task: ${panel.last_finished.strategy}, ${panel.last_finished.state}.`;
  }
  return "No work yet this run.";
}

/** The mono footer stat for a role, from run-wide facts and task counts. */
export function footerStat(panel: AgentPanel, stats: Stats): string {
  const counted = (n: number, singular: string, pluralWord: string) =>
    `${n} ${n === 1 ? singular : pluralWord}`;
  switch (panel.role) {
    case "supervisor":
      return `${stats.workers_busy} of ${stats.workers_total} workers busy`;
    case "generation":
      return counted(stats.items, "item", "items");
    case "reflection":
      return counted(stats.reviews, "review", "reviews");
    case "ranking":
      return counted(stats.matches, "match", "matches");
    case "proximity":
      return counted(stats.clusters, "cluster", "clusters");
    case "meta_review":
      return counted(panel.counts.completed, "summary", "summaries");
    case "search":
      return counted(stats.works, "work", "works");
    default:
      return `${panel.counts.completed} completed`;
  }
}
