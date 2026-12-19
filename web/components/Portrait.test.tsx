import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CREW, SPECIALISTS, SUPERVISOR } from "@/lib/crew";
import { Portrait } from "./Portrait";

describe("Portrait", () => {
  it("composes a researcher from the sprite's three panes at one position", () => {
    const { container } = render(<Portrait member={SPECIALISTS[0]!} />);

    const svg = container.querySelector("svg.portrait");
    expect(svg).toHaveAttribute("data-agent", "generation");
    expect(svg).toHaveAttribute("aria-label", "Edison, Generation");

    const layers = svg?.querySelectorAll("image");
    expect(layers).toHaveLength(3);
    expect(layers?.[0]).toHaveAttribute("href", "/images/crew/edison.svg");
    expect(layers?.[0]).toHaveAttribute("x", "0");
    expect(layers?.[1]).toHaveAttribute("x", "-400");
    expect(layers?.[2]).toHaveAttribute("x", "-800");
    for (const layer of layers ?? []) {
      expect(layer).toHaveAttribute("width", "1200");
      expect(layer).toHaveAttribute("height", "460");
    }
  });

  it("overlays the visor glow through the portrait's head transform", () => {
    const { container } = render(<Portrait member={SUPERVISOR} />);

    const visor = container.querySelector("g[transform]")!;
    expect(visor).toHaveAttribute("transform", SUPERVISOR.visor);
    expect(visor.querySelector("path.portrait-visor-light")).not.toBeNull();
  });

  it("labels every crew member's portrait with name and role", () => {
    for (const member of CREW) {
      const { container, unmount } = render(<Portrait member={member} />);
      const svg = container.querySelector("svg.portrait");
      expect(svg).toHaveAttribute("aria-label", `${member.name}, ${member.label}`);
      expect(svg).toHaveAttribute("data-agent", member.role);
      unmount();
    }
  });
});
