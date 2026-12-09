"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { fetchTaskReasoning } from "@/lib/api";
import type { ReasoningTrace, TaskReasoning } from "@/lib/types";
import { Button } from "./Button";
import { ThinkingBubbles } from "./ThinkingBubbles";

/** How long a burst of `revision` changes settles before one re-read. */
const REVISION_SETTLE_MS = 400;

/** The most traces the service hands over in one read. */
const MAX_LIMIT = 100;

/**
 * The part of a task's reasoning that has been read: one unbroken stretch,
 * oldest first. A trace is addressed by how many older traces precede it,
 * which stays true while newer ones are recorded; the server's offsets count
 * from the newest and shift every time one is.
 */
interface Loaded {
  traces: readonly ReasoningTrace[];
  /** Traces older than the first one held. */
  earlier: number;
  /** The latest total the server stated; offsets are measured against it. */
  total: number;
}

/**
 * Fold a fresh newest page into what is held. Held traces older than the
 * page stay; anything the page covers is replaced by it, so a streaming
 * trace grows in place. If more traces arrived than one page holds, the
 * stretch would have a hole, so it restarts from the page.
 */
function withNewest(held: Loaded | null, page: TaskReasoning): Loaded {
  const pageEarlier = page.total - page.offset - page.reasoning.length;
  const fresh = [...page.reasoning].reverse();
  if (held === null || pageEarlier > held.earlier + held.traces.length) {
    return { traces: fresh, earlier: pageEarlier, total: page.total };
  }
  const kept = held.traces.slice(0, Math.max(0, pageEarlier - held.earlier));
  return {
    traces: kept.concat(fresh),
    earlier: Math.min(held.earlier, pageEarlier),
    total: page.total,
  };
}

/**
 * How many of the newest traces reach back to the oldest one still marked
 * as streaming, or 0 when none is. Only a re-read can finish such a trace,
 * so the newest read stretches to cover it.
 */
function streamingReach(traces: readonly ReasoningTrace[]): number {
  const oldest = traces.findIndex((trace) => trace.streaming);
  return oldest === -1 ? 0 : traces.length - oldest;
}

/** The element whose scrolling moves `element` on screen. */
function scrollerOf(element: HTMLElement): Element | Window {
  for (
    let node = element.parentElement;
    node !== null && node !== document.body;
    node = node.parentElement
  ) {
    const overflow = getComputedStyle(node).overflowY;
    if (
      (overflow === "auto" || overflow === "scroll") &&
      node.scrollHeight > node.clientHeight
    ) {
      return node;
    }
  }
  return window;
}

interface ThreadProps {
  runId: string;
  taskId: string;
  role: string;
  pageSize: number;
  compact: boolean;
  revision?: string;
  fallback?: ReactNode;
  initial?: TaskReasoning;
}

