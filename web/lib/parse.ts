/**
 * Runtime validation at the API boundary.
 *
 * Every byte from the network goes through these parsers before it reaches a
 * component; nothing silently trusts arbitrary JSON. Parsers throw
 * [`ParseError`] with a path to the offending field so a contract drift
 * between the Rust view models and these mirrors fails loudly and
 * debuggably instead of rendering nonsense.
 */

import type {
  AgentPanel,
  AgentState,
  ApiErrorBody,
  Assignment,
  BudgetUsage,
  BudgetView,
  CitationOriginView,
  CitationResolutionView,
  CandidateHistory,
  CandidatePage,
  CitationPage,
  CitationView,
  DecisionLedger,
  DecisionView,
  GoalView,
  HistoryEntry,
  HistoryResult,
  ItemCard,
  Leader,
  LibraryPassageHit,
  MatchMethod,
  MatchOutcome,
  PassagePage,
  PageInfo,
  PassageView,
  PlanView,
  ProviderWait,
  ReportView,
  RunMeta,
  RunOverview,
  RunPreview,
  RunSnapshot,
  RunState,
  SourceDetail,
  SourcePassageHit,
  SourceView,
  Stats,
  TaskCounts,
  TaskFacts,
  HistoryTally,
  PageBounds,
  RunPage,
  SourcePage,
  TaskReasoning,
  TournamentFeed,
  TournamentSide,
  UploadView,
} from "./types";
import { MATCH_METHODS, MATCH_OUTCOMES, RUN_STATES } from "./types";

export class ParseError extends Error {
  constructor(path: string, expected: string, got: unknown) {
    super(`${path}: expected ${expected}, got ${describe(got)}`);
    this.name = "ParseError";
  }
}

/**
 * Validate one page of a task's reasoning. The page bounds are required:
 * a body without them is the unpaged shape and is refused, not guessed at.
 */
export function parseTaskReasoning(value: unknown): TaskReasoning {
  const envelope = record(value, "response");
  const task = record(envelope.task, "response.task");
  const traces = array(envelope.reasoning, "response.reasoning");
  return {
    ...parsePageInfo(envelope, "reasoning", "response"),
    task: {
      id: str(task.id, "response.task.id"),
      role: str(task.role, "response.task.role"),
      strategy: str(task.strategy, "response.task.strategy"),
      state: str(task.state, "response.task.state"),
    },
    reasoning: traces.map((value, index) => {
      const trace = record(value, `response.reasoning[${index}]`);
      return {
        started_at: str(trace.started_at, `response.reasoning[${index}].started_at`),
        finished_at: strOrNull(trace.finished_at, `response.reasoning[${index}].finished_at`),
        model: strOrNull(trace.model, `response.reasoning[${index}].model`),
        content: str(trace.content, `response.reasoning[${index}].content`),
        streaming: bool(trace.streaming, `response.reasoning[${index}].streaming`),
      };
    }),
  };
}

function describe(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

function record(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ParseError(path, "object", value);
  }
  return value as Record<string, unknown>;
}

function str(value: unknown, path: string): string {
  if (typeof value !== "string") throw new ParseError(path, "string", value);
  return value;
}

function strOrNull(value: unknown, path: string): string | null {
  if (value === null || value === undefined) return null;
  return str(value, path);
}

function num(value: unknown, path: string): number {
  if (typeof value !== "number" || Number.isNaN(value)) {
    throw new ParseError(path, "number", value);
  }
  return value;
}

function numOrNull(value: unknown, path: string): number | null {
  if (value === null || value === undefined) return null;
  return num(value, path);
}

function bool(value: unknown, path: string): boolean {
  if (typeof value !== "boolean") throw new ParseError(path, "boolean", value);
  return value;
}

function array(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) throw new ParseError(path, "array", value);
  return value;
}

function strArray(value: unknown, path: string): string[] {
  return array(value, path).map((v, i) => str(v, `${path}[${i}]`));
}

