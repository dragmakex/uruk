"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

/**
 * Longer than any disclosure transition in globals.css (`.collapse`). The
 * browser's own `transitionend` normally settles a disclosure; this covers
 * the cases where none fires (no `@starting-style`, a hidden tab, jsdom).
 */
const SETTLE_FALLBACK_MS = 400;

/** A nested disclosure that is animating its own height right now. */
const MOVING_INSIDE =
  '.collapse[data-state="opening"], .collapse[data-state="closing"], .collapse[data-resizing]';

function reducedMotion(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** What a trigger needs to announce and point at the `Collapse` it controls. */
export function disclosureProps(id: string, open: boolean) {
  return { "aria-expanded": open, "aria-controls": id } as const;
}

/** Hand a settled disclosure's height back to its content. */
function releaseHeight(box: HTMLElement) {
  if (box.dataset.resizing === undefined) return;
  delete box.dataset.resizing;
  box.style.transition = "none";
  box.style.removeProperty("grid-template-rows");
  void box.offsetHeight;
  box.style.removeProperty("transition");
}

interface CollapseProps {
  /** The id a trigger names in `aria-controls`. */
  id: string;
  open: boolean;
  children: ReactNode;
  /** Layout hooks for the region itself. */
  className?: string;
  role?: "region" | "group" | "tabpanel";
  "aria-label"?: string;
  "aria-labelledby"?: string;
  /** Called once each open or close has finished moving. */
  onSettled?: (open: boolean) => void;
}

/**
 * A region that opens and closes smoothly whatever its height: the grid row
 * runs between `0fr` and `1fr` while the content fades. Closed content is
 * `inert` at once and `hidden` when the close has finished, so it is out of
 * the tab order and the accessibility tree. While open, a change in the
 * content's own height (a page arriving, a note appearing) is eased the same
 * way rather than jumping. Under reduced motion nothing moves.
 */
export function Collapse({
  id,
  open,
  children,
  className,
  onSettled,
  ...labelling
}: CollapseProps) {
  const [motion, setMotion] = useState({ open, moving: false });
  if (motion.open !== open) setMotion({ open, moving: true });
  const box = useRef<HTMLDivElement | null>(null);
  const content = useRef<HTMLDivElement | null>(null);

  // A toggle takes the height back from a resize still in flight.
  useLayoutEffect(() => {
    if (box.current !== null) releaseHeight(box.current);
  }, [open]);

  useEffect(() => {
    if (!motion.moving) return;
    const timer = window.setTimeout(
      () => setMotion((now) => (now.moving ? { open: now.open, moving: false } : now)),
      reducedMotion() ? 0 : SETTLE_FALLBACK_MS,
    );
    return () => window.clearTimeout(timer);
  }, [motion]);

  const wasMoving = useRef(false);
  useEffect(() => {
    if (wasMoving.current && !motion.moving) onSettled?.(motion.open);
    wasMoving.current = motion.moving;
  }, [motion, onSettled]);

  // Ease a change in the open content's height: hold the row at the height
  // it had, then let it run to the new one.
  useEffect(() => {
    const outer = box.current;
    const inner = content.current;
    if (outer === null || inner === null || typeof ResizeObserver === "undefined") {
      return;
    }
    let last: { width: number; height: number } | null = null;
    let release = 0;
    const observer = new ResizeObserver((entries) => {
      const { width, height } = entries[entries.length - 1]!.contentRect;
      const before = last;
      last = { width, height };
      // A reflow at a new width is a resize of the page, not new content.
      if (before === null || before.width !== width) return;
      if (Math.abs(before.height - height) < 1) return;
      if (outer.dataset.state !== "open" || reducedMotion()) return;
      // A nested disclosure is already moving this height itself.
      if (outer.querySelector(MOVING_INSIDE) !== null) return;
      const from =
        outer.dataset.resizing === undefined
          ? before.height
          : Number.parseFloat(getComputedStyle(outer).gridTemplateRows);
      if (!Number.isFinite(from)) return;
      outer.dataset.resizing = "true";
      outer.style.transition = "none";
      outer.style.gridTemplateRows = `${from}px`;
      void outer.offsetHeight;
      outer.style.removeProperty("transition");
      outer.style.gridTemplateRows = `${height}px`;
      window.clearTimeout(release);
      release = window.setTimeout(() => releaseHeight(outer), SETTLE_FALLBACK_MS);
    });
    observer.observe(inner);
    return () => {
      observer.disconnect();
      window.clearTimeout(release);
    };
  }, []);

  const state = motion.moving
    ? open
      ? "opening"
      : "closing"
    : open
      ? "open"
      : "closed";

  return (
    <div
      {...labelling}
      ref={box}
      id={id}
      className={className === undefined ? "collapse" : `collapse ${className}`}
      data-state={state}
      hidden={state === "closed"}
      inert={!open}
      onTransitionEnd={(event) => {
        if (
          event.target !== event.currentTarget ||
          event.propertyName !== "grid-template-rows"
        ) {
          return;
        }
        releaseHeight(event.currentTarget);
        setMotion((now) => (now.moving ? { open: now.open, moving: false } : now));
      }}
    >
      <div ref={content} className="collapse-body">
        {children}
      </div>
    </div>
  );
}
