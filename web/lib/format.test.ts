import { describe, expect, it } from "vitest";
import {
  elapsedBetween,
  etaClockUtc,
  formatClock,
  formatDelta,
  formatElo,
  formatModelIdentity,
  pausedNote,
  queueNote,
  queuedNote,
  rankingMethod,
  roundLabel,
  shortRunId,
  stateLabel,
} from "./format";

describe("formatClock", () => {
  it("renders mm:ss under an hour", () => {
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(257)).toBe("04:17");
    expect(formatClock(3599)).toBe("59:59");
  });

  it("renders h:mm:ss from one hour", () => {
    expect(formatClock(3600)).toBe("1:00:00");
    expect(formatClock(3661)).toBe("1:01:01");
  });

  it("clamps negative inputs to zero", () => {
    expect(formatClock(-5)).toBe("00:00");
  });
});

describe("elapsedBetween", () => {
  it("returns whole seconds between two RFC-3339 instants", () => {
    expect(
      elapsedBetween("2026-10-04T14:00:00Z", "2026-10-04T14:04:17Z"),
    ).toBe(257);
  });

  it("returns null when either timestamp is unparsable", () => {
    expect(elapsedBetween("junk", "2026-10-04T14:04:17Z")).toBeNull();
  });
});

describe("shortRunId", () => {
  it("keeps the last four characters of the raw id", () => {
    expect(shortRunId("run_20cda5713eeb4401a5267e0c73836b33")).toBe("6b33");
  });

  it("falls back to the whole id when it is short", () => {
    expect(shortRunId("r1")).toBe("r1");
  });
});

describe("rankingMethod", () => {
  it("is tournament when debates may run multiple turns", () => {
    expect(rankingMethod(5)).toBe("tournament");
  });

  it("is simple when debates are capped at one turn", () => {
    expect(rankingMethod(1)).toBe("simple");
  });
});

describe("roundLabel", () => {
  it("shows the live round for a running run", () => {
    expect(roundLabel("running", 1, 4)).toBe("round 2 of 4");
  });

  it("never exceeds the budgeted rounds", () => {
    expect(roundLabel("running", 4, 4)).toBe("round 4 of 4");
  });

  it("shows completed rounds for a finished run", () => {
    expect(roundLabel("completed", 3, 4)).toBe("3 of 4 rounds");
  });
});

describe("stateLabel", () => {
  it("humanizes the kebab-case run states", () => {
    expect(stateLabel("running")).toBe("running");
    expect(stateLabel("budget-exhausted")).toBe("budget exhausted");
  });
});

describe("formatElo", () => {
  it("rounds to a whole number as the figure does", () => {
    expect(formatElo(1412.23)).toBe("1412");
  });
});

describe("formatModelIdentity", () => {
  it("removes an infrastructure host from slash-qualified models", () => {
    expect(formatModelIdentity("RCP-AIaaS/deepseek-ai/DeepSeek-V4.1-Flash-1017")).toBe(
      "deepseek-ai/DeepSeek-V4.1-Flash-1017",
    );
    expect(formatModelIdentity("RCP-AIaaS/zai-org/GLM-5.3-Flash")).toBe(
      "zai-org/GLM-5.3-Flash",
    );
  });

  it("supports colon-qualified hosts and preserves model identities", () => {
    expect(formatModelIdentity("openrouter:anthropic/claude-sonnet-4")).toBe(
      "anthropic/claude-sonnet-4",
    );
    expect(formatModelIdentity("openrouter:org/team/model")).toBe("org/team/model");
    expect(formatModelIdentity("deepseek-ai/DeepSeek-V4.1")).toBe(
      "deepseek-ai/DeepSeek-V4.1",
    );
    expect(formatModelIdentity("org/team/model")).toBe("org/team/model");
    expect(formatModelIdentity("local-model")).toBe("local-model");
  });
});

describe("queue and provider-wait labels", () => {
  it("labels a queued run as queued, never as failed", () => {
    expect(stateLabel("queued")).toBe("queued");
    expect(roundLabel("queued", 0, 4)).toBe("queued");
  });

  it("says how many runs are ahead", () => {
    expect(queueNote(1)).toBe("next to start");
    expect(queueNote(2)).toBe("1 run ahead");
    expect(queueNote(4)).toBe("3 runs ahead");
  });

  it("formats the queue ETA as a UTC clock, only with a real basis", () => {
    const eta = etaClockUtc(3600);
    expect(eta).toMatch(/^\d{2}:\d{2} UTC$/);
    expect(etaClockUtc(null)).toBeNull();
    expect(etaClockUtc(0)).toBeNull();
    expect(etaClockUtc(-5)).toBeNull();
  });

  it("phrases the queued note from the place and the ETA basis", () => {
    expect(queuedNote(1, null)).toBe(
      "You are next; it starts as soon as a slot frees.",
    );
    expect(queuedNote(3, null)).toBe(
      "Position 3: 2 runs ahead. Starts when the runs ahead finish.",
    );
    const withEta = queuedNote(1, 3600);
    expect(withEta).toMatch(
      /^You are next; it typically starts around \d{2}:\d{2} UTC\.$/,
    );
    const withEtaBehind = queuedNote(2, 7200);
    expect(withEtaBehind).toMatch(
      /^Position 2: 1 run ahead; typically starts around \d{2}:\d{2} UTC\.$/,
    );
  });

  it("phrases the paused note without any failure detail", () => {
    const note = pausedNote();
    expect(note).toContain("keeps its place");
    expect(note).toContain("resumes automatically");
    expect(note.toLowerCase()).not.toContain("provider");
    expect(note).not.toMatch(/HTTP|50\d|429/);
  });
});

describe("formatDelta", () => {
  it("signs both directions and keeps one decimal", () => {
    expect(formatDelta(16)).toBe("+16");
    expect(formatDelta(-16)).toBe("-16");
    expect(formatDelta(7.25)).toBe("+7.3");
    expect(formatDelta(-0.4)).toBe("-0.4");
  });

  it("prints a verdict that moved nothing as a plain zero", () => {
    expect(formatDelta(0)).toBe("0");
    expect(formatDelta(-0.04)).toBe("0");
  });
});
