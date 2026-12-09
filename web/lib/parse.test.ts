import { describe, expect, it } from "vitest";
import { snapshotFixture, tournamentFixture } from "./fixtures";
import {
  ParseError,
  parseApiError,
  parseCitationPage,
  parseDecisionLedger,
  parseLibraryPassageHits,
  parsePassagePage,
  parseReport,
  parseRunPage,
  parseRunPreview,
  parseRunSnapshot,
  parseSourceDetail,
  parseSourcePassageHits,
  parseSourcePage,
  parseStartedRun,
  parseTaskReasoning,
  parseTournamentFeed,
  parseUpload,
  parseUploads,
} from "./parse";

describe("parseTaskReasoning", () => {
  const task = {
    id: "task-1",
    role: "generation",
    strategy: "literature",
    state: "running",
  };
  const trace = {
    started_at: "2026-11-06T10:00:00Z",
    finished_at: "2026-11-06T10:00:02Z",
    model: "deepseek-test",
    content: "Inspect the sources first.",
    streaming: true,
  };

  it("keeps verbatim provider traces, their model metadata and the page bounds", () => {
    const detail = parseTaskReasoning({
      ok: true,
      task,
      reasoning: [trace],
      total: 4,
      offset: 0,
      limit: 1,
      through: null,
    });
    expect(detail.reasoning[0]?.content).toBe("Inspect the sources first.");
    expect(detail.reasoning[0]?.model).toBe("deepseek-test");
    expect(detail).toMatchObject({ total: 4, offset: 0, limit: 1, through: null });
  });

  it("refuses the unpaged shape instead of treating it as one whole page", () => {
    expect(() => parseTaskReasoning({ ok: true, task, reasoning: [trace] })).toThrow(
      /total/,
    );
  });

  it("rejects a trace without explicit reasoning text", () => {
    expect(() =>
      parseTaskReasoning({
        task,
        reasoning: [{ started_at: "now", finished_at: null, model: null }],
        total: 1,
        offset: 0,
        limit: 1,
        through: null,
      }),
    ).toThrow(/content/);
  });
});

describe("parseDecisionLedger", () => {
  const one = {
    id: "decision_1",
    kind: "scheduling",
    actor: "supervisor",
    reason: "Generation has the thinnest coverage of the mechanism.",
    referenced: ["task_generation_01"],
    created_at: "2026-01-01T00:00:00Z",
  };

  it("keeps the actor, reason and references of every decision", () => {
    const ledger = parseDecisionLedger({
      run_id: "run_1", total: 2, offset: 0, limit: 5, through: 2,
      decisions: [one, { ...one, id: "decision_2", actor: "reflection", referenced: [] }],
    });
    expect(ledger.run_id).toBe("run_1");
    expect(ledger.decisions).toHaveLength(2);
    expect(ledger.decisions[0]).toEqual(one);
    expect(ledger.decisions[1]?.actor).toBe("reflection");
    expect(ledger.decisions[1]?.referenced).toEqual([]);
  });

  it("keeps an unrecognised kind verbatim rather than dropping the row", () => {
    const ledger = parseDecisionLedger({
      run_id: "run_1", total: 1, offset: 0, limit: 5, through: 1,
      decisions: [{ ...one, kind: "evidence_replan" }],
    });
    expect(ledger.decisions[0]?.kind).toBe("evidence_replan");
  });

  it("rejects a decision without a reason, because the reason is the point", () => {
    const { reason: _reason, ...withoutReason } = one;
    expect(() =>
      parseDecisionLedger({ run_id: "run_1", total: 1, offset: 0, limit: 5, through: 1, decisions: [withoutReason] }),
    ).toThrow(ParseError);
  });

  it("rejects a non-string reference instead of stringifying it", () => {
    expect(() =>
      parseDecisionLedger({
        run_id: "run_1", total: 1, offset: 0, limit: 5, through: 1,
        decisions: [{ ...one, referenced: [7] }],
      }),
    ).toThrow(ParseError);
  });

  it("accepts an empty ledger: a run can start without deciding anything", () => {
    expect(parseDecisionLedger({ run_id: "run_1", total: 0, offset: 0, limit: 5, through: 0, decisions: [] }).decisions).toEqual([]);
  });
});

