import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import LandingPage from "./page";

describe("LandingPage", () => {
  it("shows the URUKAI title and responsive captions without a speech bubble", () => {
    const { container } = render(<LandingPage />);
    const title = screen.getByRole("heading", { name: "URUKAI", level: 1 });
    const supervisor = screen.getByRole("button", { name: "Focus Supervisor" });
    expect(title).toAppearBefore(supervisor);
    expect(screen.queryByText(/We are the URUKAI team/)).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(container.querySelector(".landing-greeting")).not.toBeInTheDocument();
    expect(container.querySelector(".landing-caption-mobile")).toHaveTextContent(
      "autonomous research team",
    );
    expect(container.querySelector(".landing-caption-desktop")).toHaveTextContent(
      "An autonomous research team for your deep research goals.",
    );
  });

  it("does not explain the browser-cookie ownership model", () => {
    render(<LandingPage />);
    expect(
      screen.queryByText(/anonymous browser workspace/i),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/cookie/i)).not.toBeInTheDocument();
  });
});