function runState(value: unknown, path: string): RunState {
  const s = str(value, path);
  if (!(RUN_STATES as readonly string[]).includes(s)) {
    throw new ParseError(path, `one of ${RUN_STATES.join(", ")}`, s);
  }
  return s as RunState;
}

function agentState(value: unknown, path: string): AgentState {
  const s = str(value, path);
  if (s !== "thinking" && s !== "waiting" && s !== "idle") {
    throw new ParseError(path, "thinking | waiting | idle", s);
  }
  return s;
}

function parseProviderWait(value: unknown, path: string): ProviderWait | null {
  if (value === null || value === undefined) return null;
  const r = record(value, path);
  return {
    since: str(r.since, `${path}.since`),
  };
}

/** `null` is an explicit fact; an absent field is a contract drift. */
function numOrNullRequired(
  r: Record<string, unknown>,
  key: string,
  path: string,
): number | null {
  if (!(key in r)) throw new ParseError(`${path}.${key}`, "number | null", undefined);
  return numOrNull(r[key], `${path}.${key}`);
}

function parseRunMeta(value: unknown, path: string): RunMeta {
  const r = record(value, path);
  return {
    id: str(r.id, `${path}.id`),
    state: runState(r.state, `${path}.state`),
    stop_condition: strOrNull(r.stop_condition, `${path}.stop_condition`),
    iterations: num(r.iterations, `${path}.iterations`),
    created_at: str(r.created_at, `${path}.created_at`),
    updated_at: str(r.updated_at, `${path}.updated_at`),
    started_at: strOrNull(r.started_at, `${path}.started_at`),
    queue_position: numOrNullRequired(r, "queue_position", path),
    paused_secs: num(r.paused_secs, `${path}.paused_secs`),
    provider_wait: parseProviderWait(r.provider_wait, `${path}.provider_wait`),
    queue_provider_waiting: bool(
      r.queue_provider_waiting,
      `${path}.queue_provider_waiting`,
    ),
    eta_seconds: numOrNullRequired(r, "eta_seconds", path),
  };
}

function parseBudget(value: unknown, path: string): BudgetView {
  const r = record(value, path);
  return {
    max_model_calls: num(r.max_model_calls, `${path}.max_model_calls`),
    max_iterations: num(r.max_iterations, `${path}.max_iterations`),
    max_debate_turns: num(r.max_debate_turns, `${path}.max_debate_turns`),
  };
}

function parseGoal(value: unknown, path: string): GoalView {
  const r = record(value, path);
  const rubric = record(r.rubric, `${path}.rubric`);
  const permissions = record(r.permissions, `${path}.permissions`);
  return {
    question: str(r.question, `${path}.question`),
    mode: str(r.mode, `${path}.mode`),
    revision: num(r.revision, `${path}.revision`),
    deliverables: strArray(r.deliverables, `${path}.deliverables`),
    rubric: {
      preferences: strArray(rubric.preferences, `${path}.rubric.preferences`),
      attributes: strArray(rubric.attributes, `${path}.rubric.attributes`),
      constraints: strArray(rubric.constraints, `${path}.rubric.constraints`),
      acceptance: strArray(rubric.acceptance, `${path}.rubric.acceptance`),
    },
    permissions: {
      network: bool(permissions.network, `${path}.permissions.network`),
      execute: bool(permissions.execute, `${path}.permissions.execute`),
      allowed_tools: strArray(permissions.allowed_tools, `${path}.permissions.allowed_tools`),
    },
    budget: parseBudget(r.budget, `${path}.budget`),
  };
}

function parsePlan(value: unknown, path: string): PlanView | null {
  if (value === null || value === undefined) return null;
  const r = record(value, path);
  return {
    revision: num(r.revision, `${path}.revision`),
    roles: strArray(r.roles, `${path}.roles`),
    methods: strArray(r.methods, `${path}.methods`),
    rationale: str(r.rationale, `${path}.rationale`),
    stopping_conditions: strArray(r.stopping_conditions, `${path}.stopping_conditions`),
  };
}