describe("parseRunSnapshot", () => {
  it("preserves the research brief, permissions and recorded stopping conditions", () => {
    const fixture = snapshotFixture() as { goal: Record<string, unknown>; plan: Record<string, unknown> };
    fixture.goal.rubric = { preferences: ["Prefer replication"], attributes: ["Testability"], constraints: ["No animal work"], acceptance: ["Name a measurable endpoint"] };
    fixture.goal.permissions = { network: true, execute: false, allowed_tools: ["literature.discover"] };
    fixture.plan.stopping_conditions = ["rounds_completed", "budget_exhausted"];
    const snap = parseRunSnapshot(fixture);
    expect(snap.goal).toHaveProperty("rubric", fixture.goal.rubric);
    expect(snap.goal).toHaveProperty("permissions", fixture.goal.permissions);
    expect(snap.plan).toHaveProperty("stopping_conditions", fixture.plan.stopping_conditions);
  });
  it("requires a truthful round baseline and validates each rating", () => {
    const fixture = snapshotFixture() as Record<string, unknown>;
    delete fixture.ranking_baseline;
    expect(() => parseRunSnapshot(fixture)).toThrow(/ranking_baseline/);
    fixture.ranking_baseline = { iteration: 1, ratings: { item_h7: "1412" } };
    expect(() => parseRunSnapshot(fixture)).toThrow(/ratings.item_h7/);
    fixture.ranking_baseline = null;
    expect(parseRunSnapshot(fixture).ranking_baseline).toBeNull();
  });

  it("accepts a complete snapshot and keeps every fact", () => {
    const snap = parseRunSnapshot(snapshotFixture());
    expect(snap.run.id).toBe("run_0412aa");
    expect(snap.run.state).toBe("running");
    expect(snap.goal.budget.max_iterations).toBe(4);
    expect(snap.agents).toHaveLength(2);
    expect(snap.agents[0]?.assignments?.[0]?.role).toBe("generation");
    expect(snap.agents[1]?.current?.strategy).toBe("literature");
    expect(snap.agents[1]?.current?.reasoning_preview).toBe(
      "Inspect the strongest sources before comparing the hypotheses.",
    );
    expect(snap.stats.leader?.rating).toBeCloseTo(1412.2);
    expect(snap.usage.cost_usd).toBeNull();
    expect(snap.items[0]?.review_count).toBe(3);
  });

  it("rejects a payload missing the run object", () => {
    const bad = { goal: {} };
    expect(() => parseRunSnapshot(bad)).toThrow(ParseError);
  });

  it("rejects a snapshot whose agents are not an array", () => {
    const bad = { ...(snapshotFixture() as Record<string, unknown>), agents: "nope" };
    expect(() => parseRunSnapshot(bad)).toThrow(/agents/);
  });

  it("rejects non-numeric stats instead of coercing", () => {
    const fixture = snapshotFixture() as { stats: Record<string, unknown> };
    fixture.stats.matches = "34";
    expect(() => parseRunSnapshot(fixture)).toThrow(/matches/);
  });

  it("tolerates an absent plan (a run can predate planning)", () => {
    const fixture = snapshotFixture() as Record<string, unknown>;
    fixture.plan = null;
    const snap = parseRunSnapshot(fixture);
    expect(snap.plan).toBeNull();
  });
});

