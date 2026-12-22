import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import path from "node:path";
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
  await user.click(screen.getByRole("button", { name: "INSTALL" }));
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

it("keeps the Supervisor and six unique, selectable roles", () => {
  const { container } = render(<LandingPage />);
  const subtitle = "autonomous research team";
  expect(
    screen.getByRole("heading", { level: 1, name: "URUKAI" }),
  ).toBeVisible();
  expect(screen.getByText(subtitle)).toBeVisible();
  expect(screen.getByRole("group", { name: subtitle })).toBeVisible();
  expect(container.querySelectorAll("svg.critter")).toHaveLength(6);
  const header = screen.getByRole("banner");
  const initialHeader = header.textContent;
  const initialCaption = screen.getByRole("status").textContent;
  expect(header).not.toHaveTextContent(/\d+\s*\/\s*\d+/);
  for (const name of [
    "Generation",
    "Reflection",
    "Ranking",
    "Proximity",
    "Evolution",
    "Meta-review",
  ]) {
    const b = screen.getByRole("button", { name });
    fireEvent.click(b);
    fireEvent.click(b);
    expect(b).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("status")).toHaveTextContent(name);
  }
  expect(header.textContent).toBe(initialHeader);
  fireEvent.keyDown(screen.getByRole("button", { name: "Meta-review" }), {
    key: "ArrowRight",
  });
  expect(screen.getByRole("button", { name: "Supervisor" })).toHaveFocus();
  expect(screen.getByRole("status").textContent).toBe(initialCaption);
});

it("paints the interface blue and white, never green", () => {
  const css = readFileSync(
    path.join(import.meta.dirname, "globals.css"),
    "utf8",
  );
  expect(css).not.toMatch(/mint|8be4d9|00655f|84e7d9|d9e8ea/i);
  expect(css).not.toMatch(/\.track\b/);
  expect(css).toMatch(/@keyframes orbit/);
});
