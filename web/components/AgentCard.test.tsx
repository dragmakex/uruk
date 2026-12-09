import { describe, expect, it } from "vitest";
import { snapshotFixture } from "@/lib/fixtures";
import { parseRunSnapshot } from "@/lib/parse";
import type { AgentPanel, Stats } from "@/lib/types";
import { activityText, footerStat } from "./AgentCard";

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
