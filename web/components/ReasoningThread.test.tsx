import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReasoningTrace } from "@/lib/types";
import { ReasoningThread } from "./ReasoningThread";

function trace(step: number, overrides: Partial<ReasoningTrace> = {}): ReasoningTrace {
  return {
    started_at: `2026-11-06T10:0${step}:00Z`,
    finished_at: `2026-11-06T10:0${step}:30Z`,
    model: "deepseek-test",
    content: `Thought ${step}`,
    streaming: false,
    ...overrides,
  };
}

interface Seen {
  url: string;
  signal: AbortSignal | null;
}

/**
 * Stand in for the service: `record` is the task's traces oldest first, and
 * each read is answered from it as the newest-first page that was asked for.
 * Tests mutate `record` to model a run that keeps reasoning.
 */
function stubReasoning(record: ReasoningTrace[], fail?: () => boolean): Seen[] {
  const seen: Seen[] = [];
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      seen.push({ url: String(input), signal: init?.signal ?? null });
      if (fail?.()) throw new Error("offline");
      const query = new URL(String(input), "http://localhost").searchParams;
      const offset = Number(query.get("offset"));
      const limit = Number(query.get("limit"));
      const body = {
        ok: true,
        task: { id: "task_1", role: "generation", strategy: "s", state: "running" },
        reasoning: [...record].reverse().slice(offset, offset + limit),
        total: record.length,
        offset,
        limit,
        through: null,
      };
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
  );
  return seen;
}

const READS = "/api/runs/run_1/tasks/task_1/reasoning";

