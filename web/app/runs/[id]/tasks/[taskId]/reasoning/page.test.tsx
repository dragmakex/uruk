import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReasoningTrace } from "@/lib/types";
import TaskReasoningPage from "./page";

vi.mock("@/lib/server-identity", () => ({
  identityCookieHeader: vi.fn().mockResolvedValue(""),
}));

function trace(overrides: Partial<ReasoningTrace> = {}): ReasoningTrace {
  return {
    started_at: "2026-11-06T10:00:00Z",
    finished_at: "2026-11-06T10:00:02Z",
    model: "RCP-AIaaS/deepseek-ai/DeepSeek-V4.1-Flash-1017",
    content: "Inspect the evidence first.\nThen compare candidates.",
    streaming: false,
    ...overrides,
  };
}

/**
 * Stand in for the task's record (`traces`, oldest first): each read is
 * answered with the newest-first page it asked for, and its URL recorded.
 */
function stubReasoning(traces: ReasoningTrace[], state = "completed"): string[] {
  const seen: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL): Promise<Response> => {
    seen.push(String(input));
    const query = new URL(String(input), "http://localhost").searchParams;
    const offset = Number(query.get("offset"));
    const limit = Number(query.get("limit"));
    const body = {
      ok: true,
      task: {
        id: "task_generation",
        role: "generation",
        strategy: "literature",
        state,
      },
      reasoning: [...traces].reverse().slice(offset, offset + limit),
      total: traces.length,
      offset,
      limit,
      through: null,
    };
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });
  return seen;
}

const READS = "/api/runs/run_abc/tasks/task_generation/reasoning";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TaskReasoningPage", () => {
  it("renders the provider trace verbatim and states its provenance", async () => {
    stubReasoning([trace()]);
    render(
      await TaskReasoningPage({
        params: Promise.resolve({ id: "run_abc", taskId: "task_generation" }),
      }),
    );

    expect(screen.getByText(/verbatim reasoning traces/)).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Agent thinking messages" })).toBeInTheDocument();
    expect(screen.getByText("Thinking 1")).toBeInTheDocument();
    expect(screen.getByText("deepseek-ai/DeepSeek-V4.1-Flash-1017")).toBeInTheDocument();
    expect(screen.queryByText(/RCP-AIaaS/)).not.toBeInTheDocument();
    const back = screen.getByRole("link", { name: "Back to run" });
    expect(back).toHaveAttribute("href", "/runs/run_abc");
    expect(back.textContent).toBe("←");
    expect(screen.getByText("2026-11-06T10:00:00Z")).toBeInTheDocument();
    expect(screen.getByText(/Inspect the evidence first/)).toHaveTextContent(
      "Inspect the evidence first. Then compare candidates.",
    );
  });

  it("animates receipt on an in-progress thinking message", async () => {
    stubReasoning([trace({ finished_at: null, streaming: true })], "running");
    render(
      await TaskReasoningPage({
        params: Promise.resolve({ id: "run_abc", taskId: "task_generation" }),
      }),
    );
    expect(screen.getByLabelText("Receiving more thinking")).toBeInTheDocument();
  });

  it("explains when the provider returned no explicit reasoning", async () => {
    stubReasoning([], "running");

    render(
      await TaskReasoningPage({
        params: Promise.resolve({ id: "run_abc", taskId: "task_generation" }),
      }),
    );

    expect(
      screen.getByRole("heading", { name: "No provider reasoning recorded" }),
    ).toBeInTheDocument();
  });

  it("renders only the three newest traces and reads earlier ones on request", async () => {
    const seen = stubReasoning(
      Array.from({ length: 5 }, (_, index) =>
        trace({
          started_at: `2026-11-06T10:0${index + 1}:00Z`,
          content: `Step ${index + 1} of the argument.`,
        }),
      ),
    );
    render(
      await TaskReasoningPage({
        params: Promise.resolve({ id: "run_abc", taskId: "task_generation" }),
      }),
    );

    expect(seen).toEqual([`${READS}?offset=0&limit=3`]);
    expect(screen.getAllByText(/^Step \d/).map((p) => p.textContent)).toEqual([
      "Step 3 of the argument.",
      "Step 4 of the argument.",
      "Step 5 of the argument.",
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Show earlier reasoning" }));
    await screen.findByText("Step 1 of the argument.");
    expect(seen[1]).toBe(`${READS}?offset=3&limit=3`);
    expect(screen.queryByRole("button", { name: "Show earlier reasoning" })).toBeNull();
  });

  it("opens a long trace clipped, with the rest one press away", async () => {
    const tail = "The closing argument sits far past the clip.";
    stubReasoning([trace({ content: `${"Weigh the evidence. ".repeat(120)}\n\n${tail}` })]);
    render(
      await TaskReasoningPage({
        params: Promise.resolve({ id: "run_abc", taskId: "task_generation" }),
      }),
    );

    expect(screen.queryByText(tail)).toBeNull();
    const toggle = screen.getByRole("button", { name: "Show full reasoning" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(screen.getByText(tail)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show less" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });
});
