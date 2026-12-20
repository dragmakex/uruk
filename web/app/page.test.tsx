import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ROSTER } from "@/lib/crew";
import LandingPage from "./page";

const BINARY_URL =
  "https://github.com/dragmakex/uruk/releases/download/v0.1.0/urukai-linux-x86_64";
const SUMS_URL =
  "https://github.com/dragmakex/uruk/releases/download/v0.1.0/SHA256SUMS";

describe("the Urukai page", () => {
  it("renders the one-screen pitch", () => {
    render(<LandingPage />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /A research team inside your agent\s*\./,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/drafts, reviews and ranks hypotheses/),
    ).toBeInTheDocument();
    expect(document.querySelectorAll("section.hero")).toHaveLength(1);
  });

  it("offers the release binary and its published checksums", () => {
    render(<LandingPage />);

    const download = screen.getByRole("link", { name: "Download Linux binary" });
    expect(download).toHaveAttribute("href", BINARY_URL);
    expect(download).toHaveAttribute("download");

    expect(screen.getByText(/Urukai v0\.1\.0 for Linux x86_64/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "SHA256SUMS" })).toHaveAttribute(
      "href",
      SUMS_URL,
    );

    // No setup steps, no promises about hosts or marketplaces.
    const text = document.body.textContent ?? "";
    expect(text).not.toMatch(/plugin marketplace|host model|native subagents|URUK_/i);

  });


  it("shows Dr. Vega's portrait first with a name-and-role caption", () => {
    render(<LandingPage />);

    const panel = screen.getByRole("tabpanel");
    const img = within(panel).getByRole("img");
    expect(img).toHaveAttribute("src", "/scientists/vega.webp");
    expect(img).toHaveAttribute("alt", "Dr. Vega, Head Scientist of the Urukai research team");
    expect(within(panel).getByText("Dr. Vega")).toBeInTheDocument();
    expect(within(panel).getByText("Head Scientist")).toBeInTheDocument();
  });

  it("exposes the whole roster on the numbered picker, all active from the start", () => {
    render(<LandingPage />);

    const picker = screen.getByRole("tablist", { name: "The research team" });
    const tabs = within(picker).getAllByRole("tab");
    expect(tabs).toHaveLength(ROSTER.length);
    for (const tab of tabs) {
      expect(tab).toBeEnabled();
    }
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    expect(
      within(picker).getByRole("tab", { name: "Show Forge, Tools" }),
    ).toBeInTheDocument();
  });

  it("switches portraits in place, only when the visitor asks", async () => {
    const user = userEvent.setup();
    render(<LandingPage />);

    await user.click(screen.getByRole("tab", { name: "Show Edison, Generation" }));

    const panel = screen.getByRole("tabpanel");
    expect(within(panel).getByRole("img")).toHaveAttribute(
      "src",
      "/scientists/edison.webp",
    );
    expect(within(panel).getByText("Generation")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Show Dr. Vega, Head Scientist" }));
    expect(within(panel).getByRole("img")).toHaveAttribute(
      "src",
      "/scientists/vega.webp",
    );
  });

  it("moves focus and selection together across both ends of the team", async () => {
    const user = userEvent.setup();
    render(<LandingPage />);
    const first = screen.getByRole("tab", { name: /Vega/ });
    const last = screen.getByRole("tab", { name: /Forge/ });
    first.focus();
    await user.keyboard("{ArrowLeft}");
    expect(last).toHaveFocus();
    expect(last).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowRight}");
    expect(first).toHaveFocus();
    expect(first).toHaveAttribute("aria-selected", "true");
  });

  it("keeps every link either in-page or pointed at the repository", () => {
    render(<LandingPage />);

    for (const link of screen.getAllByRole("link")) {
      const href = link.getAttribute("href") ?? "";
      expect(href).toMatch(/^(https:\/\/github\.com\/dragmakex\/uruk|\/$)/);
      expect(link.textContent).not.toMatch(/start research/i);
    }
  });
});