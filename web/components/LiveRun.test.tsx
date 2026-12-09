import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { snapshotFixture, tournamentFixture } from "@/lib/fixtures";
import { parseRunSnapshot } from "@/lib/parse";
import { LiveRun } from "./LiveRun";

/**
 * jsdom has no EventSource; this stand-in records instances so tests can
 * push named events through the real hook wiring.
 */
class FakeEventSource {
  static instances: FakeEventSource[] = [];
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSED = 2;

  url: string;
  readyState = 0;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  listeners = new Map<string, Array<(event: MessageEvent<string>) => void>>();
  closed = false;

  constructor(url: string) {
    this.url = url;
    FakeEventSource.instances.push(this);
  }

  addEventListener(
    name: string,
    handler: (event: MessageEvent<string>) => void,
  ) {
    const list = this.listeners.get(name) ?? [];
    list.push(handler);
    this.listeners.set(name, list);
  }

  emit(name: string, data: string) {
    for (const handler of this.listeners.get(name) ?? []) {
      handler({ data } as MessageEvent<string>);
    }
  }

  close() {
    this.closed = true;
    this.readyState = FakeEventSource.CLOSED;
  }
}

const initial = parseRunSnapshot(snapshotFixture());

beforeEach(() => {
  FakeEventSource.instances = [];
  vi.stubGlobal("EventSource", FakeEventSource);
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL): Promise<Response> => {
      const url = String(input);
      if (url.includes("/tournament")) {
        const fixture = tournamentFixture() as {
          run_id: string;
          matches: unknown[];
        };
        return new Response(
          JSON.stringify({
            ok: true,
            tournament: {
              ...fixture,
              total: fixture.matches.length,
              offset: 0,
              limit: 5,
              through: fixture.matches.length,
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.includes("/decisions")) {
        return new Response(
          JSON.stringify({
            ok: true,
            ledger: {
              run_id: "run_0412aa",
              total: 1,
              offset: 0,
              limit: 5,
              through: null,
              decisions: [
                {
                  id: "dec_01",
                  actor: "supervisor",
                  kind: "scheduling",
                  reason: "Dispatch ranking debate between top two hypotheses.",
                  referenced: ["item_1", "item_2"],
                  created_at: "2026-10-04T14:03:00Z",
                },
              ],
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.includes("/reasoning")) {
        return new Response(
          JSON.stringify({
            ok: true,
            task: {
              id: "task_01",
              role: "generation",
              state: "running",
              strategy: "literature_exploration",
              iteration: 2,
              started_at: "2026-10-04T14:03:10Z",
              finished_at: null,
            },
            reasoning: [
              {
                started_at: "2026-10-04T14:03:12Z",
                finished_at: null,
                model: "openai/gpt-5",
                content: "Comparing IRE1alpha splicing kinetics across resistant clones.",
                streaming: true,
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          ok: true,
          candidates: {
            run_id: "run_0412aa",
            total: initial.items.length,
            offset: 0,
            limit: 5,
            through: null,
            items: initial.items,
          },
        }),
        {
          status: 200,
          headers: { "content-type": "application/json" },
        },
      );
    },
  );
});

afterEach(async () => {
  await act(async () => {});
  vi.unstubAllGlobals();
});

describe("LiveRun", () => {
  it("renders the streamlined Apple HIG dashboard with interactive arena, top-five overview, and segmented records", async () => {
    render(<LiveRun runId="run_0412aa" initial={initial} />);

    // Sticky header facts
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Which mechanisms could explain acquired resistance?",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("tournament")).toBeInTheDocument();
    expect(screen.getAllByText("round 2 of 4").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();

    // Interactive agent arena comes first, with no legacy architecture clutter
    const stage = screen.getByRole("region", {
      name: "Interactive research team",
    });
    const overview = screen.getByRole("region", {
      name: "Top five candidates",
    });
    expect(
      stage.compareDocumentPosition(overview) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      screen.queryByRole("region", { name: "Research system" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Fig\. run/)).not.toBeInTheDocument();

    // Glanceable top-five candidates
    expect(overview).toHaveTextContent("1,412");
    expect(overview).toHaveTextContent("+16");

    // Segmented control switches cleanly between Matches, Candidates, and Decisions
    const tablist = screen.getByRole("tablist", { name: "Record views" });
    const matchesTab = within(tablist).getByRole("tab", { name: /Matches/i });
    const candidatesTab = within(tablist).getByRole("tab", {
      name: /Candidates/i,
    });
    const decisionsTab = within(tablist).getByRole("tab", {
      name: /Decisions/i,
    });
    expect(matchesTab).toHaveAttribute("aria-selected", "true");
    expect(candidatesTab).toHaveAttribute("aria-selected", "false");
    expect(decisionsTab).toHaveAttribute("aria-selected", "false");

    // Open Matches on demand
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Open match log" }));
    });
    expect(screen.getByText(/first side won/i)).toBeInTheDocument();

    // Switch to Candidates and open
    fireEvent.click(candidatesTab);
    expect(candidatesTab).toHaveAttribute("aria-selected", "true");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Open candidates" }));
    });
    expect(screen.getByText(/1\. XBP1 splicing escape/)).toBeInTheDocument();
    expect(screen.getByText(/elo 1412, 9 matches/)).toBeInTheDocument();

    // Switch to Decisions and open
    fireEvent.click(decisionsTab);
    expect(decisionsTab).toHaveAttribute("aria-selected", "true");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Open decisions" }));
    });
    expect(
      screen.getByText(/Dispatch ranking debate between top two hypotheses/i),
    ).toBeInTheDocument();
  });

  it("does not prefetch record tables on mount until explicitly opened", () => {
    const reads = vi.spyOn(globalThis, "fetch");
    render(<LiveRun runId="run_0412aa" initial={initial} />);
    expect(reads).not.toHaveBeenCalled();
    reads.mockRestore();
  });

  it("heads the records without a mode pill, whatever the run's mode", () => {
    const snapshot = parseRunSnapshot(snapshotFixture());
    snapshot.goal.mode = "task";
    render(<LiveRun runId={snapshot.run.id} initial={snapshot} />);
    expect(
      screen.getByRole("heading", { name: "Tournament & records" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Bounded task")).not.toBeInTheDocument();
    expect(screen.queryByText("Research tournament")).not.toBeInTheDocument();
  });

  it("applies streamed snapshots and settles on the end event", async () => {
    render(<LiveRun runId="run_0412aa" initial={initial} />);
    const source = FakeEventSource.instances[0];
    expect(source).toBeDefined();
    expect(source!.url).toBe("/api/runs/run_0412aa/events");

    const finished = snapshotFixture() as {
      run: Record<string, unknown>;
      stats: Record<string, unknown>;
    };
    finished.run.state = "completed";
    finished.run.stop_condition = "deliverable_satisfied";

    await act(async () => {
      source!.emit("snapshot", JSON.stringify(finished));
      source!.emit("end", "{}");
    });

    expect(
      screen.getByRole("heading", { name: "Completed" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/deliverable satisfied/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Stop" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Human report" }),
    ).toBeInTheDocument();
    expect(source!.closed).toBe(true);
  });

  it("omits unknown cost in the finished banner but shows a recorded value", () => {
    const finished = snapshotFixture() as {
      run: Record<string, unknown>;
      usage: Record<string, unknown>;
    };
    finished.run.state = "completed";
    finished.run.stop_condition = "deliverable_satisfied";
    const { unmount } = render(
      <LiveRun runId="run_0412aa" initial={parseRunSnapshot(finished)} />,
    );

    const banner = screen.getByRole("heading", { name: "Completed" }).closest(".empty-state");
    expect(banner).toHaveTextContent("12 model calls, 48,000 tokens.");
    expect(banner).not.toHaveTextContent(/cost/i);

    finished.usage.cost_usd = 0.25;
    unmount();
    render(<LiveRun runId="run_0412aa" initial={parseRunSnapshot(finished)} />);
    const knownBanner = screen.getByRole("heading", { name: "Completed" }).closest(".empty-state");
    expect(knownBanner).toHaveTextContent("$0.2500");
  });

  it.each([
    ["budget-exhausted", "Budget exhausted"],
    ["cancelled", "Cancelled"],
    ["failed", "Failed"],
  ])("uses a concise heading for the %s status", (state, heading) => {
    const finished = snapshotFixture() as { run: Record<string, unknown> };
    finished.run.state = state;
    finished.run.stop_condition = "model_call_budget_reached";

    render(<LiveRun runId="run_0412aa" initial={parseRunSnapshot(finished)} />);

    expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
    expect(
      screen.queryByText(/model call budget reached/),
    ).not.toBeInTheDocument();
  });

  it("sizes the finished-run actions identically, differing only in variant", async () => {
    render(<LiveRun runId="run_0412aa" initial={initial} />);
    const source = FakeEventSource.instances[0]!;
    const finished = snapshotFixture() as { run: Record<string, unknown> };
    finished.run.state = "completed";
    finished.run.stop_condition = "deliverable_satisfied";
    await act(async () => {
      source.emit("snapshot", JSON.stringify(finished));
      source.emit("end", "{}");
    });

    const report = screen.getByRole("link", { name: "Human report" });
    const citations = screen.getByRole("link", { name: "Agent report" });
    expect(report.textContent).toBe("Human report");
    expect(citations.textContent).toBe("Agent report");
    expect(report).toHaveAttribute("href", "/runs/run_0412aa/report");
    expect(citations).toHaveAttribute(
      "href",
      "/runs/run_0412aa/report/agent",
    );
    expect(
      screen.queryByRole("link", { name: "Read the report" }),
    ).not.toBeInTheDocument();
    const sizeOf = (el: HTMLElement) =>
      [...el.classList].find((c) => /^btn--(xs|sm|md|cta)$/.test(c));
    expect(sizeOf(report)).toBe("btn--cta");
    expect(sizeOf(citations)).toBe("btn--cta");
    expect(report).toHaveClass("btn--primary");
    expect(citations).toHaveClass("btn--outline");
    expect(report).not.toHaveAttribute("style");
    expect(citations).not.toHaveAttribute("style");
    expect(report.parentElement).toBe(citations.parentElement);
    expect(report.parentElement).toHaveClass("btn-group--equal");
  });

  it("shows a reconnecting note when the stream drops", async () => {
    render(<LiveRun runId="run_0412aa" initial={initial} />);
    const source = FakeEventSource.instances[0]!;

    await act(async () => {
      source.readyState = FakeEventSource.CONNECTING;
      source.onerror?.();
    });

    expect(screen.getByText("connection lost, retrying")).toBeInTheDocument();
  });

  it("exposes the research question as the page's h1", () => {
    render(<LiveRun runId="run_0412aa" initial={initial} />);
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Which mechanisms could explain acquired resistance?",
      }),
    ).toBeInTheDocument();
  });

  it("reports contract drift instead of connecting forever", async () => {
    render(<LiveRun runId="run_0412aa" initial={null} />);
    const source = FakeEventSource.instances[0]!;

    await act(async () => {
      source.onopen?.();
      source.emit("snapshot", JSON.stringify({ run: {} }));
    });

    expect(
      screen.getByRole("heading", { level: 1, name: "Update needed" }),
    ).toBeInTheDocument();
  });

  it("ignores invalid frames and keeps the last good snapshot", async () => {
    render(<LiveRun runId="run_0412aa" initial={initial} />);
    const source = FakeEventSource.instances[0]!;

    await act(async () => {
      source.emit("snapshot", "{not json");
      source.emit("snapshot", JSON.stringify({ run: {} }));
    });

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Which mechanisms could explain acquired resistance?",
      }),
    ).toBeInTheDocument();
  });
});

describe("LiveRun queue and provider-wait states", () => {
  function queued(position: number) {
    const fixture = snapshotFixture() as {
      run: Record<string, unknown>;
      agents: unknown[];
    };
    fixture.run.state = "queued";
    fixture.run.queue_position = position;
    fixture.run.started_at = null;
    return parseRunSnapshot(fixture);
  }

  it("shows a queued run's position, keeps Stop, and never says failed", () => {
    render(<LiveRun runId="run_0412aa" initial={queued(3)} />);
    const banner = screen.getByRole("status", { name: /queued/i });
    expect(screen.getByRole("heading", { name: "Queued" })).toBeInTheDocument();
    expect(banner).toHaveTextContent(/Position 3/);
    expect(banner).toHaveTextContent(/2 runs ahead/);
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();
    expect(screen.queryByText(/failed/i)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Human report" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Agent report" }),
    ).not.toBeInTheDocument();
  });

  it("shows a paused run as queued without any failure detail, and keeps Stop", async () => {
    render(<LiveRun runId="run_0412aa" initial={initial} />);
    const source = FakeEventSource.instances[0]!;
    const waiting = snapshotFixture() as { run: Record<string, unknown> };
    waiting.run.provider_wait = { since: "2026-10-04T14:03:00Z" };
    await act(async () => {
      source.emit("snapshot", JSON.stringify(waiting));
    });
    const banner = screen.getByRole("status", { name: /paused/i });
    expect(screen.getByRole("heading", { name: "Queued" })).toBeInTheDocument();
    expect(banner).toHaveTextContent(/keeps its place/i);
    expect(banner).toHaveTextContent(/resumes automatically/i);
    expect(banner).not.toHaveTextContent(/HTTP|50\d|429|provider/i);
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();
    expect(screen.queryByText(/failed/i)).not.toBeInTheDocument();
    expect(source.closed).toBe(false);
  });

  it("shows research time, not wall time, for a run that waited out an outage", () => {
    const finished = snapshotFixture() as { run: Record<string, unknown> };
    finished.run.state = "completed";
    finished.run.stop_condition = "deliverable_satisfied";
    finished.run.started_at = "2026-10-04T14:00:05Z";
    finished.run.paused_secs = 100;
    finished.run.provider_wait = null;
    render(<LiveRun runId="run_0412aa" initial={parseRunSnapshot(finished)} />);
    expect(screen.getByLabelText("elapsed time")).toHaveTextContent("02:32");
  });

  it("drops the paused banner once the engine serves again", async () => {
    render(<LiveRun runId="run_0412aa" initial={initial} />);
    const source = FakeEventSource.instances[0]!;
    const waiting = snapshotFixture() as { run: Record<string, unknown> };
    waiting.run.provider_wait = { since: "2026-10-04T14:03:00Z" };
    await act(async () => {
      source.emit("snapshot", JSON.stringify(waiting));
    });
    expect(screen.getByRole("status", { name: /paused/i })).toBeInTheDocument();
    await act(async () => {
      source.emit("snapshot", JSON.stringify(snapshotFixture()));
    });
    expect(
      screen.queryByRole("status", { name: /paused/i }),
    ).not.toBeInTheDocument();
  });
});