function parseCounts(value: unknown, path: string): TaskCounts {
  const r = record(value, path);
  return {
    pending: num(r.pending, `${path}.pending`),
    blocked: num(r.blocked, `${path}.blocked`),
    running: num(r.running, `${path}.running`),
    completed: num(r.completed, `${path}.completed`),
    failed: num(r.failed, `${path}.failed`),
    cancelled: num(r.cancelled, `${path}.cancelled`),
    uncertain: num(r.uncertain, `${path}.uncertain`),
  };
}

function parseTaskFacts(value: unknown, path: string): TaskFacts | null {
  if (value === null || value === undefined) return null;
  const r = record(value, path);
  return {
    id: str(r.id, `${path}.id`),
    reasoning_preview: strOrNull(r.reasoning_preview, `${path}.reasoning_preview`),
    reasoning_streaming: bool(r.reasoning_streaming, `${path}.reasoning_streaming`),
    strategy: str(r.strategy, `${path}.strategy`),
    state: str(r.state, `${path}.state`),
    attempts: num(r.attempts, `${path}.attempts`),
    started_at: strOrNull(r.started_at, `${path}.started_at`),
    finished_at: strOrNull(r.finished_at, `${path}.finished_at`),
    error: strOrNull(r.error, `${path}.error`),
  };
}

function parseAssignments(value: unknown, path: string): Assignment[] | null {
  if (value === null || value === undefined) return null;
  return array(value, path).map((v, i) => {
    const r = record(v, `${path}[${i}]`);
    return {
      role: str(r.role, `${path}[${i}].role`),
      open: num(r.open, `${path}[${i}].open`),
      running: num(r.running, `${path}[${i}].running`),
      latest_strategy: strOrNull(r.latest_strategy, `${path}[${i}].latest_strategy`),
    };
  });
}

function parseAgent(value: unknown, path: string): AgentPanel {
  const r = record(value, path);
  return {
    role: str(r.role, `${path}.role`),
    state: agentState(r.state, `${path}.state`),
    counts: parseCounts(r.counts, `${path}.counts`),
    starts: num(r.starts, `${path}.starts`),
    records: num(r.records, `${path}.records`),
    current: parseTaskFacts(r.current, `${path}.current`),
    last_finished: parseTaskFacts(r.last_finished, `${path}.last_finished`),
    assignments: parseAssignments(r.assignments, `${path}.assignments`),
  };
}

function parseLeader(value: unknown, path: string): Leader | null {
  if (value === null || value === undefined) return null;
  const r = record(value, path);
  return {
    item_id: str(r.item_id, `${path}.item_id`),
    title: str(r.title, `${path}.title`),
    rating: num(r.rating, `${path}.rating`),
    matches_played: num(r.matches_played, `${path}.matches_played`),
  };
}

function parseStats(value: unknown, path: string): Stats {
  const r = record(value, path);
  return {
    items: num(r.items, `${path}.items`),
    reviews: num(r.reviews, `${path}.reviews`),
    matches: num(r.matches, `${path}.matches`),
    decisions: num(r.decisions, `${path}.decisions`),
    clusters: num(r.clusters, `${path}.clusters`),
    sources: num(r.sources, `${path}.sources`),
    works: num(r.works, `${path}.works`),
    searches: num(r.searches, `${path}.searches`),
    workers_busy: num(r.workers_busy, `${path}.workers_busy`),
    workers_total: num(r.workers_total, `${path}.workers_total`),
    leader: parseLeader(r.leader, `${path}.leader`),
  };
}

function parseUsage(value: unknown, path: string): BudgetUsage {
  const r = record(value, path);
  return {
    model_calls: num(r.model_calls, `${path}.model_calls`),
    tokens: num(r.tokens, `${path}.tokens`),
    tool_executions: num(r.tool_executions, `${path}.tool_executions`),
    reserved_calls: num(r.reserved_calls, `${path}.reserved_calls`),
    cost_usd: numOrNull(r.cost_usd, `${path}.cost_usd`),
    cost_partially_unknown: bool(
      r.cost_partially_unknown,
      `${path}.cost_partially_unknown`,
    ),
  };
}

