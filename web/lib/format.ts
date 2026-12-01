/**
 * Presentation helpers. Everything here renders real recorded facts or
 * figures derived from them (the queue ETA comes from recent completed
 * runs and is labeled as an estimate); nothing invents activity.
 */

import type { RunState } from "./types";
import { TERMINAL_STATES } from "./types";

/** `mm:ss` under an hour, `h:mm:ss` from there, clamped at zero. */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Whole seconds between two RFC-3339 instants, or null if unparsable. */
export function elapsedBetween(from: string, to: string): number | null {
  const start = Date.parse(from);
  const end = Date.parse(to);
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  return Math.floor((end - start) / 1000);
}

/** The figure caption's compact run tag: the id's last four characters. */
export function shortRunId(id: string): string {
  return id.length > 4 ? id.slice(-4) : id;
}

/**
 * The ranking method the run was started with. Both methods keep Elo; the
 * recorded fact is the debate turn cap (1 = single-turn comparisons).
 */
export function rankingMethod(maxDebateTurns: number): "simple" | "tournament" {
  return maxDebateTurns > 1 ? "tournament" : "simple";
}

/**
 * Round header: `iterations` counts completed campaign rounds, so a live
 * run is in round `iterations + 1`, capped at the budget.
 */
export function roundLabel(
  state: RunState,
  iterations: number,
  maxIterations: number,
): string {
  if (state === "queued") {
    return "queued";
  }
  if (isTerminal(state)) {
    return `${iterations} of ${maxIterations} rounds`;
  }
  const current = Math.min(iterations + 1, maxIterations);
  return `round ${current} of ${maxIterations}`;
}

export function isTerminal(state: RunState): boolean {
  return TERMINAL_STATES.includes(state);
}

/** Human text for a run state; always rendered as text, never color-only. */
export function stateLabel(state: RunState): string {
  switch (state) {
    case "budget-exhausted":
      return "budget exhausted";
    default:
      return state;
  }
}

/** How many runs precede a queued run at 1-based `position`. */
export function queueNote(position: number): string {
  const ahead = Math.max(0, Math.floor(position) - 1);
  if (ahead === 0) return "next to start";
  return `${ahead} run${ahead === 1 ? "" : "s"} ahead`;
}

/** `HH:MM UTC` of an RFC-3339 instant, or the raw text if unparsable. */
function clockUtc(instant: string): string {
  const t = Date.parse(instant);
  if (Number.isNaN(t)) return instant;
  return `${new Date(t).toISOString().slice(11, 16)} UTC`;
}

/** `HH:MM UTC` at now plus `seconds`, or null when there is no basis. */
export function etaClockUtc(seconds: number | null): string | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) {
    return null;
  }
  return clockUtc(new Date(Date.now() + seconds * 1000).toISOString());
}

/**
 * The queued box's one sentence: the place, and when this run's turn
 * typically comes, derived from recent completed runs. Without a basis
 * it says so instead of inventing a time.
 */
export function queuedNote(position: number, etaSeconds: number | null): string {
  const place = queueNote(position);
  const eta = etaClockUtc(etaSeconds);
  if (eta === null) {
    return position <= 1
      ? "You are next; it starts as soon as a slot frees."
      : `Position ${position}: ${place}. Starts when the runs ahead finish.`;
  }
  return position <= 1
    ? `You are next; it typically starts around ${eta}.`
    : `Position ${position}: ${place}; typically starts around ${eta}.`;
}

/**
 * The one sentence for a run paused while the engine is at capacity.
 * It states the recorded fact — the run keeps its place and resumes by
 * itself — and nothing about internal failures.
 */
export function pausedNote(): string {
  return "The engine is at capacity right now. Your run keeps its place and resumes automatically.";
}

const MODEL_ROUTING_HOSTS = new Set([
  "azure",
  "bedrock",
  "cerebras",
  "chutes",
  "fireworks",
  "fireworks-ai",
  "groq",
  "hyperbolic",
  "nebius",
  "nvidia",
  "novita",
  "ollama",
  "openrouter",
  "rcp-aiaas",
  "replicate",
  "sambanova",
  "together",
  "together-ai",
  "vertex",
  "vllm",
]);

/**
 * Hide known routing hosts from provider-qualified model identifiers.
 * `host/organization/model` becomes the stable `organization/model` name.
 */
export function formatModelIdentity(model: string): string {
  const qualified = model.indexOf(":");
  if (qualified > 0 && model.slice(qualified + 1).includes("/")) {
    return model.slice(qualified + 1);
  }

  const parts = model.split("/");
  if (parts.length >= 3 && MODEL_ROUTING_HOSTS.has(parts[0]!.toLowerCase())) {
    return parts.slice(1).join("/");
  }
  return model;
}

/** Elo as the figure renders it: a whole number. */
export function formatElo(rating: number): string {
  return String(Math.round(rating));
}

/** Compact integer with thousands separators for token counts. */
export function formatCount(n: number): string {
  return n.toLocaleString("en-US");
}

/**
 * A rating change as the match log prints it: always signed, so a gain and
 * a loss never read alike, and at one decimal, because Elo movements are
 * fractional even when ratings print whole. A verdict that updated nothing
 * prints `0`, not a signed zero.
 */
export function formatDelta(delta: number): string {
  const rounded = Math.round(delta * 10) / 10;
  if (rounded === 0) return "0";
  const sign = rounded > 0 ? "+" : "-";
  return `${sign}${Math.abs(rounded)}`;
}
