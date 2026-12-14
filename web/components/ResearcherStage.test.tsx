import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { snapshotFixture } from "@/lib/fixtures";
import { parseRunSnapshot } from "@/lib/parse";
import { InteractionFeedback } from "./InteractionFeedback";
import {
  ResearcherStage,
  layoutStage,
  settleOnStage,
  speechChipPlacement,
  stageGeometry,
  type StageLayout,
  type StageMode,
  type StageRect,
} from "./ResearcherStage";

import { ThemeToggle } from "./ThemeToggle";
import { ROLES, ROLE_ORDER } from "@/lib/roles";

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
          total: 1,
          offset: 0,
          limit: 1,
          through: null,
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
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("ResearcherStage", () => {
  it("keeps the cast attached to roles when optional agents arrive out of order", async () => {
    const user = userEvent.setup();
    const snapshot = parseRunSnapshot(snapshotFixture());
    const roles = ["tool", "search", "meta_review", "proximity", "ranking", "reflection", "evolution"];
    const worker = snapshot.agents[1]!;
    const agents = [
      ...roles.map((role) => ({ ...worker, role, current: null })),
      ...snapshot.agents,
    ];
    const { container } = render(<ResearcherStage snapshot={{ ...snapshot, agents }} />);
    expect(container.querySelector(".stage-response-name")?.textContent).toBe("Supervisor");
    for (const [role, name] of Object.entries({
      Generation: "Edison", Reflection: "Lilith", Ranking: "Atlas", Proximity: "Pythagoras",
      Evolution: "York", "Meta-review": "Shaka", Search: "Iris", Tool: "Forge",
    })) {
      const button = screen.getByRole("button", { name: `Inspect ${role}` });
      expect(button.querySelector(".companion")).toHaveAttribute("data-agent", name);
      await user.click(button);
      expect(container.querySelector(".stage-response-name")?.textContent).toBe(role);
    }
  });
  it("renders the interactive researcher and lets users inspect specialists directly on stage", async () => {
    const user = userEvent.setup();
    const snapshot = parseRunSnapshot(snapshotFixture());
    render(<ResearcherStage snapshot={snapshot} mode="live" />);

    expect(
      screen.getByRole("region", { name: "Interactive research team" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Focus Supervisor" }).querySelector(".companion"))
      .toHaveAttribute("data-agent", "Dr. Vega");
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

    expect(screen.getAllByRole("button").map((button) => button.getAttribute("aria-label")))
      .toEqual([
        ...ROLE_ORDER.slice(1).map((role) => `Inspect ${ROLES[role]!.label}`),
        "Focus Supervisor",
      ]);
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

  it("wraps between Supervisor and Meta-review even when animations are disabled", async () => {
    const cores = vi.spyOn(navigator, "hardwareConcurrency", "get").mockReturnValue(2);
    try {
      const user = userEvent.setup();
      render(<ResearcherStage mode="hero" />);
      const lead = screen.getByRole("button", { name: "Focus Supervisor" });
      lead.focus();
      await user.keyboard("{ArrowLeft}");
      expect(screen.getByRole("button", { name: "Inspect Meta-review" }))
        .toHaveAttribute("aria-pressed", "true");
      await user.keyboard("{ArrowRight}");
      expect(lead).toHaveAttribute("aria-pressed", "true");
    } finally {
      cores.mockRestore();
    }
  });

  it.each(ROLE_ORDER)("keeps the %s description as one text line", async (role) => {
    const user = userEvent.setup();
    const { unmount } = render(<ResearcherStage mode="hero" />);
    await user.click(
      screen.getByRole("button", {
        name: role === "supervisor"
          ? "Focus Supervisor"
          : `Inspect ${ROLES[role]!.label}`,
      }),
    );
    await waitFor(() => {
      const description = document.querySelector<HTMLElement>(".stage-response-text");
      expect(description?.textContent).toBe(ROLES[role]!.description);
      expect(description!.querySelector("br")).toBeNull();
      expect(document.querySelectorAll(".stage-response-text")).toHaveLength(1);
    });
    unmount();
  });

  it("opens the selected agent's reasoning in a drawer and closes it again", async () => {
    const user = userEvent.setup();
    const snapshot = parseRunSnapshot(snapshotFixture());
    const { container } = render(
      <ResearcherStage snapshot={snapshot} mode="live" />,
    );

    // The first snapshot animates nothing, and nothing loads before a click.
    expect(container.querySelector(".stage-signal")).toBeNull();
    expect(screen.queryByRole("region", { name: /thinking/ })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Inspect Generation" }));
    const drawer = await screen.findByRole("region", {
      name: "Generation thinking",
    });
    expect(drawer).toBeInTheDocument();
    expect(await screen.findByText("Splicing check")).toBeInTheDocument();
    expect(
      screen.getByText("Compare IRE1alpha activation"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hide thinking" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );

    await user.click(screen.getByRole("button", { name: "Close thinking panel" }));
    expect(screen.getByRole("button", { name: "Thinking" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    // The thread stays while the drawer closes, then leaves the page.
    await waitFor(() =>
      expect(
        screen.queryByRole("region", { name: "Generation thinking" }),
      ).toBeNull(),
    );
  });

  it("keeps a dragged satellite in place without showing a reset action", async () => {
    const user = userEvent.setup();
    const { container, unmount } = render(<ResearcherStage mode="hero" />);
    const ranking = screen.getByRole("button", { name: "Inspect Ranking" });
    const home = ranking.style.getPropertyValue("--x");
    const homeY = ranking.style.getPropertyValue("--y");
    expect(screen.queryByRole("button", { name: "Reset layout" })).toBeNull();

    await user.pointer([
      { keys: "[MouseLeft>]", target: ranking, coords: { clientX: 200, clientY: 200 } },
      { target: ranking, coords: { clientX: 240, clientY: 180 } },
      { keys: "[/MouseLeft]", target: ranking, coords: { clientX: 240, clientY: 180 } },
    ]);

    // A drag is not a click: nothing was selected.
    expect(ranking).toHaveAttribute("aria-pressed", "false");
    const moved = Number.parseFloat(ranking.style.getPropertyValue("--x"));
    expect(moved).toBeCloseTo(Number.parseFloat(home) + 40, 0);
    expect(
      Number.parseFloat(ranking.style.getPropertyValue("--y")),
    ).toBeCloseTo(Number.parseFloat(homeY) - 20, 0);
    expect(localStorage.getItem("uruk-stage-layout-hero")).toContain("ranking");
    expect(container.querySelector(".stage-mini-agent.is-dragging")).toBeNull();

    // A fresh stage finds it where it was left.
    unmount();
    render(<ResearcherStage mode="hero" />);
    const again = screen.getByRole("button", { name: "Inspect Ranking" });
    expect(
      Number.parseFloat(again.style.getPropertyValue("--x")),
    ).toBeCloseTo(moved, 0);

    expect(screen.queryByRole("button", { name: "Reset layout" })).toBeNull();
  });

  it("reserves touch gestures on satellites for dragging instead of browser panning", () => {
    render(<ResearcherStage mode="hero" />);
    const ranking = screen.getByRole("button", { name: "Inspect Ranking" });

    expect(ranking.style.touchAction).toBe("none");
  });

  it("drags a satellite with touch while keeping tap-to-inspect intact", () => {
    render(<ResearcherStage mode="hero" />);
    const ranking = screen.getByRole("button", { name: "Inspect Ranking" });
    const home = Number.parseFloat(ranking.style.getPropertyValue("--x"));
    const homeY = Number.parseFloat(ranking.style.getPropertyValue("--y"));
    const sendTouch = (type: string, clientX: number, clientY: number) => {
      // jsdom has no PointerEvent constructor. A MouseEvent carries the shared
      // fields; pointer IDs and type stay intact when fireEvent dispatches it.
      const event = new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        composed: true,
        clientX,
        clientY,
        button: 0,
      });
      Object.assign(event, { pointerType: "touch", pointerId: 11, isPrimary: true });
      fireEvent(ranking, event);
    };

    sendTouch("pointerdown", 200, 200);
    sendTouch("pointermove", 240, 180);
    expect(ranking).toHaveClass("is-dragging");
    sendTouch("pointerup", 240, 180);
    // Touch release emits a compatibility click, which a drag must consume.
    fireEvent.click(ranking);

    expect(ranking).toHaveAttribute("aria-pressed", "false");
    expect(Number.parseFloat(ranking.style.getPropertyValue("--x"))).toBeCloseTo(home + 40, 0);
    expect(Number.parseFloat(ranking.style.getPropertyValue("--y"))).toBeCloseTo(homeY - 20, 0);
    expect(localStorage.getItem("uruk-stage-layout-hero")).toContain("ranking");

    sendTouch("pointerdown", 240, 180);
    sendTouch("pointerup", 240, 180);
    // A browser may suppress the compatibility click specifically after a drag.
    // The touch release itself must still inspect the agent.
    expect(ranking).toHaveAttribute("aria-pressed", "true");
  });

  it("acts out only the hand-offs and commits recorded between snapshots", () => {
    // jsdom advertises two cores, for which the stage deliberately stays still.
    vi.spyOn(navigator, "hardwareConcurrency", "get").mockReturnValue(4);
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
    vi.spyOn(navigator, "hardwareConcurrency", "get").mockReturnValue(4);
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

function overlaps(a: StageRect, b: StageRect): boolean {
  return (
    a.left < b.left + b.width &&
    b.left < a.left + a.width &&
    a.top < b.top + b.height &&
    b.top < a.top + a.height
  );
}

function boxes(layout: StageLayout): StageRect[] {
  return layout.slots.map((slot) => ({
    left: slot.x - layout.box.width / 2,
    top: slot.y - layout.box.height / 2,
    width: layout.box.width,
    height: layout.box.height,
  }));
}

describe("layoutStage", () => {
  const stages: [StageMode, number, number][] = [
    ["live", 1520, 520],
    ["live", 1200, 468],
    ["live", 960, 400],
    ["live", 700, 380],
    ["live", 358, 340],
    ["hero", 1967, 1639],
    ["hero", 1300, 1083],
    ["hero", 720, 600],
    ["hero", 680, 567],
    ["hero", 560, 380],
    ["hero", 340, 340],
    ["hero", 288, 310],
    ["hero", 358, 630],
    ["hero", 725, 880],
    ["hero", 812, 200],
    ["hero", 2320, 740],
  ];

  for (const [mode, width, height] of stages) {
    for (const count of [6, 7, 8]) {
      it(`places ${count} satellites clear of each other on a ${width}x${height} ${mode} stage`, () => {
        const layout = layoutStage(stageGeometry(width, height, mode), count);
        const placed = boxes(layout);
        expect(placed).toHaveLength(count);
        expect(layout.medallion).toBeGreaterThanOrEqual(24);

        placed.forEach((box, index) => {
          expect(box.left).toBeGreaterThanOrEqual(0);
          expect(box.top).toBeGreaterThanOrEqual(0);
          expect(box.left + box.width).toBeLessThanOrEqual(width);
          expect(box.top + box.height).toBeLessThanOrEqual(height);
          expect(overlaps(box, layout.portrait)).toBe(false);
          if (layout.memory) expect(overlaps(box, layout.memory)).toBe(false);
          for (const other of placed.slice(index + 1)) {
            expect(overlaps(box, other)).toBe(false);
          }
        });

        // A live chip, where one fits, runs clear of every other box.
        placed.forEach((box, index) => {
          const chip = speechChipPlacement(index, layout.slots, layout);
          if (!chip) return;
          const centre = box.left + box.width / 2;
          const start = layout.medallion / 2 + 6;
          const top = box.top + 4 + layout.medallion * 0.16;
          const rect: StageRect = {
            left:
              chip.side === "right"
                ? centre + start
                : centre - start - chip.maxWidth,
            top,
            width: chip.maxWidth,
            height: layout.labelFont * 2.2,
          };
          expect(rect.left).toBeGreaterThanOrEqual(0);
          expect(rect.left + rect.width).toBeLessThanOrEqual(width);
          expect(overlaps(rect, layout.portrait)).toBe(false);
          placed.forEach((other, otherIndex) => {
            if (otherIndex !== index) expect(overlaps(rect, other)).toBe(false);
          });
        });
      });
    }
  }

  it("settles a satellite dropped onto others on the nearest free spot", () => {
    const layout = layoutStage(stageGeometry(1200, 468, "live"), 6);
    const [generation, reflection, ranking, ...rest] = layout.slots;
    const others = [generation!, reflection!, ...rest];
    // Dropped squarely on Generation, Ranking moves only as far as it must.
    const settled = settleOnStage(generation!, others, layout)!;
    expect(settled).not.toBeNull();
    const box = boxes({ ...layout, slots: [settled] })[0]!;
    for (const other of boxes({ ...layout, slots: others })) {
      expect(overlaps(box, other)).toBe(false);
    }
    expect(overlaps(box, layout.portrait)).toBe(false);
    expect(overlaps(box, layout.memory!)).toBe(false);
    expect(
      Math.hypot(settled.x - generation!.x, settled.y - generation!.y),
    ).toBeLessThanOrEqual(Math.hypot(layout.box.width, layout.box.height) + 8);
    // A drop on open stage stays exactly where it was let go.
    expect(settleOnStage(ranking!, others, layout)).toEqual(ranking);
  });
});

describe("Theme switch", () => {
  it("changes the theme without showing a feedback toast", async () => {
    const user = userEvent.setup();
    render(
      <>
        <InteractionFeedback />
        <ThemeToggle />
      </>,
    );

    const modeBtn = screen.getByRole("button", { name: "Dark" });
    await user.click(modeBtn);
    expect(modeBtn).toHaveClass("is-clicking");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.querySelector(".theme-hud-region")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });
});