function Thread({
  runId,
  taskId,
  role,
  pageSize,
  compact,
  revision,
  fallback,
  initial,
}: ThreadProps) {
  const [loaded, setLoaded] = useState<Loaded | null>(() =>
    initial === undefined ? null : withNewest(null, initial),
  );
  const [newest, setNewest] = useState<"reading" | "ready" | "failed">(
    initial === undefined ? "reading" : "ready",
  );
  const [older, setOlder] = useState<"idle" | "reading" | "failed">("idle");

  // What has been read, where a finishing read can fold into it without
  // waiting for a render; `loaded` is the copy on screen.
  const held = useRef(loaded);
  const seeded = useRef(initial !== undefined);
  const newestRead = useRef<AbortController | null>(null);
  const olderRead = useRef<AbortController | null>(null);
  const seenRevision = useRef(revision);
  const root = useRef<HTMLDivElement>(null);
  /** Where the thread's bottom edge sat just before earlier traces landed. */
  const heldBottom = useRef<number | null>(null);

  /** Read from offset 0; at most one such read is in flight. */
  const readNewest = useCallback(async () => {
    newestRead.current?.abort();
    const controller = new AbortController();
    newestRead.current = controller;
    try {
      for (;;) {
        const reach = streamingReach(held.current?.traces ?? []);
        const page = await fetchTaskReasoning(
          runId,
          taskId,
          { offset: 0, limit: Math.min(MAX_LIMIT, Math.max(pageSize, reach)) },
          { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        const next = withNewest(held.current, page);
        held.current = next;
        setLoaded(next);
        setNewest("ready");
        // A trace that was streaming when a newer one was recorded now sits
        // behind this page, frozen mid-sentence. Read again, far enough back
        // to bring it up to date.
        const stale = streamingReach(next.traces);
        if (stale <= page.reasoning.length || stale > MAX_LIMIT) return;
      }
    } catch {
      if (!controller.signal.aborted) setNewest("failed");
    }
  }, [runId, taskId, pageSize]);

  useEffect(() => {
    if (!seeded.current) void readNewest();
    return () => {
      newestRead.current?.abort();
      olderRead.current?.abort();
    };
  }, [readNewest]);

  // A new revision means the newest trace may have grown or been joined by
  // another: re-read that page alone, once the burst of changes settles.
  useEffect(() => {
    if (seenRevision.current === revision) return;
    seenRevision.current = revision;
    const timer = window.setTimeout(() => void readNewest(), REVISION_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [revision, readNewest]);

  // Earlier traces land above the reader. Scroll by exactly what they pushed
  // the thread down, so the words being read stay where they were.
  useLayoutEffect(() => {
    const before = heldBottom.current;
    heldBottom.current = null;
    if (before === null || root.current === null) return;
    const pushed = root.current.getBoundingClientRect().bottom - before;
    if (pushed !== 0) {
      scrollerOf(root.current).scrollBy({ top: pushed, behavior: "instant" });
    }
  }, [loaded]);

  const retry = () => {
    setNewest("reading");
    void readNewest();
  };

  const readEarlier = async () => {
    const from = held.current;
    if (from === null) return;
    olderRead.current?.abort();
    const controller = new AbortController();
    olderRead.current = controller;
    setOlder("reading");
    let total = from.total;
    try {
      for (;;) {
        const page = await fetchTaskReasoning(
          runId,
          taskId,
          { offset: total - from.earlier, limit: pageSize },
          { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        // Traces recorded since `total` was stated shift this page toward
        // ones already held; drop that overlap, and if it was the whole
        // page, ask again against the total just learned.
        const overlap = Math.max(0, page.total - total);
        total = page.total;
        const earlier = page.reasoning.slice(overlap).reverse();
        if (earlier.length === 0 && overlap > 0) continue;
        const now = held.current;
        // A newest read that restarted the stretch meanwhile left nothing
        // for this page to join; the reader can ask again from there.
        if (now !== null && now.earlier === from.earlier) {
          heldBottom.current = root.current?.getBoundingClientRect().bottom ?? null;
          const next = {
            traces: earlier.concat(now.traces),
            earlier: now.earlier - earlier.length,
            total: Math.max(now.total, total),
          };
          held.current = next;
          setLoaded(next);
        }
        setOlder("idle");
        return;
      }
    } catch {
      if (!controller.signal.aborted) setOlder("failed");
    }
  };

  if (loaded === null) {
    return newest === "failed" ? (
      <div className="reasoning-thread-note" role="alert">
        <span>Reasoning could not be read.</span>
        <Button size="xs" variant="outline" onClick={retry}>
          Retry
        </Button>
      </div>
    ) : (
      <p className="reasoning-thread-note" role="status">
        Reading reasoning…
      </p>
    );
  }

  if (loaded.traces.length === 0) {
    return (
      fallback ?? (
        <p className="reasoning-thread-note">
          No reasoning recorded for this task.
        </p>
      )
    );
  }

  return (
    <div className="reasoning-thread" ref={root}>
      {loaded.earlier > 0 && (
        <div className="reasoning-thread-earlier">
          <Button
            size="xs"
            variant="outline"
            disabled={older === "reading"}
            onClick={() => void readEarlier()}
          >
            Show earlier reasoning
          </Button>
          <span className="micro" role="status">
            {older === "reading"
              ? "reading…"
              : older === "failed"
                ? "could not be read; try again"
                : `${loaded.earlier} earlier`}
          </span>
        </div>
      )}
      <ThinkingBubbles
        role={role}
        traces={loaded.traces}
        compact={compact}
        firstStep={loaded.earlier + 1}
      />
      {newest === "failed" && (
        <div className="reasoning-thread-note" role="alert">
          <span>Newer reasoning could not be read.</span>
          <Button size="xs" variant="outline" onClick={retry}>
            Retry
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * One task's provider reasoning as a message thread: the newest reply at the
 * bottom, earlier ones fetched a page at a time on request. Only the newest
 * page is read on mount and re-read when `revision` changes, so a long
 * history costs nothing until the reader asks for it. `fallback` stands in
 * when the task has no recorded trace; `initial` is a newest page the server
 * already read, which spares the first request.
 */
export function ReasoningThread({
  runId,
  taskId,
  role,
  pageSize = 1,
  compact = false,
  revision,
  fallback,
  initial,
}: {
  runId: string;
  taskId: string;
  role: string;
  pageSize?: number;
  compact?: boolean;
  revision?: string;
  fallback?: ReactNode;
  initial?: TaskReasoning;
}) {
  // Keyed by what a read is addressed with: another task starts a new
  // thread rather than inheriting this one's traces and pending reads.
  return (
    <Thread
      key={`${runId}/${taskId}/${pageSize}`}
      runId={runId}
      taskId={taskId}
      role={role}
      pageSize={pageSize}
      compact={compact}
      revision={revision}
      fallback={fallback}
      initial={initial}
    />
  );
}
