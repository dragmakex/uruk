"use client";

import { useEffect } from "react";

const INTERACTIVE_SELECTOR =
  ".btn, .nav-pill, .wordmark, .choice, .check-line, .run-card, .stage-mini-agent, .stage-exchange-pill, .stage-character-hit, summary.item-row";

const TEXT_FIELD_SELECTOR =
  "input:not([type='radio']):not([type='checkbox']):not([type='file']), textarea, select";

/**
 * Universal Apple HIG tactile interaction feedback across the entire app:
 * - Spring press & glass sheen pulse on every button, nav pill, choice tile,
 *   checkbox row, disclosure summary, run card, and interactive agent.
 * - Soft luminous focus bloom when entering any text box, textarea, or select.
 * Zero inline style mutations (preserves Button style-isolation invariants).
 */
export function InteractionFeedback() {
  useEffect(() => {
    const clickTimers = new WeakMap<Element, number>();
    const focusTimers = new WeakMap<Element, number>();

    const triggerPulse = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return;
      const control = target.closest(INTERACTIVE_SELECTOR);
      if (!control) return;
      if (control instanceof HTMLButtonElement && control.disabled) return;

      const prev = clickTimers.get(control);
      if (prev !== undefined) window.clearTimeout(prev);

      control.classList.remove("is-clicking");
      void (control as HTMLElement).offsetWidth;
      control.classList.add("is-clicking");

      const tid = window.setTimeout(() => {
        control.classList.remove("is-clicking");
        clickTimers.delete(control);
      }, 420);
      clickTimers.set(control, tid);
    };

    const triggerFieldBloom = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return;
      if (!target.matches(TEXT_FIELD_SELECTOR)) return;

      const prev = focusTimers.get(target);
      if (prev !== undefined) window.clearTimeout(prev);

      target.classList.remove("is-focusing");
      void (target as HTMLElement).offsetWidth;
      target.classList.add("is-focusing");

      const tid = window.setTimeout(() => {
        target.classList.remove("is-focusing");
        focusTimers.delete(target);
      }, 440);
      focusTimers.set(target, tid);
    };

    const onClick = (e: MouseEvent) => triggerPulse(e.target);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        triggerPulse(e.target);
      }
    };
    const onFocusIn = (e: FocusEvent) => triggerFieldBloom(e.target);

    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("focusin", onFocusIn, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("focusin", onFocusIn, true);
    };
  }, []);

  return null;
}