function parseItem(value: unknown, path: string): ItemCard {
  const r = record(value, path);
  return {
    id: str(r.id, `${path}.id`),
    kind: str(r.kind, `${path}.kind`),
    title: str(r.title, `${path}.title`),
    disposition: str(r.disposition, `${path}.disposition`),
    rating: numOrNull(r.rating, `${path}.rating`),
    matches_played: num(r.matches_played, `${path}.matches_played`),
    stale_rating: bool(r.stale_rating, `${path}.stale_rating`),
    review_count: num(r.review_count, `${path}.review_count`),
  };
}

/** Validate a complete run snapshot (SSE payload and run detail). */
function parseRankingBaseline(value: unknown): RunSnapshot["ranking_baseline"] {
  if (value === null) return null;
  const baseline = record(value, "snapshot.ranking_baseline");
  const ratings = record(baseline.ratings, "snapshot.ranking_baseline.ratings");
  return {
    iteration: num(baseline.iteration, "snapshot.ranking_baseline.iteration"),
    ratings: Object.fromEntries(Object.entries(ratings).map(([id, rating]) => [
      id, num(rating, `snapshot.ranking_baseline.ratings.${id}`),
    ])),
  };
}

/** Validate a complete run snapshot (SSE payload and run detail). */
export function parseRunSnapshot(value: unknown): RunSnapshot {
  const r = record(value, "snapshot");
  return {
    run: parseRunMeta(r.run, "snapshot.run"),
    goal: parseGoal(r.goal, "snapshot.goal"),
    plan: parsePlan(r.plan, "snapshot.plan"),
    agents: array(r.agents, "snapshot.agents").map((a, i) =>
      parseAgent(a, `snapshot.agents[${i}]`),
    ),
    stats: parseStats(r.stats, "snapshot.stats"),
    usage: parseUsage(r.usage, "snapshot.usage"),
    ranking_baseline: parseRankingBaseline(r.ranking_baseline),
    items: array(r.items, "snapshot.items").map((it, i) =>
      parseItem(it, `snapshot.items[${i}]`),
    ),
  };
}

function parseRunOverview(value: unknown, path: string): RunOverview {
  const o = record(value, path);
  return {
    id: str(o.id, `${path}.id`),
    state: runState(o.state, `${path}.state`),
    stop_condition: strOrNull(o.stop_condition, `${path}.stop_condition`),
    iterations: num(o.iterations, `${path}.iterations`),
    question: str(o.question, `${path}.question`),
    mode: str(o.mode, `${path}.mode`),
    created_at: str(o.created_at, `${path}.created_at`),
    updated_at: str(o.updated_at, `${path}.updated_at`),
    queue_position: numOrNullRequired(o, "queue_position", path),
    paused_since: strOrNull(o.paused_since, `${path}.paused_since`),
  };
}

/** Validate one page of the `GET /api/runs` listing. */
export function parseRunPage(value: unknown): RunPage {
  const r = record(value, "runs response");
  return {
    ...parsePageBounds(r, "runs", "runs response"),
    runs: array(r.runs, "runs").map((v, i) => parseRunOverview(v, `runs[${i}]`)),
  };
}

function parseSource(value: unknown, path: string): SourceView {
  const s = record(value, path);
  const origin = record(s.origin, `${path}.origin`);
  return {
    id: str(s.id, `${path}.id`),
    run_id: str(s.run_id, `${path}.run_id`),
    origin: {
      kind: str(origin.kind, `${path}.origin.kind`),
      at: strOrNull(origin.at, `${path}.origin.at`),
    },
    title: strOrNull(s.title, `${path}.title`),
    authors: strOrNull(s.authors, `${path}.authors`),
    date: strOrNull(s.date, `${path}.date`),
    identifier: strOrNull(s.identifier, `${path}.identifier`),
    retrieved_at: str(s.retrieved_at, `${path}.retrieved_at`),
    content_hash: str(s.content_hash, `${path}.content_hash`),
    access: str(s.access, `${path}.access`),
    access_limitations: strOrNull(
      s.access_limitations,
      `${path}.access_limitations`,
    ),
    text_artifact: strOrNull(s.text_artifact, `${path}.text_artifact`),
  };
}

