import type { KeyboardEvent, RefObject } from "react";

/**
 * Arrow-key navigation for an ARIA tablist with a roving tabindex:
 * moves selection to the next (or first/last) tab and moves focus with it.
 * Horizontal lists respond to Left/Right, vertical ones to Up/Down.
 */
export function tablistKeyDown(
  event: KeyboardEvent<HTMLButtonElement>,
  count: number,
  activeIndex: number,
  onSelect: (index: number) => void,
  refs: RefObject<(HTMLButtonElement | null)[]>,
  vertical = false,
): void {
  const forward = vertical ? "ArrowDown" : "ArrowRight";
  const back = vertical ? "ArrowUp" : "ArrowLeft";
  let next: number | null = null;
  if (event.key === forward) next = (activeIndex + 1) % count;
  else if (event.key === back) next = (activeIndex - 1 + count) % count;
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = count - 1;
  else return;
  event.preventDefault();
  onSelect(next);
  refs.current[next]?.focus();
}
