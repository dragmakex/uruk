/**
 * Observed task starts and storage commits between two snapshots of a run.
 * Coincident starts and finishes do not establish a transfer between workers;
 * snapshots do not carry the dependency evidence needed for that claim.
 */
import type { AgentPanel } from "./types";

export interface WorkMove {
  from: "supervisor";
  to: string;
  kind: "arrival";
  /** The strategy of the task that just started, as dispatched. */
  strategy: string;
}

/** New work on a previously inactive role; continuing work animates nothing. */
export function detectWorkMoves(
  previous: readonly AgentPanel[],
  next: readonly AgentPanel[],
): WorkMove[] {
  const before = new Map(
    previous.map((panel) => [panel.role, panel.current?.id ?? null]),
  );
  return next
    .filter(
      (panel) =>
        panel.role !== "supervisor" &&
        panel.current !== null &&
        !before.get(panel.role),
    )
    .map((panel) => ({
      from: "supervisor" as const,
      to: panel.role,
      kind: "arrival" as const,
      strategy: panel.current?.strategy ?? "",
    }));
}

/** A fact observed between two snapshots, animated on the research stage. */
export type StageEvent =
  /** The supervisor handed `count` task starts to `role`. */
  | { kind: "dispatch"; role: string; count: number }
  /** `role` committed `count` records to the run's shared storage. */
  | { kind: "store"; role: string; count: number };

/**
 * Hand-offs and storage commits read from each role's monotonic `starts`
 * and `records` counters. A role whose counters did not grow did nothing
 * worth drawing, and the supervisor's own task starts hand work to no one.
 */
export function detectStageEvents(
  previous: readonly AgentPanel[],
  next: readonly AgentPanel[],
): StageEvent[] {
  const before = new Map(previous.map((panel) => [panel.role, panel]));
  const events: StageEvent[] = [];
  for (const panel of next) {
    const prior = before.get(panel.role);
    const stored = panel.records - (prior?.records ?? 0);
    if (stored > 0) {
      events.push({ kind: "store", role: panel.role, count: stored });
    }
    const started = panel.starts - (prior?.starts ?? 0);
    if (started > 0 && panel.role !== "supervisor") {
      events.push({ kind: "dispatch", role: panel.role, count: started });
    }
  }
  return events;
}

export function moveSentence(
  move: WorkMove,
  label: (role: string) => string,
): string {
  return move.strategy
    ? `${label(move.to)} picked up new work: ${move.strategy}.`
    : `${label(move.to)} picked up new work.`;
}
