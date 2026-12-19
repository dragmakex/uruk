import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import LandingPage from "./page";

const BINARY_URL =
  "https://github.com/dragmakex/uruk/releases/download/v0.1.0/urukai-linux-x86_64";
const SUMS_URL =
  "https://github.com/dragmakex/uruk/releases/download/v0.1.0/SHA256SUMS";
const AGENTS_DOC = "https://github.com/dragmakex/uruk/blob/main/docs/AGENT_INTEGRATIONS.md";

describe("the Urukai landing page", () => {
  it("renders the hero with the release facts and both calls to action", () => {
    render(<LandingPage />);

    expect(
      screen.getByRole("heading", { level: 1, name: /autonomous research team/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Autonomous research engine · v0.1.0 · Linux x86_64/i)).toBeInTheDocument();

    const download = screen.getByRole("link", { name: "Download v0.1.0" });
    expect(download).toHaveAttribute("href", BINARY_URL);
    expect(download).toHaveAttribute("download");

    const quickStart = screen.getByRole("link", { name: "Quick start" });
    expect(quickStart).toHaveAttribute("href", "#quickstart");
  });

  it("offers the release binary, its checksums, and a verify-and-install recipe", () => {
    render(<LandingPage />);

    expect(screen.getAllByRole("link", { name: "urukai-linux-x86_64" })[0]).toHaveAttribute(
      "href",
      BINARY_URL,
    );
    expect(screen.getAllByRole("link", { name: "SHA256SUMS" })[0]).toHaveAttribute(
      "href",
      SUMS_URL,
    );
    expect(screen.getByText("sha256sum --check SHA256SUMS")).toBeInTheDocument();
    expect(
      screen.getByText("install -m 0755 urukai-linux-x86_64 ~/.local/bin/urukai"),
    ).toBeInTheDocument();
  });

  it("documents the model configuration, including the optional API key", () => {
    render(<LandingPage />);

    expect(screen.getByText(/export URUK_PROVIDER_URL="http:\/\/localhost:11434\/v1"/)).toBeInTheDocument();
    expect(screen.getByText(/export URUK_MODEL="qwen3.5:9b"/)).toBeInTheDocument();
    expect(screen.getByText(/optional: export URUK_API_KEY=…/)).toBeInTheDocument();
    const configNote = screen.getByText((_, el) =>
      el?.tagName === "P" && /URUK_API_KEY is optional/i.test(el.textContent ?? ""),
    );
    expect(configNote).toHaveTextContent(/URUK_PROVIDER_URL and URUK_MODEL are required/);
  });

  it("shows the exact start command with its depth and budget flags", () => {
    render(<LandingPage />);

    expect(
      screen.getByText(
        /urukai start --question '.*' --depth high --max-calls 60/,
      ),
    ).toBeInTheDocument();
  });

  it("exposes the MCP server command", () => {
    render(<LandingPage />);

    expect(screen.getByText("urukai mcp")).toBeInTheDocument();
  });

  it("introduces the Supervisor and all six specialists with their lab codes", () => {
    render(<LandingPage />);

    expect(screen.getByText(/Lab Member 00 · Dr. Vega/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Supervisor" })).toBeInTheDocument();

    for (const [code, name, label] of [
      ["01", "Edison", "Generation"],
      ["02", "Lilith", "Reflection"],
      ["03", "Atlas", "Ranking"],
      ["04", "Pythagoras", "Proximity"],
      ["05", "York", "Evolution"],
      ["06", "Shaka", "Meta-review"],
    ] as const) {
      expect(screen.getByText(new RegExp(`Lab Member ${code} · ${name}`))).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: label })).toBeInTheDocument();
    }
  });

  it("names the optional workers and their permission gating", () => {
    render(<LandingPage />);

    const optional = screen.getByText(/Two more join only when you grant them/);
    expect(optional).toHaveTextContent(/Iris \(07, Search\)/);
    expect(optional).toHaveTextContent(/Forge \(08, Tool\)/);
    expect(optional).toHaveTextContent(/stay off until you turn them on/);
  });

  it("explains the method loop and the honesty rules", () => {
    render(<LandingPage />);

    for (const stage of ["Draft", "Review", "Rank", "Refine", "Summarise"]) {
      expect(screen.getByRole("heading", { name: stage })).toBeInTheDocument();
    }
    expect(screen.getByRole("heading", { name: "Ranking is not proof" })).toBeInTheDocument();
    expect(
      screen.getByText(/never presented as a probability or as confirmation/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/full text, abstract only, metadata only, or unavailable/),
    ).toBeInTheDocument();
  });

  it("lists the agent integrations and routes their setup to docs/AGENT_INTEGRATIONS.md", () => {
    render(<LandingPage />);

    for (const name of ["Hermes", "Codex", "Claude Code", "OpenCode", "Pi"]) {
      const card = screen.getByRole("heading", { name: name });
      expect(card.closest("a")).toHaveAttribute("href", AGENTS_DOC);
    }
    expect(screen.getAllByText(/via MCP/)).toHaveLength(5);
  });

  it("links the repository documentation set", () => {
    render(<LandingPage />);

    expect(screen.getByRole("heading", { name: "README.md" }).closest("a")).toHaveAttribute(
      "href",
      "https://github.com/dragmakex/uruk",
    );
    expect(
      screen.getByRole("heading", { name: "docs/AGENT_INTEGRATIONS.md" }).closest("a"),
    ).toHaveAttribute("href", AGENTS_DOC);
    expect(
      screen.getByRole("heading", { name: "docs/DREAM.md" }).closest("a"),
    ).toHaveAttribute("href", "https://github.com/dragmakex/uruk/blob/main/docs/DREAM.md");
  });

  it("keeps the footer honest about locality and ranking", () => {
    render(<LandingPage />);

    expect(screen.getByText(/binds to 127\.0\.0\.1/)).toBeInTheDocument();
    expect(screen.getByText(/Ranking is not proof; the records are the evidence/)).toBeInTheDocument();
  });

  it("replaces the console: no run, library, or research-form routes remain", () => {
    render(<LandingPage />);

    for (const link of screen.getAllByRole("link")) {
      const href = link.getAttribute("href") ?? "";
      expect(href).not.toMatch(/^\/(runs|library|api)/);
      expect(link.textContent).not.toMatch(/start research/i);
    }
  });

  it("keeps every section reachable from the page's own anchors", () => {
    render(<LandingPage />);

    for (const id of ["download", "quickstart", "roles", "method", "integrations", "docs"]) {
      expect(document.getElementById(id)).not.toBeNull();
    }
  });
});
