import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ROSTER } from "@/lib/crew";
import { PortraitBrowser } from "./PortraitBrowser";

describe("PortraitBrowser", () => {
  it("opens on Vega with her name and role in the caption", () => {
    render(<PortraitBrowser />);

    const panel = screen.getByRole("tabpanel");
    expect(within(panel).getByRole("img")).toHaveAttribute(
      "src",
      "/scientists/vega.webp",
    );
    expect(within(panel).getByText("Dr. Vega")).toBeInTheDocument();
    expect(within(panel).getByText("Head Scientist")).toBeInTheDocument();
  });

  it("numbers one picker cell per roster member and selects only via the visitor", () => {
    render(<PortraitBrowser />);

    const picker = screen.getByRole("tablist", { name: "The research team" });
    const tabs = within(picker).getAllByRole("tab");
    expect(tabs).toHaveLength(ROSTER.length);
    expect(tabs.map((tab) => tab.textContent)).toEqual(ROSTER.map((m) => m.code));
    for (const tab of tabs) {
      expect(tab).toBeEnabled();
      expect(tab).toHaveAttribute("aria-controls", "portrait-panel");
    }
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
  });

  it("switches the portrait in place on click and moves the selection", async () => {
    const user = userEvent.setup();
    render(<PortraitBrowser />);

    await user.click(screen.getByRole("tab", { name: "Show Iris, Search" }));

    const panel = screen.getByRole("tabpanel");
    expect(within(panel).getByRole("img")).toHaveAttribute(
      "src",
      "/scientists/iris.webp",
    );
    expect(screen.getByRole("tab", { name: "Show Iris, Search" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("tab", { name: "Show Dr. Vega, Head Scientist" })).toHaveAttribute(
      "aria-selected",
      "false",
    );
  });

  it("reaches every cell with arrow keys, selection following focus", async () => {
    const user = userEvent.setup();
    render(<PortraitBrowser />);

    const first = screen.getByRole("tab", { name: "Show Dr. Vega, Head Scientist" });
    await user.tab();
    // Skip-link is first in the tab order; walk forward until Vega's cell.
    let guard = 0;
    let focused = document.activeElement as HTMLElement;
    while (focused !== first && guard < 12) {
      await user.tab();
      focused = document.activeElement as HTMLElement;
      guard += 1;
    }
    expect(focused).toBe(first);

    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(
      screen.getByRole("tab", { name: "Show Edison, Generation" }),
    );
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Edison");

    await user.keyboard("{End}");
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Show Forge, Tools" }));
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Forge");

    await user.keyboard("{Home}");
    expect(document.activeElement).toBe(first);
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Dr. Vega");
  });
});
