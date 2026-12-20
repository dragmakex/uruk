import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SiteNav } from "./SiteNav";

describe("SiteNav", () => {
  it("keeps both dedicated light/dark logos in the global header", () => {
    render(<SiteNav />);

    const home = screen.getByRole("link", { name: "URUKAI home" });
    const lightMark = home.querySelector("img.wordmark-mark--light");
    const darkMark = home.querySelector("img.wordmark-mark--dark");
    expect(lightMark).toHaveAttribute("src", "/logo-light.svg");
    expect(lightMark).toHaveAttribute("alt", "");
    expect(darkMark).toHaveAttribute("src", "/logo-dark.svg");
    expect(darkMark).toHaveAttribute("alt", "");
    expect(home).not.toHaveTextContent("URUKAI");
  });

  it("routes Docs to the repository's integration notes", () => {
    render(<SiteNav />);

    expect(screen.getByRole("link", { name: "Docs" })).toHaveAttribute(
      "href",
      "https://github.com/dragmakex/uruk/blob/main/docs/AGENT_INTEGRATIONS.md",
    );
  });

  it("links the public repository and keeps the theme switch", () => {
    render(<SiteNav />);

    expect(screen.getByRole("link", { name: "Urukai on GitHub" })).toHaveAttribute(
      "href",
      "https://github.com/dragmakex/uruk",
    );
    expect(screen.getByRole("button", { name: "Dark" })).toBeInTheDocument();
  });

  it("carries no in-page section anchors or console routes", () => {
    render(<SiteNav />);

    for (const link of screen.getAllByRole("link")) {
      const href = link.getAttribute("href") ?? "";
      expect(href).not.toMatch(/^#/);
      expect(href).not.toMatch(/^\/(runs|library|api)/);
    }
  });
});