describe("parseRunPage", () => {
  it("parses one page of the run listing with its bounds", () => {
    const { runs, total } = parseRunPage({
      ok: true,
      total: 12,
      offset: 0,
      limit: 1,
      runs: [
        {
          id: "run_1",
          state: "completed",
          stop_condition: "deliverable_satisfied",
          iterations: 1,
          question: "q",
          mode: "task",
          created_at: "2026-10-04T14:00:00Z",
          updated_at: "2026-10-04T14:05:00Z",
          queue_position: null,
          paused_since: null,
        },
      ],
    });
    expect(total).toBe(12);
    expect(runs).toHaveLength(1);
    expect(runs[0]?.state).toBe("completed");
    expect(runs[0]?.stop_condition).toBe("deliverable_satisfied");
  });

  it("rejects a listing without a runs array", () => {
    expect(() => parseRunPage({ ok: true, total: 0, offset: 0, limit: 10 })).toThrow(
      ParseError,
    );
  });
});

describe("parseSourcePage", () => {
  it("parses sources with origin and access facts", () => {
    const { sources } = parseSourcePage({
      ok: true,
      total: 1,
      offset: 0,
      limit: 20,
      sources: [
        {
          id: "src_1",
          run_id: "run_1",
          origin: { kind: "local_file", at: "paper.pdf" },
          title: "A paper",
          authors: "Cho et al.",
          date: "2023",
          identifier: null,
          retrieved_at: "2026-10-04T14:00:00Z",
          content_hash: "abc123",
          access: "full_text",
          access_limitations: null,
          text_artifact: "art_1",
        },
      ],
    });
    expect(sources[0]?.access).toBe("full_text");
    expect(sources[0]?.origin).toEqual({ kind: "local_file", at: "paper.pdf" });
  });

  it("accepts the inline 'supplied' origin which has no location", () => {
    const { sources } = parseSourcePage({
      ok: true,
      total: 1,
      offset: 0,
      limit: 20,
      sources: [
        {
          id: "src_2",
          run_id: "run_1",
          origin: { kind: "supplied" },
          title: null,
          authors: null,
          date: null,
          identifier: null,
          retrieved_at: "2026-10-04T14:00:00Z",
          content_hash: "def",
          access: "metadata_only",
          access_limitations: "pasted text only",
          text_artifact: null,
        },
      ],
    });
    expect(sources[0]?.origin).toEqual({ kind: "supplied", at: null });
  });
});

describe("parseReport", () => {
  it("returns markdown and the optional manifest", () => {
    const report = parseReport({
      ok: true,
      run_id: "run_1",
      markdown: "# Report\n",
      manifest: { state: "completed", partial: false },
    });
    expect(report.markdown).toContain("# Report");
    expect(report.manifest).toEqual({ state: "completed", partial: false });
  });

  it("requires markdown to be a string", () => {
    expect(() => parseReport({ ok: true, run_id: "r", markdown: 7 })).toThrow(/markdown/);
  });
});

describe("parseStartedRun and parseApiError", () => {
  it("extracts the new run id", () => {
    expect(parseStartedRun({ ok: true, run_id: "run_9" })).toBe("run_9");
  });

  it("reads the stable error body shape", () => {
    const err = parseApiError({ ok: false, error: "goal must not be empty", kind: "validation" });
    expect(err).toEqual({ error: "goal must not be empty", kind: "validation" });
  });

  it("falls back to an unknown kind for non-conforming bodies", () => {
    const err = parseApiError("<html>502</html>");
    expect(err.kind).toBe("unknown");
    expect(err.error.length).toBeGreaterThan(0);
  });

  it("describes an empty or null body instead of stringifying it", () => {
    for (const body of [null, undefined]) {
      const err = parseApiError(body);
      expect(err.kind).toBe("unknown");
      expect(err.error).toBe("unrecognized error response");
    }
  });
});

function sourcePayload(): Record<string, unknown> {
  return {
    id: "src_1",
    run_id: "run_1",
    origin: { kind: "url", at: "https://example.org/p" },
    title: "A paper",
    authors: null,
    date: null,
    identifier: null,
    retrieved_at: "2026-10-04T14:00:00Z",
    content_hash: "abc123",
    access: "full_text",
    access_limitations: null,
    text_artifact: "art_1",
  };
}

