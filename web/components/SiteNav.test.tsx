import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SiteNav } from "./SiteNav";

describe("SiteNav", () => {
  it("keeps every primary destination and dedicated light/dark logos in the global header", () => {
    render(<SiteNav />);

    const home = screen.getByRole("link", { name: "URUKAI home" });
    const lightMark = home.querySelector("img.wordmark-mark--light");
    const darkMark = home.querySelector("img.wordmark-mark--dark");
    expect(lightMark).toHaveAttribute("src", "/logo-light.svg");
    expect(lightMark).toHaveAttribute("alt", "");
    expect(darkMark).toHaveAttribute("src", "/logo-dark.svg");
    expect(darkMark).toHaveAttribute("alt", "");
    expect(home).not.toHaveTextContent("URUKAI");
    expect(screen.getByRole("link", { name: "Runs" })).toHaveAttribute("href", "/runs");
    expect(screen.getByRole("link", { name: "Library" })).toHaveAttribute("href", "/library");
    expect(screen.getByRole("link", { name: "Start research" })).toHaveAttribute(
      "href",
      "/runs/new",
    );
  });
});
