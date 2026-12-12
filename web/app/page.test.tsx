import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import LandingPage from "./page";

describe("LandingPage", () => {
  it("introduces the team above the supervisor without duplicating navigation", () => {
    render(<LandingPage />);
    const greeting = screen.getByText(/We are the URUKAI team/);
    const supervisor = screen.getByRole("button", { name: "Focus Supervisor" });
    expect(greeting).toAppearBefore(supervisor);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("does not explain the browser-cookie ownership model", () => {
    render(<LandingPage />);
    expect(
      screen.queryByText(/anonymous browser workspace/i),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/cookie/i)).not.toBeInTheDocument();
  });
});
