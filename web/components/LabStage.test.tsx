import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SPECIALISTS, SUPERVISOR } from "@/lib/crew";
import { LabStage } from "./LabStage";

describe("LabStage", () => {
  it("stands the Supervisor at the bench under her lab tag", () => {
    render(<LabStage />);

    const tag = screen.getByText((_, el) => el?.classList.contains("lab-lead-tag") === true);
    expect(tag).toHaveTextContent(`00${SUPERVISOR.name} · ${SUPERVISOR.label}`);
    const lead = tag.closest("figure")!;
    expect(lead.querySelector("svg.portrait")).toHaveAttribute("data-agent", "supervisor");
  });

  it("shows all six specialists with codes and role labels", () => {
    render(<LabStage />);

    const orbit = document.querySelector<HTMLElement>(".lab-orbit")!;
    const chips = within(orbit).getAllByText(/^\d{2}$/);
    expect(chips).toHaveLength(6);

    SPECIALISTS.forEach((member, index) => {
      const chip = chips[index]!.closest<HTMLElement>(".lab-chip")!;
      expect(chip).toHaveTextContent(member.code);
      expect(chip).toHaveTextContent(member.label);
      expect(chip.querySelector("svg.portrait")).toHaveAttribute(
        "data-agent",
        member.role,
      );
      // Each specialist rides its own accent, handed to the stylesheet.
      expect(chip.getAttribute("style")).toContain(`--accent: ${member.accent}`);
    });
  });

  it("keeps the whole workshop decorative", () => {
    render(<LabStage />);

    const stage = document.querySelector<HTMLElement>(".lab-stage")!;
    // The bench drawing carries no accessible content; the roster is named
    // by the chips' text.
    expect(stage.querySelector("svg.lab-bench")).toHaveAttribute("aria-hidden", "true");
  });
});
