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

// Invert the rounded orbit in globals.css at the actual release point.
// Subtract the current turn so resuming the clock doesn't move the drop.
function place(button: HTMLButtonElement, bounds: DOMRect) {
  const rect = button.getBoundingClientRect();
  const style = getComputedStyle(button);
  const x =
    ((rect.left + rect.width / 2 - bounds.left) / bounds.width - 0.5) /
    Number(style.getPropertyValue("--rx"));
  const y =
    ((rect.top + rect.height / 2 - bounds.top) / bounds.height - 0.5) /
    Number(style.getPropertyValue("--ry"));
  const turn = Number(style.getPropertyValue("--turn"));
  const phase = Math.atan2(y, x) / (2 * Math.PI) - turn;
  button.style.setProperty("--phase", String(phase));
  button.style.setProperty("--orbit-radius", String((x ** 4 + y ** 4) ** 0.25));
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
    if (drag.moved) {
      if (i !== undefined) place(button, drag.bounds);
      button.style.removeProperty("translate");
    }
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
