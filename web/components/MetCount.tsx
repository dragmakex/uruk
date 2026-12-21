"use client";
import { useSyncExternalStore } from "react";
import { specialists } from "@/lib/crew";

let visited = 0;
const listeners = new Set<() => void>();

/** The stage publishes its progress; the header count subscribes to it. */
export function publishMet(count: number) {
  if (count === visited) return;
  visited = count;
  for (const listener of listeners) listener();
}

export function MetCount() {
  const met = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => visited,
    () => 0,
  );
  return (
    <div className="headcount">
      <span aria-hidden="true">
        {specialists.map(({ name }, i) => (
          <i key={name} className={i < met ? "met" : ""} />
        ))}
      </span>
      {`${met}/${specialists.length}`}
      <span className="met-word">&nbsp;met</span>
    </div>
  );
}