describe("LiveRun while on the queue", () => {
  type RunState = "queued" | "running";

  function onQueue(
    position: number,
    providerWaiting: boolean,
    state: RunState = "queued",
  ) {
    const fixture = snapshotFixture() as { run: Record<string, unknown> };
    fixture.run.state = state;
    fixture.run.queue_position = position;
    fixture.run.started_at = state === "queued" ? null : "2026-10-04T14:00:05Z";
    fixture.run.provider_wait = null;
    fixture.run.queue_provider_waiting = providerWaiting;
    return fixture;
  }

  function expectNoVisualization() {
    expect(
      screen.queryByRole("region", { name: "Interactive research team" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Top five candidates" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Run records" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/XBP1 splicing escape/)).not.toBeInTheDocument();
  }

  async function expectVisualization() {
    expect(
      screen.getByRole("region", { name: "Interactive research team" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Top five candidates" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Run records" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /Candidates/i }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Open candidates" }));
    });
    expect(screen.getByText(/1\. XBP1 splicing escape/)).toBeInTheDocument();
  }

  it("hides the empty visualization and keeps the position and Stop", () => {
    render(
      <LiveRun
        runId="run_0412aa"
        initial={parseRunSnapshot(onQueue(3, false))}
      />,
    );
    const banner = screen.getByRole("status", { name: /queued/i });
    expect(screen.getByRole("heading", { name: "Queued" })).toBeInTheDocument();
    expect(banner).toHaveTextContent(/Position 3/);
    expect(banner).toHaveTextContent(/2 runs ahead/);
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();
    expectNoVisualization();
    expect(
      screen.queryByRole("status", { name: /paused/i }),
    ).not.toBeInTheDocument();
  });

  it("treats a running run with a queue place as queued until its place is gone", async () => {
    render(
      <LiveRun
        runId="run_0412aa"
        initial={parseRunSnapshot(onQueue(1, false, "running"))}
      />,
    );
    expect(screen.getByRole("status", { name: /queued/i })).toHaveTextContent(
      /You are next/,
    );
    expectNoVisualization();
    const source = FakeEventSource.instances[0]!;
    await act(async () => {
      source.emit("snapshot", JSON.stringify(snapshotFixture()));
    });
    expect(
      screen.queryByRole("status", { name: /queued/i }),
    ).not.toBeInTheDocument();
    await expectVisualization();
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();
  });

  it("tells a queued researcher that the engine is at capacity, without failure detail", () => {
    render(
      <LiveRun
        runId="run_0412aa"
        initial={parseRunSnapshot(onQueue(2, true))}
      />,
    );
    const banner = screen.getByRole("status", { name: /queued/i });
    expect(screen.getByRole("heading", { name: "Queued" })).toBeInTheDocument();
    expect(banner).toHaveTextContent(/at capacity/i);
    expect(banner).toHaveTextContent(/1 run ahead/);
    expect(banner).toHaveTextContent(/starts automatically/i);
    expect(banner).not.toHaveTextContent(/HTTP|50\d|429|provider|failed/i);
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();
    expectNoVisualization();
  });

  it("adds the capacity note when a stream snapshot reports the outage", async () => {
    render(
      <LiveRun
        runId="run_0412aa"
        initial={parseRunSnapshot(onQueue(2, false))}
      />,
    );
    expect(screen.getByRole("status", { name: /queued/i })).not.toHaveTextContent(
      /at capacity/i,
    );
    const source = FakeEventSource.instances[0]!;
    await act(async () => {
      source.emit("snapshot", JSON.stringify(onQueue(2, true)));
    });
    expect(screen.getByRole("status", { name: /queued/i })).toHaveTextContent(
      /at capacity/i,
    );
    expectNoVisualization();
  });

  it("drops the capacity note when the engine serves again, keeping the place", async () => {
    render(
      <LiveRun
        runId="run_0412aa"
        initial={parseRunSnapshot(onQueue(2, true))}
      />,
    );
    const source = FakeEventSource.instances[0]!;
    await act(async () => {
      source.emit("snapshot", JSON.stringify(onQueue(2, false)));
    });
    const banner = screen.getByRole("status", { name: /queued/i });
    expect(banner).not.toHaveTextContent(/at capacity/i);
    expect(banner).toHaveTextContent(/Position 2/);
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();
    expectNoVisualization();
  });

  it("says nothing about capacity on an initial load that is not waiting", () => {
    render(
      <LiveRun
        runId="run_0412aa"
        initial={parseRunSnapshot(onQueue(2, false))}
      />,
    );
    expect(screen.getByRole("status", { name: /queued/i })).not.toHaveTextContent(
      /at capacity/i,
    );
  });

  it("drops the whole queued banner when the run leaves the queue and starts", async () => {
    render(
      <LiveRun
        runId="run_0412aa"
        initial={parseRunSnapshot(onQueue(1, true))}
      />,
    );
    const source = FakeEventSource.instances[0]!;
    await act(async () => {
      source.emit("snapshot", JSON.stringify(onQueue(1, false)));
    });
    expect(screen.getByRole("status", { name: /queued/i })).toBeInTheDocument();
    await act(async () => {
      source.emit("snapshot", JSON.stringify(snapshotFixture()));
    });
    expect(
      screen.queryByRole("status", { name: /queued/i }),
    ).not.toBeInTheDocument();
    await expectVisualization();
  });
});
