import { describe, expect, it } from "vitest";
import { detectStageEvents, detectWorkMoves, moveSentence } from "./handoff";
import { parseRunSnapshot } from "./parse";
import { snapshotFixture } from "./fixtures";
import type { AgentPanel } from "./types";

function panel(role: string, task: string | null): AgentPanel {
  const seed = parseRunSnapshot(snapshotFixture()).agents[1]!;
  return {
    ...seed,
    role,
    state: task === null ? "idle" : "thinking",
    current: task === null ? null : { ...seed.current!, id: task },
  };
}

const run = (tasks: Record<string, string | null>) =>
  Object.entries(tasks).map(([role, task]) => panel(role, task));

describe("observed worker starts", () => {
  it("does not infer a worker-to-worker transfer from coincident task changes", () => {
    expect(
      detectWorkMoves(
        run({ generation: "g1", reflection: null }),
        run({ generation: null, reflection: "r1" }),
      ),
    ).toEqual([
      { from: "supervisor", to: "reflection", kind: "arrival", strategy: "literature" },
    ]);
  });

  it("reports concurrent starts independently, including new roles", () => {
    const after = run({
      reflection: "r1",
      evolution: "e1",
      custom_worker: "c1",
    });
    expect(detectWorkMoves(run({}), after).map((move) => move.to)).toEqual([
      "reflection",
      "evolution",
      "custom_worker",
    ]);
  });

  it("does not animate a role continuing with its own next task", () => {
    expect(
      detectWorkMoves(run({ ranking: "k1" }), run({ ranking: "k2" })),
    ).toEqual([]);
  });

  it("reports nothing for unchanged snapshots, finishes or state-only changes", () => {
    const panels = run({ generation: "g1" });
    expect(detectWorkMoves(panels, panels)).toEqual([]);
    expect(detectWorkMoves(panels, run({ generation: null }))).toEqual([]);
    expect(
      detectWorkMoves(run({ generation: null }), [
        { ...panel("generation", null), state: "thinking" },
      ]),
    ).toEqual([]);
  });

  it("does not treat the supervisor as a worker", () => {
    expect(detectWorkMoves(run({}), run({ supervisor: "s1" }))).toEqual([]);
  });

  it("announces only the observed start, not a supposed transfer", () => {
    expect(
      moveSentence(
        { from: "supervisor", to: "reflection", kind: "arrival", strategy: "" },
        (role) => (role === "reflection" ? "Reflection" : "Supervisor"),
      ),
    ).toBe("Reflection picked up new work.");
    expect(
      moveSentence(
        {
          from: "supervisor",
          to: "reflection",
          kind: "arrival",
          strategy: "full review",
        },
        (role) => (role === "reflection" ? "Reflection" : "Supervisor"),
      ),
    ).toBe("Reflection picked up new work: full review.");
  });
});

describe("observed stage events", () => {
  const counted = (role: string, starts: number, records: number): AgentPanel => ({
    ...panel(role, null),
    starts,
    records,
  });

  it("reports a hand-off and a commit only where a role's counters grew", () => {
    expect(
      detectStageEvents(
        [counted("generation", 2, 3), counted("reflection", 1, 1)],
        [counted("generation", 3, 5), counted("reflection", 1, 1)],
      ),
    ).toEqual([
      { kind: "store", role: "generation", count: 2 },
      { kind: "dispatch", role: "generation", count: 1 },
    ]);
  });

  it("credits the supervisor's commits but never a hand-off to itself", () => {
    expect(
      detectStageEvents([counted("supervisor", 1, 0)], [counted("supervisor", 2, 4)]),
    ).toEqual([{ kind: "store", role: "supervisor", count: 4 }]);
  });

  it("draws nothing for task or state changes that moved no counter", () => {
    expect(
      detectStageEvents(
        [counted("ranking", 4, 6)],
        [{ ...panel("ranking", "k2"), starts: 4, records: 6 }],
      ),
    ).toEqual([]);
  });
});