/** Validate one page of sources (a run's sources and the library). */
export function parseSourcePage(value: unknown): SourcePage {
  const r = record(value, "sources response");
  return {
    ...parsePageBounds(r, "sources", "sources response"),
    sources: array(r.sources, "sources").map((v, i) =>
      parseSource(v, `sources[${i}]`),
    ),
  };
}

/** Validate the source detail payload. */
export function parseSourceDetail(value: unknown): SourceDetail {
  const r = record(value, "source response");
  return {
    run_id: str(r.run_id, "source response.run_id"),
    source: parseSource(r.source, "source response.source"),
    passage_count: num(r.passage_count, "source response.passage_count"),
  };
}

function parsePassage(value: unknown, path: string): PassageView {
  const p = record(value, path);
  return {
    seq: num(p.seq, `${path}.seq`),
    byte_start: num(p.byte_start, `${path}.byte_start`),
    byte_end: num(p.byte_end, `${path}.byte_end`),
    text: str(p.text, `${path}.text`),
  };
}

/** Validate a browse page of a source's passages. */
export function parsePassagePage(value: unknown): PassagePage {
  const r = record(value, "passages response");
  return {
    total: num(r.total, "passages response.total"),
    offset: num(r.offset, "passages response.offset"),
    limit: num(r.limit, "passages response.limit"),
    passages: array(r.passages, "passages").map((p, i) =>
      parsePassage(p, `passages[${i}]`),
    ),
  };
}

function parseHit(value: unknown, path: string): SourcePassageHit {
  const h = record(value, path);
  return {
    ...parsePassage(value, path),
    source_id: str(h.source_id, `${path}.source_id`),
    snippet: str(h.snippet, `${path}.snippet`),
    score: num(h.score, `${path}.score`),
  };
}

/** Validate ranked hits of a within-source passage search. */
export function parseSourcePassageHits(value: unknown): SourcePassageHit[] {
  const r = record(value, "passages response");
  return array(r.passages, "passages").map((h, i) =>
    parseHit(h, `passages[${i}]`),
  );
}

/** Validate ranked hits of the owner-wide passage search. */
export function parseLibraryPassageHits(value: unknown): LibraryPassageHit[] {
  const r = record(value, "passages response");
  return array(r.passages, "passages").map((v, i) => {
    const h = record(v, `passages[${i}]`);
    return {
      ...parseHit(v, `passages[${i}]`),
      run_id: str(h.run_id, `passages[${i}].run_id`),
      source_title: strOrNull(h.source_title, `passages[${i}].source_title`),
    };
  });
}

function parseCitationOrigin(value: unknown, path: string): CitationOriginView {
  const o = record(value, path);
  const kind = str(o.kind, `${path}.kind`);
  if (kind === "deliverable_claim") {
    return { kind, basis: str(o.basis, `${path}.basis`) };
  }
  if (kind === "review_observation") {
    return { kind, review_id: str(o.review_id, `${path}.review_id`) };
  }
  throw new ParseError(path, "deliverable_claim | review_observation", kind);
}

function parseResolution(value: unknown, path: string): CitationResolutionView {
  const r = record(value, path);
  const kind = str(r.kind, `${path}.kind`);
  if (kind === "span") {
    return {
      kind,
      start: num(r.start, `${path}.start`),
      end: num(r.end, `${path}.end`),
      text: str(r.text, `${path}.text`),
      truncated: bool(r.truncated, `${path}.truncated`),
    };
  }
  if (kind === "source_locator") return { kind };
  if (kind === "unresolved") {
    return { kind, reason: str(r.reason, `${path}.reason`) };
  }
  throw new ParseError(path, "span | source_locator | unresolved", kind);
}