describe("parseSourceDetail", () => {
  it("parses the source record with its passage count", () => {
    const detail = parseSourceDetail({
      ok: true,
      run_id: "run_1",
      source: sourcePayload(),
      passage_count: 12,
    });
    expect(detail.run_id).toBe("run_1");
    expect(detail.source.id).toBe("src_1");
    expect(detail.passage_count).toBe(12);
  });

  it("rejects a non-numeric passage count", () => {
    expect(() =>
      parseSourceDetail({
        ok: true,
        run_id: "run_1",
        source: sourcePayload(),
        passage_count: "12",
      }),
    ).toThrow(/passage_count/);
  });
});

describe("parsePassagePage", () => {
  it("parses a browse page with its totals and byte offsets", () => {
    const page = parsePassagePage({
      ok: true,
      run_id: "run_1",
      source_id: "src_1",
      total: 40,
      offset: 20,
      limit: 20,
      passages: [{ seq: 20, byte_start: 100, byte_end: 180, text: "…" }],
    });
    expect(page.total).toBe(40);
    expect(page.offset).toBe(20);
    expect(page.passages[0]?.byte_end).toBe(180);
  });

  it("rejects a passage without byte offsets", () => {
    expect(() =>
      parsePassagePage({
        ok: true,
        total: 1,
        offset: 0,
        limit: 20,
        passages: [{ seq: 0, text: "x" }],
      }),
    ).toThrow(/byte_start/);
  });
});

describe("parseSourcePassageHits", () => {
  it("parses ranked hits with snippet and score", () => {
    const hits = parseSourcePassageHits({
      ok: true,
      query: "heat",
      passages: [
        {
          source_id: "src_1",
          seq: 3,
          byte_start: 10,
          byte_end: 90,
          text: "full passage",
          snippet: "…heat…",
          score: 1.25,
        },
      ],
    });
    expect(hits[0]?.score).toBeCloseTo(1.25);
    expect(hits[0]?.snippet).toContain("heat");
  });
});

describe("parseLibraryPassageHits", () => {
  it("parses owner-wide hits naming run and source", () => {
    const hits = parseLibraryPassageHits({
      ok: true,
      query: "heat",
      passages: [
        {
          run_id: "run_1",
          source_id: "src_1",
          source_title: "A paper",
          seq: 3,
          byte_start: 10,
          byte_end: 90,
          text: "full passage",
          snippet: "…heat…",
          score: 1.25,
        },
      ],
    });
    expect(hits[0]?.run_id).toBe("run_1");
    expect(hits[0]?.source_title).toBe("A paper");
  });

  it("tolerates an untitled source", () => {
    const hits = parseLibraryPassageHits({
      ok: true,
      query: "x",
      passages: [
        {
          run_id: "run_1",
          source_id: "src_1",
          source_title: null,
          seq: 0,
          byte_start: 0,
          byte_end: 5,
          text: "x",
          snippet: "x",
          score: 0.5,
        },
      ],
    });
    expect(hits[0]?.source_title).toBeNull();
  });
});

