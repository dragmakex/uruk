import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { LabStage } from "./LabStage";
import { MetCount } from "./MetCount";
it("starts with the original Supervisor and wraps both ways", () => {
  render(
    <>
      <LabStage />
      <MetCount />
    </>,
  );
  const lead = screen.getByRole("button", {
    name: "Supervisor",
    pressed: true,
  });
  expect(lead.querySelector("img")).toHaveAttribute(
    "src",
    "/images/supervisor.webp",
  );
  fireEvent.click(screen.getByRole("button", { name: "Previous team member" }));
  expect(screen.getByRole("status")).toHaveTextContent("Tools");
  fireEvent.click(screen.getByRole("button", { name: "Next team member" }));
  expect(lead).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText("1/8")).toBeVisible();
});