function parseCitation(value: unknown, path: string): CitationView {
  const c = record(value, path);
  return {
    origin: parseCitationOrigin(c.origin, `${path}.origin`),
    claim: str(c.claim, `${path}.claim`),
    source_id: str(c.source_id, `${path}.source_id`),
    source_title: strOrNull(c.source_title, `${path}.source_title`),
    locator: strOrNull(c.locator, `${path}.locator`),
    resolution: parseResolution(c.resolution, `${path}.resolution`),
  };
}

/** Validate one page of citations; unknown shapes fail, never guess. */
export function parseCitationPage(value: unknown): CitationPage {
  const r = record(value, "citations response");
  return {
    ...parsePageBounds(r, "citations", "citations response"),
    citations: array(r.citations, "citations").map((v, i) =>
      parseCitation(v, `citations[${i}]`),
    ),
  };
}

function parseMatchOutcome(value: unknown, path: string): MatchOutcome {
  const s = str(value, path);
  if (!(MATCH_OUTCOMES as readonly string[]).includes(s)) {
    throw new ParseError(path, `one of ${MATCH_OUTCOMES.join(", ")}`, s);
  }
  return s as MatchOutcome;
}

function parseMatchMethod(value: unknown, path: string): MatchMethod {
  const s = str(value, path);
  if (!(MATCH_METHODS as readonly string[]).includes(s)) {
    throw new ParseError(path, `one of ${MATCH_METHODS.join(", ")}`, s);
  }
  return s as MatchMethod;
}

function parseTournamentSide(value: unknown, path: string): TournamentSide {
  const s = record(value, path);
  return {
    item_id: str(s.item_id, `${path}.item_id`),
    title: str(s.title, `${path}.title`),
    rating_before: num(s.rating_before, `${path}.rating_before`),
    rating_after: num(s.rating_after, `${path}.rating_after`),
    delta: num(s.delta, `${path}.delta`),
  };
}

/**
 * Validate the tournament feed. A match is only usable if every fact that
 * explains it survives: both sides, the verdict, the judge, and the stated
 * rationale. Nothing is defaulted, because a fabricated rationale would
 * read as the judge's own words.
 */
export function parseTournamentFeed(value: unknown): TournamentFeed {
  const r = record(value, "tournament response");
  return {
    ...parsePageInfo(r, "matches", "tournament response"),
    run_id: str(r.run_id, "tournament response.run_id"),
    matches: array(r.matches, "tournament response.matches").map((v, i) => {
      const path = `matches[${i}]`;
      const m = record(v, path);
      return {
        id: str(m.id, `${path}.id`),
        method: parseMatchMethod(m.method, `${path}.method`),
        judge_model: str(m.judge_model, `${path}.judge_model`),
        outcome: parseMatchOutcome(m.outcome, `${path}.outcome`),
        rationale: str(m.rationale, `${path}.rationale`),
        first: parseTournamentSide(m.first, `${path}.first`),
        second: parseTournamentSide(m.second, `${path}.second`),
        order_randomized: bool(m.order_randomized, `${path}.order_randomized`),
        created_at: str(m.created_at, `${path}.created_at`),
        produced_by: strOrNull(m.produced_by, `${path}.produced_by`),
      };
    }),
  };
}

/**
 * Validate the decisions ledger. `kind` is deliberately not narrowed to a
 * union: an engine that records a kind this build has never heard of is
 * still telling the truth, and the ledger should show it rather than drop
 * the row.
 */
export function parseDecisionLedger(value: unknown): DecisionLedger {
  const r = record(value, "ledger response");
  return {
    ...parsePageInfo(r, "decisions", "ledger response"),
    run_id: str(r.run_id, "ledger response.run_id"),
    decisions: array(r.decisions, "ledger response.decisions").map((v, i) => {
      const path = `decisions[${i}]`;
      const d = record(v, path);
      const decision: DecisionView = {
        id: str(d.id, `${path}.id`),
        kind: str(d.kind, `${path}.kind`),
        actor: str(d.actor, `${path}.actor`),
        reason: str(d.reason, `${path}.reason`),
        referenced: array(d.referenced, `${path}.referenced`).map((ref, j) =>
          str(ref, `${path}.referenced[${j}]`),
        ),
        created_at: str(d.created_at, `${path}.created_at`),
      };
      return decision;
    }),
  };
}

