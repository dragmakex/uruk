import { fireEvent, render, screen } from "@testing-library/react";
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
    expect(home).toHaveTextContent("Urukai");
    expect(screen.getByRole("button", { name: "install" })).toHaveAttribute(
      "aria-haspopup",
      "dialog",
    );
  });
  it("links the public repository and keeps the theme switch", () => {
    render(<SiteNav />);

    expect(
      screen.getByRole("link", { name: "Urukai on GitHub" }),
    ).toHaveAttribute("href", "https://github.com/dragmakex/uruk");
    expect(screen.getByRole("button", { name: "Dark" })).toBeInTheDocument();
  });

  it("offers a reversible pause for the moving team", () => {
    render(<SiteNav />);
    const toggle = screen.getByRole("button", { name: "Pause animations" });
    fireEvent.click(toggle);
    expect(toggle).toHaveAccessibleName("Resume animations");
    expect(toggle).toHaveAttribute("data-paused", "true");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("data-paused", "false");
  });
  it("no longer offers the console routes", () => {
    render(<SiteNav />);

    for (const link of screen.getAllByRole("link")) {
      expect(link.getAttribute("href")).not.toMatch(/^\/(runs|library)/);
    }
  });
});