describe("parseCitationPage", () => {
  it("parses each of the three honest resolution shapes", () => {
    const { citations } = parseCitationPage({
      ok: true,
      total: 3,
      offset: 0,
      limit: 20,
      run_id: "run_1",
      citations: [
        {
          origin: { kind: "deliverable_claim", basis: "source_reported" },
          claim: "the alloy melts at 900K",
          source_id: "src_1",
          source_title: "A paper",
          locator: "chars 10..90",
          resolution: {
            kind: "span",
            start: 10,
            end: 90,
            text: "the exact cited bytes",
            truncated: false,
          },
        },
        {
          origin: { kind: "review_observation", review_id: "rev_1" },
          claim: "figure 3 contradicts this",
          source_id: "src_1",
          source_title: null,
          locator: "p. 4",
          resolution: { kind: "source_locator" },
        },
        {
          origin: { kind: "deliverable_claim", basis: "model_asserted" },
          claim: "ghost claim",
          source_id: "src_404",
          source_title: null,
          locator: null,
          resolution: {
            kind: "unresolved",
            reason: "the cited source src_404 is not recorded by this run",
          },
        },
      ],
    });
    expect(citations).toHaveLength(3);
    expect(citations[0]?.resolution).toEqual({
      kind: "span",
      start: 10,
      end: 90,
      text: "the exact cited bytes",
      truncated: false,
    });
    expect(citations[1]?.origin).toEqual({
      kind: "review_observation",
      review_id: "rev_1",
    });
    expect(citations[2]?.resolution.kind).toBe("unresolved");
  });

  it("rejects an unknown resolution kind instead of guessing", () => {
    expect(() =>
      parseCitationPage({
        ok: true,
        total: 1,
        offset: 0,
        limit: 20,
        citations: [
          {
            origin: { kind: "deliverable_claim", basis: "source_reported" },
            claim: "c",
            source_id: "s",
            source_title: null,
            locator: null,
            resolution: { kind: "approximate", text: "fabricated" },
          },
        ],
      }),
    ).toThrow(/resolution/);
  });

  it("rejects an unknown origin kind", () => {
    expect(() =>
      parseCitationPage({
        ok: true,
        total: 1,
        offset: 0,
        limit: 20,
        citations: [
          {
            origin: { kind: "vibes" },
            claim: "c",
            source_id: "s",
            source_title: null,
            locator: null,
            resolution: { kind: "source_locator" },
          },
        ],
      }),
    ).toThrow(/origin/);
  });
});

describe("parseUpload and parseUploads", () => {
  const uploadWire = {
    id: "upl_1",
    file_name: "notes.txt",
    size_bytes: 9,
    content_hash: "abc123",
    created_at: "2026-10-08T10:00:00Z",
  };

  it("parses a single upload from the create envelope", () => {
    const upload = parseUpload({ ok: true, upload: uploadWire });
    expect(upload).toEqual(uploadWire);
  });

  it("parses the uploads listing", () => {
    const uploads = parseUploads({ ok: true, uploads: [uploadWire] });
    expect(uploads).toHaveLength(1);
    expect(uploads[0]?.id).toBe("upl_1");
  });

  it("rejects an upload without an id or with a non-numeric size", () => {
    expect(() =>
      parseUpload({ ok: true, upload: { ...uploadWire, id: undefined } }),
    ).toThrow(/id/);
    expect(() =>
      parseUpload({ ok: true, upload: { ...uploadWire, size_bytes: "9" } }),
    ).toThrow(/size_bytes/);
  });

  it("rejects a listing without an uploads array", () => {
    expect(() => parseUploads({ ok: true })).toThrow(ParseError);
  });
});

describe("parseRunPreview", () => {
  const previewWire = {
    ok: true,
    dry_run: true,
    plan: {
      roles: ["generation", "reflection"],
      methods: ["grounded hypothesis generation", "source-grounded review"],
      rationale: "task mode uses only the necessary roles",
    },
    inputs: ["https://example.org/a.pdf", "notes.txt"],
    permissions: {
      network: true,
      execute: false,
      allowed_tools: ["search:arxiv"],
    },
    budget: {
      max_model_calls: 200,
      max_iterations: 10,
      max_debate_turns: 1,
      max_acquisitions: 8,
    },
  };

  it("keeps the plan, inputs, permissions, and budget facts", () => {
    const preview = parseRunPreview(previewWire);
    expect(preview.plan.roles).toEqual(["generation", "reflection"]);
    expect(preview.plan.rationale).toMatch(/necessary roles/);
    expect(preview.inputs).toHaveLength(2);
    expect(preview.permissions.network).toBe(true);
    expect(preview.permissions.execute).toBe(false);
    expect(preview.permissions.allowed_tools).toEqual(["search:arxiv"]);
    expect(preview.budget.max_debate_turns).toBe(1);
  });

  it("rejects a preview without a plan", () => {
    expect(() => parseRunPreview({ ok: true, dry_run: true })).toThrow(/plan/);
  });

  it("rejects non-boolean permissions instead of coercing", () => {
    const bad = {
      ...previewWire,
      permissions: { ...previewWire.permissions, execute: "no" },
    };
    expect(() => parseRunPreview(bad)).toThrow(/execute/);
  });
});