function pageInteger(value: unknown, path: string): number {
  const n = num(value, path);
  if (!Number.isSafeInteger(n) || n < 0)
    throw new ParseError(path, "nonnegative safe integer", value);
  return n;
}

/**
 * The bounds the server applied, checked against the rows it sent: a page
 * that is not exactly the declared slice would make every pager lie.
 */
function parsePageBounds(
  r: Record<string, unknown>,
  field: string,
  path: string,
): PageBounds {
  const total = pageInteger(r.total, `${path}.total`);
  const offset = pageInteger(r.offset, `${path}.offset`);
  const limit = pageInteger(r.limit, `${path}.limit`);
  if (limit < 1 || limit > 100)
    throw new ParseError(`${path}.limit`, "1 to 100", limit);
  const rows = array(r[field], `${path}.${field}`);
  if (rows.length !== Math.min(limit, Math.max(0, total - offset))) {
    throw new ParseError(
      `${path}.${field}`,
      "exactly the declared page slice",
      rows,
    );
  }
  return { total, offset, limit };
}

function parsePageInfo(
  r: Record<string, unknown>,
  field: string,
  path: string,
): PageInfo {
  const bounds = parsePageBounds(r, field, path);
  if (r.through === undefined)
    throw new ParseError(`${path}.through`, "integer | null", undefined);
  return {
    ...bounds,
    through:
      r.through === null ? null : pageInteger(r.through, `${path}.through`),
  };
}

export function parseCandidatePage(value: unknown): CandidatePage {
  const r = record(value, "candidates response");
  return {
    ...parsePageInfo(r, "items", "candidates response"),
    run_id: str(r.run_id, "candidates response.run_id"),
    items: array(r.items, "candidates response.items").map((item, index) =>
      parseItem(item, `items[${index}]`),
    ),
  };
}

const HISTORY_RESULTS: readonly HistoryResult[] = [
  "won",
  "lost",
  "drew",
  "unresolved",
];

function parseHistoryResult(value: unknown, path: string): HistoryResult {
  const raw = str(value, path);
  if (!HISTORY_RESULTS.includes(raw as HistoryResult)) {
    throw new ParseError(path, `one of ${HISTORY_RESULTS.join(", ")}`, raw);
  }
  return raw as HistoryResult;
}

function parseHistoryTally(value: unknown, path: string): HistoryTally {
  const t = record(value, path);
  return {
    won: pageInteger(t.won, `${path}.won`),
    lost: pageInteger(t.lost, `${path}.lost`),
    drew: pageInteger(t.drew, `${path}.drew`),
    unresolved: pageInteger(t.unresolved, `${path}.unresolved`),
  };
}

/**
 * Validate one page of a candidate's match history. Every entry carries the
 * opponent, the verdict from this candidate's side, and the rating movement,
 * so a row can only be rendered from facts the record actually holds; the
 * tally is the service's count over every match, not just this page.
 */
export function parseCandidateHistory(value: unknown): CandidateHistory {
  const r = record(value, "history response");
  return {
    ...parsePageInfo(r, "matches", "history response"),
    run_id: str(r.run_id, "history response.run_id"),
    item_id: str(r.item_id, "history response.item_id"),
    title: str(r.title, "history response.title"),
    tally: parseHistoryTally(r.tally, "history response.tally"),
    matches: array(r.matches, "history response.matches").map((v, i): HistoryEntry => {
      const path = `matches[${i}]`;
      const m = record(v, path);
      return {
        id: str(m.id, `${path}.id`),
        opponent_id: str(m.opponent_id, `${path}.opponent_id`),
        opponent_title: str(m.opponent_title, `${path}.opponent_title`),
        result: parseHistoryResult(m.result, `${path}.result`),
        method: parseMatchMethod(m.method, `${path}.method`),
        judge_model: str(m.judge_model, `${path}.judge_model`),
        rationale: str(m.rationale, `${path}.rationale`),
        rating_before: num(m.rating_before, `${path}.rating_before`),
        rating_after: num(m.rating_after, `${path}.rating_after`),
        delta: num(m.delta, `${path}.delta`),
        created_at: str(m.created_at, `${path}.created_at`),
        produced_by: strOrNull(m.produced_by, `${path}.produced_by`),
      };
    }),
  };
}

