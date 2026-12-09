// @vitest-environment node
/**
 * Server-side behavior of the API client: Server Components fetch the
 * Rust API directly, so the browser's identity cookie must be forwarded
 * explicitly — there is no ambient cookie jar on the server.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  browseSourcePassages,
  fetchAgentReport,
  fetchCandidateHistory,
  fetchCitations,
  fetchLibrary,
  fetchRunSources,
  fetchRuns,
  fetchSnapshot,
  fetchSourceDetail,
  fetchTaskReasoning,
  searchLibraryPassages,
  searchSourcePassages,
} from "./api";

interface SeenRequest {
  url: string;
  cookie: string | null;
}

function stubFetch(body: unknown): SeenRequest[] {
  const seen: SeenRequest[] = [];
  vi.stubGlobal(
    "fetch",
    async (url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      seen.push({
        url: String(url),
        cookie: new Headers(init?.headers).get("cookie"),
      });
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
  );
  return seen;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const FIRST = { offset: 0, limit: 10 };
const NO_RUNS = { ok: true, runs: [], total: 0, offset: 0, limit: 10 };
const NO_SOURCES = { ok: true, sources: [], total: 0, offset: 0, limit: 20 };

describe("server-side requests", () => {
  it("forwards the given cookie header to the Rust API", async () => {
    const seen = stubFetch(NO_RUNS);
    await fetchRuns(FIRST, "uruk_browser=aaaa");
    expect(seen[0]?.cookie).toBe("uruk_browser=aaaa");
  });

  it("targets the Rust API origin directly when not in a browser", async () => {
    const seen = stubFetch(NO_RUNS);
    await fetchRuns(FIRST, "uruk_browser=aaaa");
    expect(seen[0]?.url).toBe("http://127.0.0.1:7913/api/runs?offset=0&limit=10");
  });

  it("sends no cookie header when no cookie is given", async () => {
    const seen = stubFetch(NO_RUNS);
    await fetchRuns(FIRST);
    expect(seen[0]?.cookie).toBeNull();
  });

  it("forwards the cookie on run-scoped and library requests too", async () => {
    const sources = stubFetch(NO_SOURCES);
    await fetchLibrary({ offset: 0, limit: 20 }, undefined, "uruk_browser=bbbb");
    expect(sources[0]?.cookie).toBe("uruk_browser=bbbb");

    vi.unstubAllGlobals();
    const snapshot = stubFetch({ ok: true, snapshot: null });
    await expect(fetchSnapshot("run_x", "uruk_browser=bbbb")).rejects.toThrow();
    expect(snapshot[0]?.cookie).toBe("uruk_browser=bbbb");
  });
});

describe("paged list requests", () => {
  it("asks the run listing for one state when a caller needs only that", async () => {
    const seen = stubFetch({ ...NO_RUNS, limit: 1 });
    await fetchRuns({ offset: 0, limit: 1, state: "running" });
    expect(seen[0]?.url).toBe(
      "http://127.0.0.1:7913/api/runs?offset=0&limit=1&state=running",
    );
  });

  it("reads one page of a task's reasoning with the cookie forwarded", async () => {
    const seen = stubFetch({
      ok: true,
      task: { id: "task 1", role: "generation", strategy: "s", state: "done" },
      reasoning: [],
      total: 4,
      offset: 4,
      limit: 2,
      through: null,
    });
    await fetchTaskReasoning("run/1", "task 1", { offset: 4, limit: 2 }, { cookie: "c=1" });
    expect(seen[0]?.url).toBe(
      "http://127.0.0.1:7913/api/runs/run%2F1/tasks/task%201/reasoning?offset=4&limit=2",
    );
    expect(seen[0]?.cookie).toBe("c=1");
  });

  it("reads one page of a candidate's matches and keeps the server tally", async () => {
    const seen = stubFetch({
      ok: true,
      history: {
        run_id: "run_1",
        item_id: "item_a",
        title: "Alpha",
        matches: [],
        total: 7,
        offset: 10,
        limit: 5,
        through: null,
        tally: { won: 4, lost: 2, drew: 0, unresolved: 1 },
      },
    });
    const history = await fetchCandidateHistory("run_1", "item_a", {
      offset: 10,
      limit: 5,
    });
    expect(seen[0]?.url).toBe(
      "http://127.0.0.1:7913/api/runs/run_1/items/item_a/matches?offset=10&limit=5",
    );
    expect(history.tally).toEqual({ won: 4, lost: 2, drew: 0, unresolved: 1 });
  });

  it("reads one page of a run's sources", async () => {
    const seen = stubFetch({ ...NO_SOURCES, total: 25, offset: 40 });
    await fetchRunSources("run_1", { offset: 40, limit: 20 }, "c=1");
    expect(seen[0]?.url).toBe(
      "http://127.0.0.1:7913/api/runs/run_1/sources?offset=40&limit=20",
    );
    expect(seen[0]?.cookie).toBe("c=1");
  });

  it("hands the agent report back as the service wrote it", async () => {
    const seen = stubFetch({ ok: true, anything: [1, 2] });
    expect(await fetchAgentReport("run/1", "c=1")).toEqual({
      ok: true,
      anything: [1, 2],
    });
    expect(seen[0]?.url).toBe("http://127.0.0.1:7913/api/runs/run%2F1/report.json");
    expect(seen[0]?.cookie).toBe("c=1");
  });
});

describe("library explorer requests", () => {
  it("sends the page bounds, then only the filters that are set, percent-encoded", async () => {
    const seen = stubFetch({ ...NO_SOURCES, total: 20, offset: 20 });
    await fetchLibrary(
      { offset: 20, limit: 20 },
      { access: "full_text", q: "heat & light" },
      "uruk_browser=cc",
    );
    expect(seen[0]?.url).toBe(
      "http://127.0.0.1:7913/api/library?offset=20&limit=20&access=full_text&q=heat+%26+light",
    );
  });

  it("requests only the page bounds when no filters are given", async () => {
    const seen = stubFetch(NO_SOURCES);
    await fetchLibrary({ offset: 0, limit: 20 }, undefined, "uruk_browser=cc");
    expect(seen[0]?.url).toBe("http://127.0.0.1:7913/api/library?offset=0&limit=20");
  });

  it("searches owner-wide passages with the query encoded", async () => {
    const seen = stubFetch({ ok: true, query: "x", passages: [] });
    await searchLibraryPassages("thermal drift", "uruk_browser=cc");
    expect(seen[0]?.url).toBe(
      "http://127.0.0.1:7913/api/library/passages?q=thermal+drift",
    );
    expect(seen[0]?.cookie).toBe("uruk_browser=cc");
  });

  it("fetches a source detail under its run, path-encoded", async () => {
    const seen = stubFetch({
      ok: true,
      run_id: "run/1",
      source: null,
      passage_count: 0,
    });
    await expect(
      fetchSourceDetail("run/1", "src 1", "uruk_browser=cc"),
    ).rejects.toThrow();
    expect(seen[0]?.url).toBe(
      "http://127.0.0.1:7913/api/runs/run%2F1/sources/src%201",
    );
  });

  it("browses passages with offset and limit", async () => {
    const seen = stubFetch({
      ok: true,
      total: 0,
      offset: 40,
      limit: 20,
      passages: [],
    });
    await browseSourcePassages("run_1", "src_1", { offset: 40, limit: 20 }, "c=1");
    expect(seen[0]?.url).toBe(
      "http://127.0.0.1:7913/api/runs/run_1/sources/src_1/passages?offset=40&limit=20",
    );
  });

  it("searches one source's passages with q", async () => {
    const seen = stubFetch({ ok: true, query: "x", passages: [] });
    await searchSourcePassages("run_1", "src_1", "heat", "c=1");
    expect(seen[0]?.url).toBe(
      "http://127.0.0.1:7913/api/runs/run_1/sources/src_1/passages?q=heat",
    );
  });

  it("fetches one page of a run's citations with the cookie forwarded", async () => {
    const seen = stubFetch({ ok: true, citations: [], total: 20, offset: 20, limit: 20 });
    await fetchCitations("run_1", { offset: 20, limit: 20 }, "uruk_browser=dd");
    expect(seen[0]?.url).toBe(
      "http://127.0.0.1:7913/api/runs/run_1/citations?offset=20&limit=20",
    );
    expect(seen[0]?.cookie).toBe("uruk_browser=dd");
  });
});
