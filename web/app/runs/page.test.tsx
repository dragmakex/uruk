import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RunOverview } from "@/lib/types";
import RunsPage from "./page";

vi.mock("@/lib/server-identity", () => ({
  identityCookieHeader: vi.fn().mockResolvedValue(""),
}));

function run(overrides: Partial<RunOverview> = {}): RunOverview {
  return {
    id: "run_1",
    state: "completed",
    stop_condition: null,
    iterations: 0,
    question: "a question",
    mode: "task",
    created_at: "2026-10-04T14:00:00Z",
    updated_at: "2026-10-04T14:00:00Z",
    queue_position: null,
    paused_since: null,
    ...overrides,
  };
}

/**
 * Stand in for a run listing, newest first: each read is answered with
 * exactly the slice it asked for, and its URL is recorded.
 */
function stubRuns(all: RunOverview[]): string[] {
  const seen: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL): Promise<Response> => {
    seen.push(String(input));
    const query = new URL(String(input), "http://localhost").searchParams;
    const offset = Number(query.get("offset"));
    const limit = Number(query.get("limit"));
    const body = {
      ok: true,
      runs: all.slice(offset, offset + limit),
      total: all.length,
      offset,
      limit,
    };
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });
  return seen;
}

const many = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    run({ id: `run_${index + 1}`, question: `question ${index + 1}` }),
  );

function page(params: { page?: string } = {}) {
  return RunsPage({ searchParams: Promise.resolve(params) });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("RunsPage", () => {
  it("shows only the lower empty-state Start research action", async () => {
    stubRuns([]);
    render(await page());

    expect(screen.getAllByRole("link", { name: "Start research" })).toHaveLength(1);
    const action = screen.getByRole("link", { name: "Start research" });
    expect(action).toHaveAttribute("href", "/runs/new");
    expect(action.closest(".empty-state")).not.toBeNull();
  });

  it("reads the ten newest runs and needs no pager for them", async () => {
    const seen = stubRuns(many(4));
    render(await page());

    expect(seen).toEqual(["/api/runs?offset=0&limit=10"]);
    expect(screen.getByText("4 runs, newest first")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "runs pages" })).toBeNull();
  });

  it("reads page two as the next ten and links its neighbours", async () => {
    const seen = stubRuns(many(23));
    render(await page({ page: "2" }));

    expect(seen).toEqual(["/api/runs?offset=10&limit=10"]);
    expect(screen.getByText("question 11")).toBeInTheDocument();
    expect(screen.getByText("question 20")).toBeInTheDocument();
    expect(screen.queryByText("question 10")).toBeNull();
    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Previous runs page" })).toHaveAttribute(
      "href",
      "/runs",
    );
    expect(screen.getByRole("link", { name: "Next runs page" })).toHaveAttribute(
      "href",
      "/runs?page=3",
    );
  });

  it("shows the last page when the requested one is past the end", async () => {
    const seen = stubRuns(many(23));
    render(await page({ page: "40" }));

    expect(seen).toEqual(["/api/runs?offset=390&limit=10", "/api/runs?offset=20&limit=10"]);
    expect(screen.getByText("Page 3 of 3")).toBeInTheDocument();
    expect(screen.getByText("question 23")).toBeInTheDocument();
  });
});

describe("RunsPage queue facts", () => {
  it("shows queue position and provider waits on the run cards", async () => {
    stubRuns([
      run({
        id: "run_queued",
        state: "queued",
        question: "a queued question",
        queue_position: 2,
      }),
      run({
        id: "run_waiting",
        state: "running",
        question: "a waiting question",
        paused_since: "2026-10-04T14:05:00Z",
      }),
    ]);
    render(await page());

    const statuses = screen.getAllByLabelText("run status", { selector: "span" });
    expect(statuses[0]).toHaveTextContent("queued");
    expect(statuses[1]).toHaveTextContent("queued");
    expect(screen.getByText(/position 2/)).toBeInTheDocument();
    expect(screen.getByText(/waiting for a slot/)).toBeInTheDocument();
    expect(screen.queryByText(/failed/)).not.toBeInTheDocument();
    expect(screen.queryByText(/provider/i)).not.toBeInTheDocument();
  });
});