describe("queue position and provider wait on the run meta", () => {
  it("keeps a queued run's position", () => {
    const fixture = snapshotFixture() as { run: Record<string, unknown> };
    fixture.run.state = "queued";
    fixture.run.queue_position = 3;
    fixture.run.started_at = null;
    const snap = parseRunSnapshot(fixture);
    expect(snap.run.state).toBe("queued");
    expect(snap.run.queue_position).toBe(3);
    expect(snap.run.started_at).toBeNull();
    expect(snap.run.paused_secs).toBe(0);
    expect(snap.run.provider_wait).toBeNull();
  });

  it("keeps the provider-wait facts of a running head", () => {
    const fixture = snapshotFixture() as { run: Record<string, unknown> };
    fixture.run.paused_secs = 12;
    fixture.run.provider_wait = { since: "2026-10-04T14:03:00Z" };
    const snap = parseRunSnapshot(fixture);
    expect(snap.run.paused_secs).toBe(12);
    expect(snap.run.provider_wait).toEqual({
      since: "2026-10-04T14:03:00Z",
    });
  });

  it("keeps a queued run's derived ETA and rejects a missing one", () => {
    const fixture = snapshotFixture() as { run: Record<string, unknown> };
    fixture.run.state = "queued";
    fixture.run.queue_position = 2;
    fixture.run.started_at = null;
    fixture.run.eta_seconds = 3600;
    const snap = parseRunSnapshot(fixture);
    expect(snap.run.eta_seconds).toBe(3600);
    delete fixture.run.eta_seconds;
    expect(() => parseRunSnapshot(fixture)).toThrow(/eta_seconds/);
  });

  it("rejects a snapshot that omits the queue position field", () => {
    const fixture = snapshotFixture() as { run: Record<string, unknown> };
    delete fixture.run.queue_position;
    expect(() => parseRunSnapshot(fixture)).toThrow(/queue_position/);
  });

  it("rejects a provider wait without a since instant", () => {
    const fixture = snapshotFixture() as { run: Record<string, unknown> };
    fixture.run.provider_wait = { note: null };
    expect(() => parseRunSnapshot(fixture)).toThrow(/provider_wait\.since/);
  });

  it("rejects a snapshot that omits the settled wait seconds", () => {
    const fixture = snapshotFixture() as { run: Record<string, unknown> };
    delete fixture.run.paused_secs;
    expect(() => parseRunSnapshot(fixture)).toThrow(/paused_secs/);
  });
});

describe("parseRunPage with queue facts", () => {
  it("keeps queue position and the open provider wait", () => {
    const { runs } = parseRunPage({
      total: 2,
      offset: 0,
      limit: 10,
      runs: [
        {
          id: "run_q",
          state: "queued",
          stop_condition: null,
          iterations: 0,
          question: "q",
          mode: "task",
          created_at: "2026-10-04T14:00:00Z",
          updated_at: "2026-10-04T14:00:00Z",
          queue_position: 2,
          paused_since: null,
        },
        {
          id: "run_w",
          state: "running",
          stop_condition: null,
          iterations: 0,
          question: "w",
          mode: "task",
          created_at: "2026-10-04T14:00:00Z",
          updated_at: "2026-10-04T14:00:00Z",
          queue_position: null,
          paused_since: "2026-10-04T14:05:00Z",
        },
      ],
    });
    expect(runs[0]?.queue_position).toBe(2);
    expect(runs[0]?.paused_since).toBeNull();
    expect(runs[1]?.queue_position).toBeNull();
    expect(runs[1]?.paused_since).toBe("2026-10-04T14:05:00Z");
  });
});

