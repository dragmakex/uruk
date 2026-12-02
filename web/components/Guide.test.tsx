import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ROLE_ORDER, ROLES } from "@/lib/roles";

describe("Research guide", () => {
  it("is a real navigable Guide reachable from the global primary navigation", async () => {
    const { SiteNav } = await import("./SiteNav");
    render(<SiteNav />);

    expect(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("link", {
      name: "Guide",
    })).toHaveAttribute("href", "/guide");

    const { default: GuidePage } = await import("@/app/guide/page");
    render(<GuidePage />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("A guide to your research");
    expect(screen.getByRole("navigation", { name: "Guide sections" })).toBeInTheDocument();
    for (const [name, target] of [
      ["Start a run", "#start"],
      ["The research loop", "#loop"],
      ["Meet the agents", "#agents"],
      ["Ranking and evidence", "#ranking"],
      ["Read the live run", "#live"],
      ["Reports and library", "#reports"],
      ["Sources and limits", "#sources"],
    ] as const) {
      expect(screen.getByRole("link", { name })).toHaveAttribute("href", target);
      expect(document.querySelector(target)).not.toBeNull();
    }
  });

  it("explains every current research agent, resource worker and where to inspect it", async () => {
    const { default: GuidePage } = await import("@/app/guide/page");
    render(<GuidePage />);
    const agents = screen.getByRole("region", { name: "Meet the agents" });

    for (const role of ROLE_ORDER) {
      expect(within(agents).getByRole("heading", { name: ROLES[role]!.label })).toBeInTheDocument();
    }
    for (const name of [
      "Plans and allocates the work",
      "Explores and proposes ideas",
      "Reviews like a scientific peer",
      "Compares ideas in a tournament",
      "Finds related ideas and overlap",
      "Refines and combines hypotheses",
      "Synthesizes feedback and reports",
      "Retrieves permitted sources.",
    ]) {
      expect(within(agents).getByText(name)).toBeInTheDocument();
    }
    expect(within(agents).getByText(/opens the recorded reasoning trace/)).toBeInTheDocument();
    expect(within(agents).getAllByRole("link").length).toBeGreaterThanOrEqual(7);
    expect(within(agents).getByRole("link", { name: /Methods: Generation/ })).toHaveAttribute(
      "href",
      "https://arxiv.org/pdf/2502.18864#page=32",
    );
  });

  it("teaches the actual start, ranking, live-view, stop, evidence and export controls", async () => {
    const { default: GuidePage } = await import("@/app/guide/page");
    render(<GuidePage />);
    const text = document.body.textContent!;

    for (const required of [
      "Research goal",
      "Preferences",
      "Attributes",
      "Constraints",
      "Acceptance criteria",
      "Requested outputs",
      "Source acquisitions",
      "Model calls",
      "Rounds",
      "Direct",
      "Multi-turn",
      "Leading candidates",
      "Shared context memory",
      "Decisions",
      "Stop research",
      "Open source library",
      "Markdown",
      "PDF",
      "JSON",
      "A new run is required",
      "Uruk does not run experiments",
    ]) {
      expect(text).toContain(required);
    }
    for (const veiledLabel of ["untested", "plausible", "supported / evidence-backed", "human feedback panel"]) {
      expect(text.toLowerCase()).not.toContain(veiledLabel.toLowerCase());
    }
    expect(text).toContain("not scientific confidence");
    expect(text).toContain("not a prediction of wall-clock duration");
    expect(text).toContain("auto-evaluated");
    expect(text).toContain("not independent ground truth");
    expect(screen.getByRole("link", { name: "Start research" })).toHaveAttribute("href", "/runs/new");
    expect(screen.getByRole("link", { name: "Open source library" })).toHaveAttribute("href", "/library");
  });

  it("shows actual attributed paper figures and separates their results from Uruk", async () => {
    const { default: GuidePage } = await import("@/app/guide/page");
    render(<GuidePage />);
    const architecture = screen.getByRole("img", { name: /Complete Co-Scientist architecture figure/ });
    const chart = screen.getByRole("img", { name: /auto-evaluated Elo and GPQA accuracy/ });
    expect(architecture).toHaveAttribute("src", "/guide/co-scientist-architecture.png");
    expect(chart).toHaveAttribute("src", "/guide/co-scientist-elo-evaluation.jpg");
    expect(screen.getByRole("link", { name: "Open complete architecture figure" })).toHaveAttribute(
      "href",
      "/guide/co-scientist-architecture.png",
    );
    expect(screen.getByRole("link", { name: "Open Elo evaluation figure" })).toHaveAttribute(
      "href",
      "/guide/co-scientist-elo-evaluation.jpg",
    );
    expect(screen.getByRole("link", { name: "Read the Co-Scientist paper" })).toHaveAttribute(
      "href",
      "https://arxiv.org/abs/2502.18864",
    );
    expect(screen.getByText(/The paper's results do not validate Uruk/)).toBeInTheDocument();
    expect(screen.getByText(/Figure 1 includes biomedical validation/)).toBeInTheDocument();
    expect(screen.getByText(/Supplementary Figure 1/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Creative Commons Attribution 4.0" })).toHaveAttribute(
      "href",
      "https://creativecommons.org/licenses/by/4.0/",
    );
  });
});
