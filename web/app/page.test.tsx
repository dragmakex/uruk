import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import LandingPage from "./page";

it("offers one copy button per command, never a download", async () => {
  const user = userEvent.setup();
  const copy = vi.spyOn(navigator.clipboard, "writeText");
  render(<LandingPage />);
  expect(document.querySelector("a[download]")).toBeNull();
  const dialog = screen.getByRole("dialog", {
    hidden: true,
  }) as HTMLDialogElement;
  dialog.showModal = () => dialog.setAttribute("open", "");
  dialog.close = () => dialog.removeAttribute("open");
  await user.click(screen.getByRole("button", { name: /Install plugin/ }));
  expect(dialog.open).toBe(true);
  const command = "/plugin install urukai --marketplace dragmakex/uruk";
  await user.click(screen.getByRole("button", { name: "Copy " + command }));
  expect(copy).toHaveBeenLastCalledWith(command);
  await user.selectOptions(screen.getByRole("combobox"), "Codex");
  expect(screen.getByText("codex plugin add urukai@urukai")).toBeVisible();
  expect(screen.queryByText(command)).toBeNull();
  copy.mockRejectedValueOnce(new Error("blocked"));
  await user.click(screen.getAllByRole("button", { name: /Copy codex/ })[0]!);
  expect(await screen.findByText(/manually/)).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Close" }));
  expect(dialog.open).toBe(false);
});

it("keeps the Supervisor and eight unique, selectable roles", () => {
  const { container } = render(<LandingPage />);
  expect(container.querySelectorAll("svg.critter")).toHaveLength(8);
  for (const name of [
    "Generation",
    "Reflection",
    "Ranking",
    "Proximity",
    "Evolution",
    "Meta-review",
    "Search",
    "Tools",
  ]) {
    const b = screen.getByRole("button", { name });
    fireEvent.click(b);
    fireEvent.click(b);
    expect(b).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("status")).toHaveTextContent(name);
  }
  expect(screen.getByText("8/8 met")).toBeVisible();
  fireEvent.keyDown(screen.getByRole("button", { name: "Tools" }), {
    key: "ArrowRight",
  });
  expect(screen.getByRole("button", { name: "Supervisor" })).toHaveFocus();
  expect(screen.getByRole("status")).toHaveTextContent("met everyone");
});
