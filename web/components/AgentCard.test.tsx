import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { snapshotFixture } from "@/lib/fixtures";
import { parseRunSnapshot } from "@/lib/parse";
import type { AgentPanel, Stats } from "@/lib/types";
import { activityText, AgentCard, footerStat } from "./AgentCard";

const snapshot = parseRunSnapshot(snapshotFixture());
const stats: Stats = snapshot.stats;

function panel(overrides: Partial<AgentPanel>): AgentPanel {
  return {
    role: "reflection",
    state: "idle",
    counts: {
      pending: 0,
      blocked: 0,
      running: 0,
      completed: 0,
      failed: 0,
      cancelled: 0,
      uncertain: 0,
    },
    starts: 0,
    records: 0,
    current: null,
    last_finished: null,
    assignments: null,
    ...overrides,
  };
}

describe("activityText", () => {
  it("describes the running task from recorded facts", () => {
    const generation = snapshot.agents[1];
    expect(generation).toBeDefined();
    expect(activityText(generation!)).toBe("Running literature.");
  });

  it("admits when there is no work instead of inventing activity", () => {
    expect(activityText(panel({}))).toBe("No work yet this run.");
  });

  it.each([
    [0, 0, "No open worker tasks."],
    [1, 0, "1 worker task open."],
    [3, 0, "3 worker tasks open."],
    [3, 1, "1 worker task running."],
    [4, 2, "2 worker tasks running."],
  ])(
    "summarizes supervisor assignments with %s open and %s running",
    (open, running, text) => {
      expect(
        activityText(
          panel({
            role: "supervisor",
            assignments: [
              { role: "generation", open, running, latest_strategy: null },
            ],
          }),
        ),
      ).toBe(text);
    },
  );

  it("reports queued work", () => {
    expect(
      activityText(panel({ counts: { ...panel({}).counts, pending: 3 } })),
    ).toBe("3 tasks queued.");
  });

  it("falls back to the last finished task when idle", () => {
    expect(
      activityText(
        panel({
          last_finished: {
            id: "task-initial",
            reasoning_preview: null,
            reasoning_streaming: false,
            strategy: "initial",
            state: "completed",
            attempts: 1,
            started_at: null,
            finished_at: "2026-10-04T14:00:00Z",
            error: null,
          },
        }),
      ),
    ).toBe("Last task: initial, completed.");
  });
});

describe("footerStat", () => {
  it("shows run-wide counts per role", () => {
    expect(footerStat(panel({ role: "generation" }), stats)).toBe("13 items");
    expect(footerStat(panel({ role: "reflection" }), stats)).toBe("4 reviews");
    expect(footerStat(panel({ role: "ranking" }), stats)).toBe("34 matches");
    expect(footerStat(panel({ role: "proximity" }), stats)).toBe("4 clusters");
    expect(footerStat(panel({ role: "supervisor" }), stats)).toBe(
      "3 of 4 workers busy",
    );
  });

  it("counts meta-review summaries from its completed tasks", () => {
    const meta = panel({
      role: "meta_review",
      counts: { ...panel({}).counts, completed: 1 },
    });
    expect(footerStat(meta, stats)).toBe("1 summary");
  });
});

describe("AgentCard", () => {
  it("renders the role, a text state label, and the footer stat", () => {
    const generation = snapshot.agents[1]!;
    render(<AgentCard runId="run-test" panel={generation} stats={stats} />);
    expect(
      screen.getByRole("heading", { name: "Generation" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Literature-grounded ideas and simulated debate"),
    ).toBeInTheDocument();
    expect(screen.getByText("thinking")).toBeInTheDocument();
    expect(screen.getByText("13 items")).toBeInTheDocument();
    expect(
      screen.getByText(/Thinking/, { selector: ".agent-reasoning-label" }),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("Receiving more thinking"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Inspect the strongest sources before comparing the hypotheses.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Generation — view full reasoning" }),
    ).toHaveAttribute(
      "href",
      "/runs/run-test/tasks/task-generation-literature/reasoning",
    );
  });

  it("keeps showing the latest available trace while a new task is starting", () => {
    const generation = snapshot.agents[1]!;
    const starting = panel({
      role: "generation",
      state: "thinking",
      current: generation.current
        ? {
            ...generation.current,
            id: "task-new",
            reasoning_preview: null,
            reasoning_streaming: false,
          }
        : null,
      last_finished: {
        id: "task-previous",
        reasoning_preview: "Compare the evidence already gathered.",
        reasoning_streaming: false,
        strategy: "comparison",
        state: "completed",
        attempts: 1,
        started_at: "2026-11-09T10:00:00Z",
        finished_at: "2026-11-09T10:01:00Z",
        error: null,
      },
    });

    render(<AgentCard runId="run-test" panel={starting} stats={stats} />);
    expect(
      screen.getByText("Compare the evidence already gathered."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Generation — view full reasoning" }),
    ).toHaveAttribute("href", "/runs/run-test/tasks/task-new/reasoning");
  });

  it("is not inspectable and omits thinking when the agent has no reasoning", () => {
    render(<AgentCard runId="run-test" panel={panel({})} stats={stats} />);
    expect(
      screen.queryByLabelText("Latest thinking preview"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /view full reasoning/i }),
    ).not.toBeInTheDocument();
  });

  it("renders the supervisor assignment table", () => {
    const supervisor = snapshot.agents[0]!;
    render(<AgentCard runId="run-test" panel={supervisor} stats={stats} />);
    expect(screen.getByText("Assignments")).toBeInTheDocument();
    expect(screen.getByText("3 open, 1 running")).toBeInTheDocument();
  });

  it("marks idle panels with the dashed-box class", () => {
    const { container } = render(
      <AgentCard runId="run-test" panel={panel({})} stats={stats} />,
    );
    expect(container.querySelector(".agent")).toHaveClass("is-idle");
  });

  it("reports failed tasks without exposing backend error bodies", () => {
    const failing = panel({
      counts: { ...panel({}).counts, failed: 2 },
      last_finished: {
        id: "task-deep-verification",
        reasoning_preview: "Check whether the timeout invalidates the result.",
        reasoning_streaming: false,
        strategy: "deep_verification",
        state: "failed",
        attempts: 1,
        started_at: null,
        finished_at: "2026-10-04T14:00:00Z",
        error: "provider timeout: request failed (after 4 attempts)",
      },
    });
    render(<AgentCard runId="run-test" panel={failing} stats={stats} />);
    expect(screen.getByText(/2 tasks failed without completing/)).toBeInTheDocument();
    expect(
      screen.queryByText(/provider timeout/),
    ).not.toBeInTheDocument();
  });
});
