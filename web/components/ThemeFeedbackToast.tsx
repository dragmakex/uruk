"use client";

import { useEffect, useState } from "react";
import {
  THEME_FEEDBACK_EVENT,
  type ThemeFeedbackDetail,
} from "@/lib/theme-feedback";

interface ActiveFeedback extends ThemeFeedbackDetail {
  seq: number;
  leaving: boolean;
}

/**
 * Apple-style floating Liquid Glass HUD pill that confirms a light/dark mode
 * change using pure GPU-composited CSS spring keyframes—zero
 * Framer Motion overhead in RootLayout.
 */
export function ThemeFeedbackToast() {
  const [toast, setToast] = useState<ActiveFeedback | null>(null);

  useEffect(() => {
    let fadeTimer: number | null = null;
    let removeTimer: number | null = null;
    let seq = 0;

    const onFeedback = (event: Event) => {
      const detail = (event as CustomEvent<ThemeFeedbackDetail>).detail;
      if (!detail) return;
      seq += 1;
      setToast({ ...detail, seq, leaving: false });

      if (fadeTimer !== null) window.clearTimeout(fadeTimer);
      if (removeTimer !== null) window.clearTimeout(removeTimer);

      fadeTimer = window.setTimeout(() => {
        setToast((cur) => (cur ? { ...cur, leaving: true } : null));
      }, 1550);
      removeTimer = window.setTimeout(() => {
        setToast(null);
      }, 1820);
    };

    window.addEventListener(THEME_FEEDBACK_EVENT, onFeedback);
    return () => {
      window.removeEventListener(THEME_FEEDBACK_EVENT, onFeedback);
      if (fadeTimer !== null) window.clearTimeout(fadeTimer);
      if (removeTimer !== null) window.clearTimeout(removeTimer);
    };
  }, []);

  return (
    <div className="theme-hud-region" aria-live="polite" aria-atomic="true">
      {toast && (
        <div
          className={`theme-hud-pill${toast.leaving ? " is-leaving" : ""}`}
          role="status"
        >
          <span key={toast.seq} className="theme-hud-content">
            <span className="theme-hud-icon" aria-hidden="true">
              {toast.id === "dark" ? (
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79z" />
                </svg>
              ) : (
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41" />
                </svg>
              )}
            </span>
            <span className="theme-hud-label">{toast.label}</span>
          </span>
        </div>
      )}
    </div>
  );
}
