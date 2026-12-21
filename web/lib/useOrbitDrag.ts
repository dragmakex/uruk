import { useRef, type PointerEvent, type MouseEvent } from "react";

type Press = {
  id: number;
  x: number;
  y: number;
  origin: DOMRect;
  bounds: DOMRect;
  moved: boolean;
};

type AgentEvent = PointerEvent<HTMLButtonElement>;

function settle(button: HTMLButtonElement, from: DOMRect) {
  if (
    !button.animate ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;
  const to = button.getBoundingClientRect();
  button.animate(
    [
      { translate: `${from.left - to.left}px ${from.top - to.top}px` },
      { translate: "0px 0px" },
    ],
    { duration: 360, easing: "cubic-bezier(.2,.82,.22,1)" },
  );
}

// Swap the two orbital positions, not DOM nodes: focus and reading order stay intact.
function drop(button: HTMLButtonElement, start: DOMRect, cancelled: boolean) {
  const from = button.getBoundingClientRect();
  button.style.removeProperty("translate");
  if (!cancelled && !button.classList.contains("lead")) {
    const stage = button.parentElement!;
    const distance = (rect: DOMRect) =>
      Math.hypot(rect.left - from.left, rect.top - from.top);
    let nearest = button;
    let best = distance(start);
    for (const other of stage.querySelectorAll<HTMLButtonElement>(
      ".agent:not(.lead)",
    )) {
      const gap = distance(other.getBoundingClientRect());
      if (other !== button && gap < best) {
        best = gap;
        nearest = other;
      }
    }
    if (nearest !== button) {
      const before = nearest.getBoundingClientRect();
      const slot = button.style.getPropertyValue("--slot");
      button.style.setProperty(
        "--slot",
        nearest.style.getPropertyValue("--slot"),
      );
      nearest.style.setProperty("--slot", slot);
      settle(nearest, before);
    }
  }
  settle(button, from);
}

export function useOrbitDrag(pick: (i: number) => void) {
  const press = useRef<Press | null>(null);
  const consumed = useRef(false);
  function down(e: AgentEvent) {
    if (!e.isPrimary || e.button !== 0 || press.current) return;
    const button = e.currentTarget;
    consumed.current = false;
    button.setPointerCapture(e.pointerId);
    button.dataset.held = "";
    press.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      origin: button.getBoundingClientRect(),
      bounds: button.parentElement!.getBoundingClientRect(),
      moved: false,
    };
  }
  function move(e: AgentEvent) {
    const drag = press.current;
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    const { origin, bounds } = drag;
    const x = Math.min(
      bounds.right - origin.right,
      Math.max(bounds.left - origin.left, dx),
    );
    const y = Math.min(
      bounds.bottom - origin.bottom,
      Math.max(bounds.top - origin.top, dy),
    );
    e.currentTarget.style.translate = `${x}px ${y}px`;
  }
  function end(e: AgentEvent, i?: number) {
    const drag = press.current;
    if (!drag || drag.id !== e.pointerId) return;
    press.current = null;
    const button = e.currentTarget;
    if (drag.moved) drop(button, drag.origin, i === undefined);
    delete button.dataset.held;
    // A touch release can arrive without a compatibility click after dragging.
    consumed.current =
      drag.moved || i === undefined || e.pointerType !== "mouse";
    if (!drag.moved && i !== undefined && e.pointerType !== "mouse") pick(i);
  }
  return (i: number) => ({
    onPointerDown: down,
    onPointerMove: move,
    onPointerUp: (e: AgentEvent) => end(e, i),
    onPointerCancel: (e: AgentEvent) => end(e),
    onLostPointerCapture: (e: AgentEvent) => end(e),
    onClick: (e: MouseEvent<HTMLButtonElement>) => {
      if (!consumed.current || e.detail === 0) pick(i);
      consumed.current = false;
    },
  });
}
