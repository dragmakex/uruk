/**
 * Typed API client. The browser talks to the same-origin `/api` path and
 * its anonymous identity cookie rides along automatically (HttpOnly —
 * this code never sees or handles the token). On the server (Server
 * Components) requests go straight to the Rust service at `URUK_API_URL`
 * (default `http://127.0.0.1:7913`), so the read functions take the
 * incoming request's cookie header (see `lib/server-identity.ts`) and
 * forward it; without it the API would answer for a different, empty
 * identity.
 *
 * Every response body passes through a `lib/parse.ts` validator. Errors
 * become [`ApiFailure`] carrying the stable `{error, kind}` body, plus the
 * synthetic kind `"unreachable"` when the backend is down.
 */

import {
  parseApiError,
  parseDecisionLedger,
  parseCandidateHistory,
  parseCandidatePage,
  parseCitationPage,
  parseLibraryPassageHits,
  parsePassagePage,
  parseReport,
  parseRunPage,
  parseRunPreview,
  parseRunSnapshot,
  parseSourceDetail,
  parseSourcePassageHits,
  parseSourcePage,
  parseStartedRun,
  parseTaskReasoning,
  parseTournamentFeed,
  parseUpload,
  parseUploads,
} from "./parse";
import type {
  CandidateHistory,
  CandidatePage,
  CitationPage,
  DecisionLedger,
  LibraryFilter,
  LibraryPassageHit,
  PassagePage,
  PageRequest,
  ReportView,
  RunPage,
  RunPreview,
  RunSnapshot,
  SourceDetail,
  SourcePassageHit,
  RunsRequest,
  SourcePage,
  StartRunInput,
  TaskReasoning,
  TournamentFeed,
  UploadView,
} from "./types";

export class ApiFailure extends Error {
  readonly kind: string;
  readonly status: number | null;

  constructor(message: string, kind: string, status: number | null) {
    super(message);
    this.name = "ApiFailure";
    this.kind = kind;
    this.status = status;
  }
}

function apiBase(): string {
  if (typeof window !== "undefined") return "";
  return process.env.URUK_API_URL ?? "http://127.0.0.1:7913";
}

async function request(
  path: string,
  init?: RequestInit,
  cookie?: string,
): Promise<unknown> {
  let response: Response;
  try {
    const headers = new Headers(init?.headers);
    if (cookie !== undefined && cookie !== "") {
      headers.set("cookie", cookie);
    }
    response = await fetch(`${apiBase()}${path}`, {
      cache: "no-store",
      ...init,
      headers,
    });
  } catch {
    throw new ApiFailure(
      "the Urukai API is unreachable; is `uruk serve` running?",
      "unreachable",
      null,
    );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const err = parseApiError(body);
    throw new ApiFailure(err.error, err.kind, response.status);
  }
  return body;
}

/** One page of this browser's runs, newest first. */
export async function fetchRuns(
  page: RunsRequest,
  cookie?: string,
): Promise<RunPage> {
  return parseRunPage(
    await request(
      `/api/runs${pageQuery(page, { state: page.state })}`,
      undefined,
      cookie,
    ),
  );
}

export async function fetchSnapshot(
  runId: string,
  cookie?: string,
): Promise<RunSnapshot> {
  const body = await request(
    `/api/runs/${encodeURIComponent(runId)}`,
    undefined,
    cookie,
  );
  const envelope = body as { snapshot?: unknown };
  return parseRunSnapshot(envelope.snapshot);
}

/**
 * One page of a task's provider reasoning, newest reply first. Reasoning
 * can be large, so a reader asks for the newest page and walks back from
 * there instead of reading every trace at once.
 */
export async function fetchTaskReasoning(
  runId: string,
  taskId: string,
  page: PageRequest,
  options?: { signal?: AbortSignal; cookie?: string },
): Promise<TaskReasoning> {
  return parseTaskReasoning(
    await request(
      `/api/runs/${encodeURIComponent(runId)}/tasks/${encodeURIComponent(taskId)}/reasoning${pageQuery(page)}`,
      { signal: options?.signal },
      options?.cookie,
    ),
  );
}

/**
 * One server-bounded match page, newest first, with recorded Elo movement.
 * An empty history answers with an empty page rather than a placeholder.
 */
export async function fetchTournament(
  runId: string,
  page: PageRequest,
  signal?: AbortSignal,
): Promise<TournamentFeed> {
  const body = await request(
    `/api/runs/${encodeURIComponent(runId)}/tournament${pageQuery(page)}`,
    { signal },
  );
  const envelope = body as { tournament?: unknown };
  return parseTournamentFeed(envelope.tournament);
}

/**
 * One server-bounded decision page, oldest first. Reads are explicit; a live
 * snapshot change marks the panel stale instead of requesting another page.
 */
export async function fetchDecisions(
  runId: string,
  page: PageRequest,
  signal?: AbortSignal,
): Promise<DecisionLedger> {
  const body = await request(
    `/api/runs/${encodeURIComponent(runId)}/decisions${pageQuery(page)}`,
    { signal },
  );
  const envelope = body as { ledger?: unknown };
  return parseDecisionLedger(envelope.ledger);
}

/** The explicit bounds every list read sends, then any set filters. */
function pageQuery(
  page: PageRequest,
  filters?: Record<string, string | undefined>,
): string {
  return queryString({
    offset: String(page.offset),
    limit: String(page.limit),
    through: page.through === undefined ? undefined : String(page.through),
    ...filters,
  });
}

