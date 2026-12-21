import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { LabStage } from "./LabStage";

it("shows only the portraits and role caption, without navigation prompts", () => {
  render(<LabStage />);
  expect(screen.getAllByRole("button")).toHaveLength(7);
  expect(screen.queryByRole("button", { name: /^(Search|Tools)$/ })).toBeNull();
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
  const last = screen.getByRole("button", { name: "Meta-review" });
  expect(last).toHaveFocus();
  expect(screen.getByRole("status")).toHaveTextContent("Meta-review");
  fireEvent.keyDown(last, { key: "ArrowRight" });
  expect(lead).toHaveFocus();
  expect(lead).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("status")).toHaveTextContent("Supervisor");
});
it("continues from a free drop without moving a neighbor or selecting on release", () => {
  render(<LabStage />);
  const a = screen.getByRole("button", { name: "Generation" });
  const b = screen.getByRole("button", { name: "Reflection" });
  const neighbor = b.style.cssText;
  a.setPointerCapture = vi.fn();
  a.style.setProperty("--rx", "0.4");
  a.style.setProperty("--ry", "0.4");
  a.style.setProperty("--turn", "0.25");

  a.parentElement!.getBoundingClientRect = () => new DOMRect(0, 0, 400, 400);
  a.getBoundingClientRect = () =>
    new DOMRect(parseFloat(a.style.translate) || 0, 170, 60, 60);
  b.getBoundingClientRect = () => new DOMRect(125, 170, 60, 60);
  function pointer(type: string, clientX: number) {
    const event = new MouseEvent(type, { clientX, bubbles: true });
    fireEvent(
      a,
      Object.assign(event, {
        isPrimary: true,
        pointerType: "touch",
        pointerId: 1,
      }),
    );
  }
  pointer("pointerdown", 0);
  pointer("pointermove", 100);
  expect(a.style.translate).toBe("100px 0px");
  pointer("pointerup", 100);
  fireEvent.click(a, { detail: 1 });
  expect(a.style.translate).toBe("");
  expect(parseFloat(a.style.getPropertyValue("--orbit-radius"))).toBeCloseTo(
    70 / 160,
  );
  expect(parseFloat(a.style.getPropertyValue("--phase"))).toBeCloseTo(0.25);
  expect(b.style.cssText).toBe(neighbor);
  expect(screen.getByRole("status")).toHaveTextContent("Supervisor");
  pointer("pointerdown", 100);
  pointer("pointerup", 102);
  expect(screen.getByRole("status")).toHaveTextContent("Generation");
});
