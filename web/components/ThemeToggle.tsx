"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { applyThemeWithFeedback } from "@/lib/theme-feedback";
import { Button } from "./Button";

type Theme = "light" | "dark";

const STORAGE_KEY = "uruk-theme";

function resolveTheme(): Theme {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    stored = null;
  }
  if (stored === "light" || stored === "dark") {
    return stored;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

/**
 * Light/dark switch with pure GPU-composited CSS spring icon feedback and
 * circular View Transition reveal—zero Framer Motion overhead in RootLayout.
 */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  useLayoutEffect(() => {
    const resolved = resolveTheme();
    document.documentElement.dataset.theme = resolved;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot two-pass hydration update
    setTheme(resolved);
  }, []);

  function toggle() {
    const next: Theme = (theme ?? resolveTheme()) === "dark" ? "light" : "dark";
    applyThemeWithFeedback(
      buttonRef.current,
      () => {
        document.documentElement.dataset.theme = next;
        try {
          localStorage.setItem(STORAGE_KEY, next);
        } catch {
          // Private-mode storage failures only lose persistence, not the toggle.
        }
        setTheme(next);
      },
    );
  }

  const isDark = theme === "dark";
  const nextLabel = isDark ? "Light" : "Dark";

  return (
    <Button
      ref={buttonRef}
      variant="outline"
      size="xs"
      onClick={toggle}
      className="theme-toggle-btn"
      aria-label={nextLabel}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
    >
      <span
        key={isDark ? "sun" : "moon"}
        className="theme-toggle-icon"
        aria-hidden="true"
      >
        {isDark ? (
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41" />
          </svg>
        ) : (
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79z" />
          </svg>
        )}
      </span>
    </Button>
  );
}