/** Validate the report payload. */
export function parseReport(value: unknown): ReportView {
  const r = record(value, "report response");
  const manifest =
    r.manifest === null || r.manifest === undefined
      ? null
      : record(r.manifest, "report.manifest");
  return {
    run_id: str(r.run_id, "report.run_id"),
    markdown: str(r.markdown, "report.markdown"),
    manifest,
  };
}

function parseUploadView(value: unknown, path: string): UploadView {
  const r = record(value, path);
  return {
    id: str(r.id, `${path}.id`),
    file_name: str(r.file_name, `${path}.file_name`),
    size_bytes: num(r.size_bytes, `${path}.size_bytes`),
    content_hash: str(r.content_hash, `${path}.content_hash`),
    created_at: str(r.created_at, `${path}.created_at`),
  };
}

/** Validate the `POST /api/uploads` success envelope. */
export function parseUpload(value: unknown): UploadView {
  const r = record(value, "upload response");
  return parseUploadView(r.upload, "upload");
}

/** Validate the `GET /api/uploads` payload. */
export function parseUploads(value: unknown): UploadView[] {
  const r = record(value, "uploads response");
  return array(r.uploads, "uploads").map((v, i) =>
    parseUploadView(v, `uploads[${i}]`),
  );
}

/** Validate the `dry_run: true` response of `POST /api/runs`. */
export function parseRunPreview(value: unknown): RunPreview {
  const r = record(value, "preview response");
  const plan = record(r.plan, "preview.plan");
  const permissions = record(r.permissions, "preview.permissions");
  const budget = record(r.budget, "preview.budget");
  return {
    plan: {
      roles: strArray(plan.roles, "preview.plan.roles"),
      methods: strArray(plan.methods, "preview.plan.methods"),
      rationale: str(plan.rationale, "preview.plan.rationale"),
    },
    inputs: strArray(r.inputs, "preview.inputs"),
    permissions: {
      network: bool(permissions.network, "preview.permissions.network"),
      execute: bool(permissions.execute, "preview.permissions.execute"),
      allowed_tools: strArray(
        permissions.allowed_tools,
        "preview.permissions.allowed_tools",
      ),
    },
    budget: {
      max_model_calls: num(budget.max_model_calls, "preview.budget.max_model_calls"),
      max_iterations: num(budget.max_iterations, "preview.budget.max_iterations"),
      max_debate_turns: num(
        budget.max_debate_turns,
        "preview.budget.max_debate_turns",
      ),
      max_acquisitions: num(
        budget.max_acquisitions,
        "preview.budget.max_acquisitions",
      ),
    },
  };
}

/** Validate the `POST /api/runs` success payload. */
export function parseStartedRun(value: unknown): string {
  const r = record(value, "start response");
  return str(r.run_id, "start response.run_id");
}

/**
 * Read the stable error body. Never throws: a non-conforming body (a proxy
 * error page, truncated JSON) becomes `kind: "unknown"` with whatever prose
 * is available, so error paths cannot themselves crash.
 */
export function parseApiError(value: unknown): ApiErrorBody {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    const r = value as Record<string, unknown>;
    if (typeof r.error === "string" && typeof r.kind === "string") {
      return { error: r.error, kind: r.kind };
    }
  }
  if (value === null || value === undefined) {
    return { error: "unrecognized error response", kind: "unknown" };
  }
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return {
    error:
      text && text !== "undefined" && text !== "null"
        ? text.slice(0, 300)
        : "unrecognized error response",
    kind: "unknown",
  };
}