describe("a queued follower's view of the head's provider wait", () => {
  it("keeps the one bit a queued run is told", () => {
    const fixture = snapshotFixture() as { run: Record<string, unknown> };
    fixture.run.state = "queued";
    fixture.run.queue_position = 2;
    fixture.run.started_at = null;
    fixture.run.queue_provider_waiting = true;
    const snap = parseRunSnapshot(fixture);
    expect(snap.run.provider_wait).toBeNull();
    expect(snap.run.queue_provider_waiting).toBe(true);
  });

  it("keeps an explicit false", () => {
    const fixture = snapshotFixture() as { run: Record<string, unknown> };
    fixture.run.queue_provider_waiting = false;
    expect(parseRunSnapshot(fixture).run.queue_provider_waiting).toBe(false);
  });

  it("rejects a snapshot that omits the field", () => {
    const fixture = snapshotFixture() as { run: Record<string, unknown> };
    delete fixture.run.queue_provider_waiting;
    expect(() => parseRunSnapshot(fixture)).toThrow(/run\.queue_provider_waiting/);
  });

  it("rejects a null or non-boolean value instead of coercing", () => {
    const fixture = snapshotFixture() as { run: Record<string, unknown> };
    fixture.run.queue_provider_waiting = null;
    expect(() => parseRunSnapshot(fixture)).toThrow(/queue_provider_waiting/);
    fixture.run.queue_provider_waiting = "true";
    expect(() => parseRunSnapshot(fixture)).toThrow(/queue_provider_waiting/);
    fixture.run.queue_provider_waiting = { since: "2026-10-04T14:03:00Z", note: null };
    expect(() => parseRunSnapshot(fixture)).toThrow(/queue_provider_waiting/);
  });
});

describe("parseTournamentFeed", () => {
  it("carries every match fact through, including both rating movements", () => {
    const feed = parseTournamentFeed(tournamentFixture());
    expect(feed.run_id).toBe("run_0412aa");
    expect(feed.matches).toHaveLength(2);
    const decided = feed.matches[1]!;
    const declined = feed.matches[0]!;
    expect(decided.outcome).toBe("win_a");
    expect(decided.first.rating_before).toBe(1200);
    expect(decided.first.rating_after).toBe(1216);
    expect(decided.first.delta).toBe(16);
    expect(decided.second.delta).toBe(-16);
    expect(decided.order_randomized).toBe(true);
    expect(decided.produced_by).toBe("task_m01");
    expect(declined.outcome).toBe("insufficient_basis");
    expect(declined.first.delta).toBe(0);
    expect(declined.produced_by).toBeNull();
  });

  it("rejects an outcome or method outside the recorded vocabulary", () => {
    const outcome = tournamentFixture() as { matches: Array<Record<string, unknown>> };
    outcome.matches[0]!.outcome = "win";
    expect(() => parseTournamentFeed(outcome)).toThrow(/matches\[0\]\.outcome/);

    const method = tournamentFixture() as { matches: Array<Record<string, unknown>> };
    method.matches[0]!.method = "tournament";
    expect(() => parseTournamentFeed(method)).toThrow(/matches\[0\]\.method/);
  });

  it("refuses a match with no rationale rather than inventing one", () => {
    const fixture = tournamentFixture() as { matches: Array<Record<string, unknown>> };
    delete fixture.matches[0]!.rationale;
    expect(() => parseTournamentFeed(fixture)).toThrow(/rationale/);
  });

  it("names the missing side field in the path", () => {
    const fixture = tournamentFixture() as {
      matches: Array<{ second: Record<string, unknown> }>;
    };
    delete fixture.matches[0]!.second.delta;
    expect(() => parseTournamentFeed(fixture)).toThrow(/matches\[0\]\.second\.delta/);
  });

  it("rejects a feed that is not an object with a matches array", () => {
    expect(() => parseTournamentFeed(null)).toThrow(ParseError);
    expect(() => parseTournamentFeed({ run_id: "run_0412aa", total: 0, offset: 0, limit: 5, through: 0 })).toThrow(/matches/);
  });
});