/** The thoughts on screen, top to bottom. */
function thoughts(): string[] {
  return screen
    .getAllByText(/^Thought \d/)
    .map((element) => element.textContent ?? "");
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ReasoningThread", () => {
  it("reads only the newest trace, then earlier ones a page at a time above it", async () => {
    const seen = stubReasoning([trace(1), trace(2), trace(3)]);
    render(<ReasoningThread runId="run_1" taskId="task_1" role="generation" />);

    expect(screen.getByText("Reading reasoning…")).toBeInTheDocument();
    await screen.findByText("Thought 3");
    expect(seen.map((read) => read.url)).toEqual([`${READS}?offset=0&limit=1`]);
    expect(thoughts()).toEqual(["Thought 3"]);
    // Numbered by its place in the whole history, not in what is loaded.
    expect(screen.getByText("Thinking 3")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show earlier reasoning" }));
    await screen.findByText("Thought 2");
    expect(seen[1]?.url).toBe(`${READS}?offset=1&limit=1`);
    expect(thoughts()).toEqual(["Thought 2", "Thought 3"]);

    fireEvent.click(screen.getByRole("button", { name: "Show earlier reasoning" }));
    await screen.findByText("Thought 1");
    expect(seen[2]?.url).toBe(`${READS}?offset=2&limit=1`);
    expect(thoughts()).toEqual(["Thought 1", "Thought 2", "Thought 3"]);
    // Nothing earlier is left to ask for.
    expect(screen.queryByRole("button", { name: "Show earlier reasoning" })).toBeNull();
    expect(seen).toHaveLength(3);
  });

  it("scrolls by what an earlier page pushed down, so the reader stays put", async () => {
    stubReasoning([trace(1), trace(2)]);
    // jsdom lays nothing out: stand in a thread 100px tall per trace shown.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        return { bottom: this.querySelectorAll(".thought-row").length * 100 } as DOMRect;
      },
    );
    const scrollBy = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    render(<ReasoningThread runId="run_1" taskId="task_1" role="generation" />);
    await screen.findByText("Thought 2");
    expect(scrollBy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Show earlier reasoning" }));
    await screen.findByText("Thought 1");
    expect(scrollBy.mock.calls).toEqual([[{ top: 100, behavior: "instant" }]]);
  });

  it("re-reads only offset 0 when the revision changes, and never on other renders", async () => {
    const record = [trace(1), trace(2)];
    const seen = stubReasoning(record);
    const thread = (revision: string, compact = false) => (
      <ReasoningThread
        runId="run_1"
        taskId="task_1"
        role="generation"
        revision={revision}
        compact={compact}
      />
    );
    const { rerender } = render(thread("a"));
    await screen.findByText("Thought 2");
    fireEvent.click(screen.getByRole("button", { name: "Show earlier reasoning" }));
    await screen.findByText("Thought 1");
    expect(seen).toHaveLength(2);

    // Renders that change nothing a read depends on ask for nothing.
    rerender(thread("a"));
    rerender(thread("a", true));

    // A burst of revisions settles into one read of the newest page.
    record.push(trace(3));
    rerender(thread("b"));
    rerender(thread("c"));
    await screen.findByText("Thought 3", undefined, { timeout: 2000 });
    expect(seen.map((read) => read.url)).toEqual([
      `${READS}?offset=0&limit=1`,
      `${READS}?offset=1&limit=1`,
      `${READS}?offset=0&limit=1`,
    ]);
    // The earlier pages were kept, not re-read.
    expect(thoughts()).toEqual(["Thought 1", "Thought 2", "Thought 3"]);
  });

  it("lets a streaming trace grow in place and finishes it once a newer one starts", async () => {
    const record = [trace(1, { content: "Thought 1 so", streaming: true })];
    const seen = stubReasoning(record);
    const thread = (revision: string) => (
      <ReasoningThread runId="run_1" taskId="task_1" role="generation" revision={revision} />
    );
    const { rerender } = render(thread("a"));
    await screen.findByText("Thought 1 so");
    expect(screen.getByLabelText("Receiving more thinking")).toBeInTheDocument();

    // The first trace finishes and a second is recorded before the next read.
    record[0] = trace(1, { content: "Thought 1 done" });
    record.push(trace(2));
    rerender(thread("b"));
    await screen.findByText("Thought 1 done", undefined, { timeout: 2000 });
    expect(thoughts()).toEqual(["Thought 1 done", "Thought 2"]);
    expect(screen.queryByLabelText("Receiving more thinking")).toBeNull();
    expect(seen.every((read) => read.url.startsWith(`${READS}?offset=0&`))).toBe(true);
  });

  it("shows the fallback when the task has no recorded trace", async () => {
    stubReasoning([]);
    render(
      <ReasoningThread
        runId="run_1"
        taskId="task_1"
        role="generation"
        fallback={<p>Nothing was reasoned aloud.</p>}
      />,
    );
    expect(await screen.findByText("Nothing was reasoned aloud.")).toBeInTheDocument();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("says a read failed and reads again on Retry", async () => {
    let offline = true;
    const seen = stubReasoning([trace(1)], () => offline);
    render(<ReasoningThread runId="run_1" taskId="task_1" role="generation" />);

    expect(await screen.findByText("Reasoning could not be read.")).toBeInTheDocument();
    offline = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByText("Thought 1");
    expect(seen).toHaveLength(2);
  });

  it("starts over for another task and abandons its reads on unmount", async () => {
    const seen = stubReasoning([trace(1), trace(2)]);
    const { rerender, unmount } = render(
      <ReasoningThread runId="run_1" taskId="task_1" role="generation" />,
    );
    await screen.findByText("Thought 2");

    rerender(<ReasoningThread runId="run_1" taskId="task_9" role="generation" />);
    await waitFor(() => expect(seen).toHaveLength(2));
    expect(seen[1]?.url).toBe("/api/runs/run_1/tasks/task_9/reasoning?offset=0&limit=1");

    unmount();
    expect(seen[1]?.signal?.aborted).toBe(true);
  });

  it("uses a server-read first page without asking for it again", async () => {
    const seen = stubReasoning([trace(1), trace(2), trace(3), trace(4)]);
    render(
      <ReasoningThread
        runId="run_1"
        taskId="task_1"
        role="generation"
        pageSize={3}
        initial={{
          task: { id: "task_1", role: "generation", strategy: "s", state: "done" },
          reasoning: [trace(4), trace(3), trace(2)],
          total: 4,
          offset: 0,
          limit: 3,
          through: null,
        }}
      />,
    );
    expect(thoughts()).toEqual(["Thought 2", "Thought 3", "Thought 4"]);
    expect(seen).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Show earlier reasoning" }));
    await screen.findByText("Thought 1");
    expect(seen.map((read) => read.url)).toEqual([`${READS}?offset=3&limit=3`]);
  });
});