export async function fetchCandidates(
  runId: string,
  page: PageRequest,
  signal?: AbortSignal,
): Promise<CandidatePage> {
  const body = await request(
    `/api/runs/${encodeURIComponent(runId)}/candidates${pageQuery(page)}`,
    { signal },
  );
  const envelope = body as { candidates?: unknown };
  return parseCandidatePage(envelope.candidates);
}

/**
 * One page of a candidate's recorded matches, newest first, with the tally
 * of all of them. A candidate with no matches answers with an empty page —
 * that is a fact about the board, not a failed read — while a candidate the
 * run does not have answers 404 and throws.
 */
export async function fetchCandidateHistory(
  runId: string,
  itemId: string,
  page: PageRequest,
  signal?: AbortSignal,
): Promise<CandidateHistory> {
  const body = await request(
    `/api/runs/${encodeURIComponent(runId)}/items/${encodeURIComponent(itemId)}/matches${pageQuery(page)}`,
    { signal },
  );
  const envelope = body as { history?: unknown };
  return parseCandidateHistory(envelope.history);
}

export async function fetchReport(
  runId: string,
  cookie?: string,
): Promise<ReportView> {
  return parseReport(
    await request(`/api/runs/${encodeURIComponent(runId)}/report`, undefined, cookie),
  );
}

/**
 * The run's structured agent report, exactly as the service serves it. The
 * body is returned unvalidated: its consumer owns the shape it reads.
 */
export async function fetchAgentReport(
  runId: string,
  cookie?: string,
): Promise<unknown> {
  return request(
    `/api/runs/${encodeURIComponent(runId)}/report.json`,
    undefined,
    cookie,
  );
}

export async function fetchRunSources(
  runId: string,
  page: PageRequest,
  cookie?: string,
): Promise<SourcePage> {
  return parseSourcePage(
    await request(
      `/api/runs/${encodeURIComponent(runId)}/sources${pageQuery(page)}`,
      undefined,
      cookie,
    ),
  );
}

/** Build `?k=v…` from the entries that are set and non-empty. */
function queryString(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, value);
  }
  const qs = search.toString();
  return qs === "" ? "" : `?${qs}`;
}

/** One page of the sources across this browser's runs, filtered by the API. */
export async function fetchLibrary(
  page: PageRequest,
  filter?: LibraryFilter,
  cookie?: string,
): Promise<SourcePage> {
  return parseSourcePage(
    await request(
      `/api/library${pageQuery(page, {
        access: filter?.access,
        origin: filter?.origin,
        q: filter?.q,
      })}`,
      undefined,
      cookie,
    ),
  );
}

export async function searchLibraryPassages(
  q: string,
  cookie?: string,
): Promise<LibraryPassageHit[]> {
  return parseLibraryPassageHits(
    await request(`/api/library/passages${queryString({ q })}`, undefined, cookie),
  );
}

function sourcePath(runId: string, sourceId: string): string {
  return `/api/runs/${encodeURIComponent(runId)}/sources/${encodeURIComponent(sourceId)}`;
}

export async function fetchSourceDetail(
  runId: string,
  sourceId: string,
  cookie?: string,
): Promise<SourceDetail> {
  return parseSourceDetail(
    await request(sourcePath(runId, sourceId), undefined, cookie),
  );
}

export async function browseSourcePassages(
  runId: string,
  sourceId: string,
  page: { offset?: number; limit?: number },
  cookie?: string,
): Promise<PassagePage> {
  const qs = queryString({
    offset: page.offset !== undefined ? String(page.offset) : undefined,
    limit: page.limit !== undefined ? String(page.limit) : undefined,
  });
  return parsePassagePage(
    await request(`${sourcePath(runId, sourceId)}/passages${qs}`, undefined, cookie),
  );
}

export async function searchSourcePassages(
  runId: string,
  sourceId: string,
  q: string,
  cookie?: string,
): Promise<SourcePassageHit[]> {
  return parseSourcePassageHits(
    await request(
      `${sourcePath(runId, sourceId)}/passages${queryString({ q })}`,
      undefined,
      cookie,
    ),
  );
}

export async function fetchCitations(
  runId: string,
  page: PageRequest,
  cookie?: string,
): Promise<CitationPage> {
  return parseCitationPage(
    await request(
      `/api/runs/${encodeURIComponent(runId)}/citations${pageQuery(page)}`,
      undefined,
      cookie,
    ),
  );
}

export async function startRun(input: StartRunInput): Promise<string> {
  const body = await request("/api/runs", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  return parseStartedRun(body);
}

/**
 * Validate and plan a start without creating anything: the same payload
 * as [`startRun`] sent with `dry_run: true`.
 */
export async function previewRun(input: StartRunInput): Promise<RunPreview> {
  const body = await request("/api/runs", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...input, dry_run: true }),
  });
  return parseRunPreview(body);
}

/**
 * Store a file as an owner-bound upload. The bytes travel as the raw
 * body; the file name rides in the query string and is display text and
 * an extractor hint on the server, never a path.
 */
export async function uploadFile(file: File): Promise<UploadView> {
  const body = await request(
    `/api/uploads?name=${encodeURIComponent(file.name)}`,
    {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: file,
    },
  );
  return parseUpload(body);
}

export async function fetchUploads(): Promise<UploadView[]> {
  return parseUploads(await request("/api/uploads"));
}

/** Remove an upload this browser owns. */
export async function deleteUpload(uploadId: string): Promise<void> {
  await request(`/api/uploads/${encodeURIComponent(uploadId)}`, {
    method: "DELETE",
  });
}

export async function stopRun(runId: string): Promise<void> {
  await request(`/api/runs/${encodeURIComponent(runId)}/stop`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
}
