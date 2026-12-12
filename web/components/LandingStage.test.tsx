import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { snapshotFixture } from "@/lib/fixtures";
import { LandingStage } from "./LandingStage";

/** jsdom has no EventSource; this records which run streams the stage opens. */
class FakeEventSource {
  static instances: FakeEventSource[] = [];
  static CLOSED = 2;

  readyState = 0;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private listeners = new Map<string, (event: MessageEvent<string>) => void>();

  constructor(readonly url: string) {
    FakeEventSource.instances.push(this);
  }

  addEventListener(name: string, handler: (event: MessageEvent<string>) => void) {
    this.listeners.set(name, handler);
  }

  emit(name: string, data: string) {
    this.listeners.get(name)?.({ data } as MessageEvent<string>);
  }

  close() {
    this.readyState = FakeEventSource.CLOSED;
  }
}

function overview(id: string, state: string, updatedAt: string) {
  return {
    id,
    state,
    stop_condition: null,
    iterations: 1,
    question: `Question of ${id}`,
    created_at: "2026-12-01T10:00:00Z",
    updated_at: updatedAt,
    queue_position: null,
    paused_since: null,
  };
}

/**
 * Stand in for the run listing, newest first. Like the service, it applies
 * the `state` filter and the page bounds of each read itself.
 */
function stubRuns(runs: { state: string }[]) {
  const fetchRuns = vi.fn(async (input: RequestInfo | URL): Promise<Response> => {
    const query = new URL(String(input), "http://localhost").searchParams;
    const state = query.get("state");
    const offset = Number(query.get("offset"));
    const limit = Number(query.get("limit"));
    const matching = runs.filter((run) => state === null || run.state === state);
    const body = {
      ok: true,
      runs: matching.slice(offset, offset + limit),
      total: matching.length,
      offset,
      limit,
    };
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fetchRuns);
  return fetchRuns;
}

beforeEach(() => {
  FakeEventSource.instances = [];
  vi.stubGlobal("EventSource", FakeEventSource);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("LandingStage", () => {
  it("follows the newest running run and shows what its stream records", async () => {
    const fetchRuns = stubRuns([
      overview("run_done", "completed", "2026-12-08T12:00:00Z"),
      overview("run_new", "running", "2026-12-08T11:00:00Z"),
      overview("run_old", "running", "2026-12-08T09:00:00Z"),
    ]);
    const { container } = render(<LandingStage />);

    const live = await screen.findByRole("link", {
      name: "Live Question of run_new",
    });
    expect(live).toHaveAttribute("href", "/runs/run_new");
    expect(screen.queryByText(/We are the URUKAI team/i)).not.toBeInTheDocument();
    // It asks for the one run it follows, not for every run.
    expect(fetchRuns.mock.calls.map(([url]) => String(url))).toEqual([
      "/api/runs?offset=0&limit=1&state=running",
    ]);
    expect(FakeEventSource.instances.map((source) => source.url)).toEqual([
      "/api/runs/run_new/events",
    ]);

    act(() => {
      FakeEventSource.instances[0]!.emit(
        "snapshot",
        JSON.stringify(snapshotFixture()),
      );
    });
    expect(screen.getByRole("button", { name: "Thinking" })).toBeInTheDocument();
    expect(container.querySelector(".stage-memory")).toBeNull();
  });

  it("stays idle and opens no stream when nothing is executing", async () => {
    const fetchRuns = stubRuns([
      overview("run_done", "completed", "2026-12-08T12:00:00Z"),
    ]);
    render(<LandingStage />);

    await waitFor(() => expect(fetchRuns).toHaveBeenCalledTimes(1));
    await act(async () => {
      const { promise, resolve } = Promise.withResolvers<void>();
      setTimeout(resolve, 0);
      await promise;
    });
    expect(screen.queryByRole("link", { name: /^Live/ })).toBeNull();
    expect(FakeEventSource.instances).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Thinking" })).toBeNull();
  });
});
