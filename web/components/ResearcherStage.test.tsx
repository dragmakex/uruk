import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { snapshotFixture } from "@/lib/fixtures";
import { parseRunSnapshot } from "@/lib/parse";
import { InteractionFeedback } from "./InteractionFeedback";
import { ResearcherStage } from "./ResearcherStage";
import { ThemeFeedbackToast } from "./ThemeFeedbackToast";
import { ThemeToggle } from "./ThemeToggle";

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal(
    "fetch",
    async (): Promise<Response> =>
      new Response(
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
              content:
                "### Splicing check\n\n- Compare IRE1alpha activation\n- Verify rescue assay",
              streaming: true,
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ResearcherStage", () => {
  it("renders the interactive researcher and lets users inspect specialists directly on stage", async () => {
    const user = userEvent.setup();
    const snapshot = parseRunSnapshot(snapshotFixture());
    render(<ResearcherStage snapshot={snapshot} mode="live" />);

    expect(
      screen.getByRole("region", { name: "Interactive research team" }),
    ).toBeInTheDocument();
    expect(
      screen.getByAltText("URUKAI Principal Researcher"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Center" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("group", { name: "Select researcher" }),
    ).not.toBeInTheDocument();

    const orbitBtn = screen.getByRole("button", { name: "Inspect Generation" });
    await user.click(orbitBtn);
    expect(orbitBtn).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Focus Supervisor" }));
    expect(orbitBtn).toHaveAttribute("aria-pressed", "false");
  });

  it("shows only clean role descriptions on the homepage without fake thinking state", async () => {
    const user = userEvent.setup();
    render(<ResearcherStage mode="hero" />);

    expect(screen.queryByText(/2 active/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Principal Lead/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/thinking/i)).not.toBeInTheDocument();
    expect(
      screen.getByText(/Plans research, allocates work and checks stopping conditions/i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Inspect Ranking" }));
    expect(
      screen.getByText(/Pairwise comparisons, scientific debate and Elo ranking/i),
    ).toBeInTheDocument();
  });

  it("shows live agent exchanges and opens formatted Apple Messages thinking bubbles on click", async () => {
    const user = userEvent.setup();
    const snapshot = parseRunSnapshot(snapshotFixture());
    const { container } = render(
      <ResearcherStage snapshot={snapshot} mode="live" />,
    );

    // The ribbon lists recorded exchanges; the first snapshot animates nothing
    expect(screen.getByLabelText("Live agent messages")).toBeInTheDocument();
    expect(container.querySelector(".stage-signal")).toBeNull();

    // Clicking Generation opens the inline Thinking drawer with structured bubbles
    await user.click(screen.getByRole("button", { name: "Inspect Generation" }));
    const drawer = await screen.findByRole("region", {
      name: "Generation thinking",
    });
    expect(drawer).toBeInTheDocument();
    expect(await screen.findByText("Splicing check")).toBeInTheDocument();
    expect(
      screen.getByText("Compare IRE1alpha activation"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("list", { name: "Agent thinking messages" }),
    ).toBeInTheDocument();
  });

  it("acts out only the hand-offs and commits recorded between snapshots", () => {
    const { container, rerender } = render(
      <ResearcherStage
        snapshot={parseRunSnapshot(snapshotFixture())}
        mode="live"
      />,
    );

    // A fresh snapshot whose counters did not move animates nothing.
    rerender(
      <ResearcherStage
        snapshot={parseRunSnapshot(snapshotFixture())}
        mode="live"
      />,
    );
    expect(container.querySelector(".stage-signal")).toBeNull();
    expect(container.querySelector(".stage-mini-stored")).toBeNull();
    expect(container.querySelector(".stage-memory-plus")).toBeNull();

    const next = parseRunSnapshot(snapshotFixture());
    const generation = next.agents.find((agent) => agent.role === "generation")!;
    generation.starts += 1;
    generation.records += 2;
    rerender(<ResearcherStage snapshot={next} mode="live" />);

    expect(container.querySelectorAll(".stage-signal")).toHaveLength(1);
    expect(container.querySelector(".stage-mini-stored")).toHaveTextContent(
      "+2",
    );
    expect(container.querySelector(".stage-memory-count")).toHaveTextContent(
      "13",
    );
    expect(container.querySelector(".stage-memory-plus")).toHaveTextContent(
      "+2",
    );
  });

  it("lets homepage agents gesture on their own without sending anything", () => {
    vi.useFakeTimers();
    try {
      const { container } = render(<ResearcherStage mode="hero" />);
      let gestured = false;
      for (let elapsed = 0; elapsed < 20_000; elapsed += 200) {
        act(() => {
          vi.advanceTimersByTime(200);
        });
        gestured ||= container.querySelector(".stage-gesture-spark") !== null;
        expect(container.querySelector(".stage-signal")).toBeNull();
        expect(container.querySelector(".stage-mini-ripple")).toBeNull();
        expect(container.querySelector(".stage-mini-stored")).toBeNull();
      }
      expect(gestured).toBe(true);
      expect(container.querySelector(".stage-memory")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps run-view agents still between recorded events", () => {
    vi.useFakeTimers();
    try {
      const { container } = render(
        <ResearcherStage
          snapshot={parseRunSnapshot(snapshotFixture())}
          mode="live"
        />,
      );
      act(() => {
        vi.advanceTimersByTime(20_000);
      });
      expect(container.querySelector(".stage-gesture-spark")).toBeNull();
      expect(container.querySelector(".stage-signal")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Theme feedback", () => {
  it("confirms a light/dark switch with a concise HUD", async () => {
    const user = userEvent.setup();
    render(
      <>
        <InteractionFeedback />
        <ThemeToggle />
        <ThemeFeedbackToast />
      </>,
    );

    const modeBtn = screen.getByRole("button", { name: "Dark" });
    await user.click(modeBtn);
    expect(modeBtn).toHaveClass("is-clicking");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(screen.getByRole("status")).toHaveTextContent(/^Dark$/);
  });
});
