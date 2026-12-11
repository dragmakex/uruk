import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyThemeWithFeedback } from "./theme-feedback";

type StartVT = (cb: () => void) => { ready: Promise<void>; finished: Promise<void> };

function setStartViewTransition(fn: StartVT | undefined) {
  Object.defineProperty(document, "startViewTransition", {
    configurable: true,
    writable: true,
    value: fn,
  });
}

beforeEach(() => {
  delete document.documentElement.dataset.themeReveal;
  delete document.documentElement.dataset.themeTransition;
  document.documentElement.style.removeProperty("--theme-reveal-x");
  document.documentElement.style.removeProperty("--theme-reveal-y");
  document.documentElement.style.removeProperty("--theme-reveal-r");
});

afterEach(() => {
  setStartViewTransition(undefined);
  vi.restoreAllMocks();
});

describe("applyThemeWithFeedback", () => {
  it("runs a circular View Transition from the clicked button and cleans up when finished", async () => {
    let finish!: () => void;
    const finished = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const startVT = vi.fn<StartVT>((cb) => {
      cb();
      return { ready: Promise.resolve(), finished };
    });
    setStartViewTransition(startVT);

    const origin = document.createElement("button");
    origin.getBoundingClientRect = () =>
      ({ left: 100, top: 20, width: 44, height: 44 }) as DOMRect;
    const mutate = vi.fn();

    applyThemeWithFeedback(origin, mutate);

    expect(startVT).toHaveBeenCalledTimes(1);
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(document.documentElement.dataset.themeReveal).toBe("active");
    expect(document.documentElement.style.getPropertyValue("--theme-reveal-x")).toBe("122px");
    expect(document.documentElement.style.getPropertyValue("--theme-reveal-y")).toBe("42px");
    expect(
      Number.parseInt(document.documentElement.style.getPropertyValue("--theme-reveal-r"), 10),
    ).toBeGreaterThan(0);

    finish();
    await Promise.resolve();
    await Promise.resolve();
    expect(document.documentElement.dataset.themeReveal).toBeUndefined();
  });

  it("keeps data-theme-reveal active when an earlier transition aborts during rapid toggling", async () => {
    let rejectFirst!: (reason?: unknown) => void;
    let resolveSecond!: () => void;
    let call = 0;
    setStartViewTransition((cb) => {
      cb();
      call += 1;
      if (call === 1) {
        return {
          ready: Promise.resolve(),
          finished: new Promise<void>((_, reject) => {
            rejectFirst = reject;
          }),
        };
      }
      return {
        ready: Promise.resolve(),
        finished: new Promise<void>((resolve) => {
          resolveSecond = resolve;
        }),
      };
    });

    applyThemeWithFeedback(null, () => {});
    applyThemeWithFeedback(null, () => {});

    // First transition is aborted by the second: must not strip the active reveal flag.
    rejectFirst(new Error("aborted"));
    await new Promise((r) => setTimeout(r, 0));
    expect(document.documentElement.dataset.themeReveal).toBe("active");

    resolveSecond();
    await new Promise((r) => setTimeout(r, 0));
    expect(document.documentElement.dataset.themeReveal).toBeUndefined();
  });

  it("falls back to a CSS crossfade when startViewTransition is absent", () => {
    vi.useFakeTimers();
    try {
      setStartViewTransition(undefined);
      const mutate = vi.fn();
      applyThemeWithFeedback(null, mutate);

      expect(mutate).toHaveBeenCalledTimes(1);
      expect(document.documentElement.dataset.themeTransition).toBe("true");
      vi.advanceTimersByTime(350);
      expect(document.documentElement.dataset.themeTransition).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it("never applies CSS zoom to html (which corrupts View Transitions snapshots)", () => {
    const css = readFileSync(
      path.resolve(import.meta.dirname, "../app/globals.css"),
      "utf8",
    ).replace(/\/\*[\s\S]*?\*\//g, "");
    expect(css).not.toMatch(/\bzoom\s*:/);
    expect(css).toContain("::view-transition-group(root)");
  });
});
