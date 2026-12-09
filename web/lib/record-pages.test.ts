import { describe, expect, it } from "vitest";
import { snapshotFixture, tournamentFixture } from "./fixtures";
import {
  ParseError,
  parseCandidateHistory,
  parseCandidatePage,
  parseCitationPage,
  parseDecisionLedger,
  parseRunPage,
  parseSourcePage,
  parseTaskReasoning,
  parseTournamentFeed,
} from "./parse";

const matches = (tournamentFixture() as { matches: unknown[] }).matches;
const items = (snapshotFixture() as { items: unknown[] }).items;
const decision = {
  id: "d1",
  kind: "scheduling",
  actor: "supervisor",
  reason: "Recorded choice",
  referenced: [],
  created_at: "2026-01-01T00:00:00Z",
};

for (const contract of [
  {
    name: "matches",
    field: "matches",
    parse: parseTournamentFeed,
    rows: matches,
  },
  {
    name: "decisions",
    field: "decisions",
    parse: parseDecisionLedger,
    rows: [decision],
  },
  {
    name: "candidates",
    field: "items",
    parse: parseCandidatePage,
    rows: items,
  },
])
  describe(`${contract.name} page contract`, () => {
    function page() {
      return {
        run_id: "run_test",
        total: contract.rows.length,
        offset: 0,
        limit: 5,
        through: contract.field === "items" ? null : 7,
        [contract.field]: contract.rows,
      };
    }

    it("retains the exact server bounds alongside only the requested records", () => {
      expect(contract.parse(page())).toMatchObject({
        total: contract.rows.length,
        offset: 0,
        limit: 5,
      });
    });

    it("rejects a legacy unbounded payload without page metadata", () => {
      expect(() =>
        contract.parse({ run_id: "run_test", [contract.field]: contract.rows }),
      ).toThrow(ParseError);
    });

    it("rejects fractional, unsafe, negative, or overlarge page metadata", () => {
      for (const invalid of [
        { total: -1 },
        { offset: 0.5 },
        { total: Number.MAX_SAFE_INTEGER + 1 },
        { limit: 0 },
        { limit: 101 },
        { through: -1 },
        { through: 1.5 },
      ]) {
        expect(() => contract.parse({ ...page(), ...invalid })).toThrow(
          ParseError,
        );
      }
    });

    it("rejects a short or excessive body instead of pretending it is a real page", () => {
      expect(() => contract.parse({ ...page(), total: 10 })).toThrow(
        ParseError,
      );
      expect(() =>
        contract.parse({
          ...page(),
          limit: 1,
          [contract.field]: Array(6).fill(contract.rows[0]),
        }),
      ).toThrow(ParseError);
    });

    it("validates the actual row rather than merely trusting pagination fields", () => {
      expect(() =>
        contract.parse({ ...page(), total: 1, [contract.field]: [{}] }),
      ).toThrow(ParseError);
    });
  });

// Listings that carry bounds but no insertion watermark.
for (const contract of [
  { name: "runs", field: "runs", parse: parseRunPage },
  { name: "sources", field: "sources", parse: parseSourcePage },
  { name: "citations", field: "citations", parse: parseCitationPage },
])
  describe(`${contract.name} listing contract`, () => {
    it("accepts an empty page that states its bounds", () => {
      expect(
        contract.parse({ total: 40, offset: 40, limit: 20, [contract.field]: [] }),
      ).toMatchObject({ total: 40, offset: 40, limit: 20 });
    });

    it("rejects the legacy unbounded listing", () => {
      expect(() => contract.parse({ ok: true, [contract.field]: [] })).toThrow(
        ParseError,
      );
    });

    it("rejects a body shorter than the page it declares", () => {
      expect(() =>
        contract.parse({ total: 3, offset: 0, limit: 20, [contract.field]: [] }),
      ).toThrow(ParseError);
    });
  });

describe("candidate history page contract", () => {
  const page = {
    run_id: "run_test",
    item_id: "item_a",
    title: "Alpha",
    matches: [],
    total: 6,
    offset: 10,
    limit: 5,
    through: null,
    tally: { won: 3, lost: 2, drew: 0, unresolved: 1 },
  };

  it("keeps the bounds and the tally of every match", () => {
    expect(parseCandidateHistory(page)).toMatchObject({
      total: 6,
      offset: 10,
      tally: { won: 3, lost: 2, drew: 0, unresolved: 1 },
    });
  });

  it("rejects a history without bounds, a watermark field, or a whole tally", () => {
    for (const invalid of [
      { ...page, total: undefined },
      { ...page, through: undefined },
      { ...page, tally: undefined },
      { ...page, tally: { won: 3, lost: 2, drew: 0 } },
      { ...page, tally: { ...page.tally, lost: -1 } },
    ]) {
      expect(() => parseCandidateHistory(invalid)).toThrow(ParseError);
    }
  });
});

describe("task reasoning page contract", () => {
  it("rejects a page whose traces are not the slice it declares", () => {
    expect(() =>
      parseTaskReasoning({
        task: { id: "t", role: "generation", strategy: "s", state: "done" },
        reasoning: [],
        total: 2,
        offset: 0,
        limit: 1,
        through: null,
      }),
    ).toThrow(ParseError);
  });
});
