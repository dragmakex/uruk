import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LibraryFilterBar } from "./LibraryFilterBar";

const replaceMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock }),
}));

function renderBar(values: { access?: string; origin?: string; q?: string } = {}) {
  render(
    <LibraryFilterBar
      access={values.access ?? ""}
      origin={values.origin ?? ""}
      q={values.q ?? ""}
      accessLevels={["full_text", "abstract_only"]}
      originKinds={["url", "local_file"]}
    />,
  );
}

beforeEach(() => {
  replaceMock.mockReset();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("LibraryFilterBar", () => {
  it("applies an access or origin choice at once, keeping the other filters", () => {
    renderBar({ q: "heat" });

    fireEvent.change(screen.getByLabelText("Access"), { target: { value: "full_text" } });
    expect(replaceMock).toHaveBeenLastCalledWith("/library?access=full_text&q=heat", {
      scroll: false,
    });

    fireEvent.change(screen.getByLabelText("Origin"), { target: { value: "url" } });
    expect(replaceMock).toHaveBeenLastCalledWith(
      "/library?access=full_text&origin=url&q=heat",
      { scroll: false },
    );
  });

  it("applies the metadata filter once typing pauses, not per keystroke", () => {
    renderBar();
    const field = screen.getByLabelText("Metadata");

    fireEvent.change(field, { target: { value: "h" } });
    fireEvent.change(field, { target: { value: "heat" } });
    expect(replaceMock).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(replaceMock).toHaveBeenCalledTimes(1);
    expect(replaceMock).toHaveBeenCalledWith("/library?q=heat", { scroll: false });
  });

  it("clears back to the whole library when every filter is emptied", () => {
    renderBar({ access: "full_text" });
    fireEvent.change(screen.getByLabelText("Access"), { target: { value: "" } });
    expect(replaceMock).toHaveBeenLastCalledWith("/library", { scroll: false });
  });

  it("has no Filter button", () => {
    renderBar();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
