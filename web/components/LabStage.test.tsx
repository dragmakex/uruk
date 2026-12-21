import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { LabStage } from "./LabStage";

it("shows only the portraits and role caption, without navigation prompts", () => {
  render(<LabStage />);
  expect(screen.getAllByRole("button")).toHaveLength(9);
  expect(screen.queryAllByText(/portrait|arrow/i)).toHaveLength(0);
  expect(screen.getByRole("status")).toHaveTextContent(
    "I guide the research and weigh the evidence.",
  );
});

it("starts with the original Supervisor and wraps both ways by keyboard", () => {
  render(<LabStage />);
  const lead = screen.getByRole("button", {
    name: "Supervisor",
    pressed: true,
  });
  expect(lead.querySelector("img")).toHaveAttribute(
    "src",
    "/images/supervisor.webp",
  );
  fireEvent.keyDown(lead, { key: "ArrowLeft" });
  const tools = screen.getByRole("button", { name: "Tools" });
  expect(tools).toHaveFocus();
  expect(screen.getByRole("status")).toHaveTextContent("Tools");
  fireEvent.keyDown(tools, { key: "ArrowRight" });
  expect(lead).toHaveFocus();
  expect(lead).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("status")).toHaveTextContent("Supervisor");
});
