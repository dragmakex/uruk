import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { fetchCandidates } from "@/lib/api";
import { Button } from "./Button";
import { CandidateHistory } from "./CandidateHistory";
import { Collapse, disclosureProps } from "./Collapse";
import type { ItemCard } from "@/lib/types";
import { formatElo } from "@/lib/format";
import { moveGlyph, orderOf, rankMovement, type RankMove } from "@/lib/ranking";
import { LazyRecordPanel } from "./LazyRecordPanel";

/** How long a row takes to slide to its new place. */
const SLIDE_MS = 420;

function reducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Ranking cards: candidates best-first as the API orders them, showing the
 * recorded rating, match count, and review facts. Unrated
 * candidates say so instead of showing an invented number.
 *
 * When the service reorders the board, each row that changed place slides
 * from where it was and carries the number of places it gained or lost
 * since the previous snapshot. The count stays until the next reorder, so
 * a reader arriving late still sees which way the last result pushed it.
 *
 * Each row is a disclosure: opening it reads that candidate's own match
 * history, so the board answers "why is this one first?" in the record's
 * words rather than in a summary of them.
 */
export function RankingList({
  runId,
  itemCount,
  revision,
}: {
  runId: string;
  itemCount: number;
  revision: string;
}) {
  return (
    <LazyRecordPanel
      label="candidates"
      pagerLabel="Candidates"
      controls="candidate-table"
      summary={`${itemCount} ${itemCount === 1 ? "candidate" : "candidates"} recorded`}
      revision={revision}
      fetchPage={(page, signal) => fetchCandidates(runId, page, signal)}
    >
      {(page) => (
        <RankingRows
          key={page.offset}
          runId={runId}
          items={page.items}
          pageStart={page.offset}
        />
      )}
    </LazyRecordPanel>
  );
}

/** One server-ordered page. Page changes remount it, never imply rank movement. */
export function RankingRows({
  runId,
  items,
  pageStart = 0,
}: {
  runId: string;
  items: ItemCard[];
  pageStart?: number;
}) {
  const list = useRef<HTMLOListElement | null>(null);
  const rows = useRef(new Map<string, HTMLElement>());
  /** Candidates whose history is open now. */
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  /** Candidates whose history has been asked for at least once. */
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  /** Histories still opening or closing: the board's height is in motion. */
  const moving = useRef(new Set<string>());
  /** Bumped when a history comes to rest, so the rows are measured again. */
  const [settled, setSettled] = useState(0);
  const justSettled = useRef(false);
  const tops = useRef(new Map<string, number>());
  const previousOrder = useRef<string[] | null>(null);
  const [movement, setMovement] = useState<Map<string, RankMove>>(
    () => new Map(),
  );
  const order = orderOf(items);
  const placed = order.join("\u0000");

  // Movement is recorded when the board is actually reordered, not on every
  // snapshot: the count then stays put until a later result changes it, so
  // someone arriving between matches still sees which way the last one
  // pushed each row.
  useEffect(() => {
    const before = previousOrder.current;
    previousOrder.current = order;
    if (before === null || before.join("\u0000") === placed) return;
    setMovement(rankMovement(before, items));
    // `order` is rebuilt each snapshot; `placed` is its stable identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placed]);

  // FLIP: measure where the rows were, let React place them, then animate
  // each one back from its old offset. Cheap, and it uses the same layout
  // the browser already computed.
  useLayoutEffect(() => {
    const next = new Map<string, number>();
    // Expanding or collapsing a history changes the board's height. Do not
    // mix that disclosure reflow with rank motion.
    const suppressMotion =
      justSettled.current || expanded.size > 0 || moving.current.size > 0;
    // Places are measured against the board itself, so neither scrolling
    // nor anything arriving above it reads as a rank change.
    const board = list.current;
    const box = board?.getBoundingClientRect();
    const origin = box?.top ?? 0;
    // Client rects are screen pixels; page zoom on large displays makes
    // them larger than the CSS pixels a transform moves by.
    const scale = (box && board?.offsetHeight ? box.height / board.offsetHeight : 1) || 1;
    for (const [id, el] of rows.current) {
      const top = (el.getBoundingClientRect().top - origin) / scale;
      next.set(id, top);
      const was = tops.current.get(id);
      if (was === undefined || Math.abs(was - top) < 1) continue;
      if (suppressMotion) continue;
      if (reducedMotion() || typeof el.animate !== "function") continue;
      el.animate(
        [{ transform: `translateY(${was - top}px)` }, { transform: "none" }],
        { duration: SLIDE_MS, easing: "cubic-bezier(.2,.7,.3,1)" },
      );
    }
    tops.current = next;
    justSettled.current = false;
  }, [expanded, settled, placed]);

  function toggle(id: string) {
    moving.current.add(id);
    setExpanded((before) => {
      const next = new Set(before);
      if (!next.delete(id)) next.add(id);
      return next;
    });
    setOpened((before) => (before.has(id) ? before : new Set(before).add(id)));
  }

  if (items.length === 0) {
    return (
      <p className="micro">
        No candidates yet. Items appear here once Generation drafts them.
      </p>
    );
  }

  return (
    <ol
      id="candidate-list"
      ref={list}
      className="candidate-rows record-table-body"
    >
      {items.map((item, index) => {
        const recorded = movement.get(item.id);
        // An ID absent from the previous page may be an older candidate
        // crossing its boundary, not a new candidate on the full board.
        const move = recorded?.kind === "new" ? null : moveGlyph(recorded);
        const historyId = `candidate-history-${item.id}`;
        const isOpen = expanded.has(item.id);
        return (
          <li key={item.id} className="item-entry">
            {/* The whole row answers a pointer; the button is the control
                keyboards and screen readers use. */}
            <div
              className="item-row"
              ref={(el) => {
                if (el) rows.current.set(item.id, el);
                else rows.current.delete(item.id);
              }}
              onClick={(event) => {
                if (
                  event.target instanceof Element &&
                  event.target.closest(".btn") === null
                ) {
                  toggle(item.id);
                }
              }}
            >
              <div className="item-main">
                <span className="item-title">
                  {pageStart + index + 1}. {item.title}
                </span>
                <p className="item-meta micro">
                  {item.kind}
                  {item.disposition !== "active" ? `, ${item.disposition}` : ""}
                  {item.review_count > 0
                    ? `, ${item.review_count} review${item.review_count === 1 ? "" : "s"}`
                    : ", unreviewed"}
                </p>
              </div>
              <div className="item-rating">
                {item.rating !== null ? (
                  <>
                    <span className="micro-ink">
                      elo {formatElo(item.rating)}, {item.matches_played}{" "}
                      {item.matches_played === 1 ? "match" : "matches"}
                    </span>
                    {item.stale_rating && (
                      <span className="micro stale-flag"> STALE</span>
                    )}
                  </>
                ) : (
                  <span className="micro">unrated</span>
                )}
                {move !== null && (
                  <span className={`rank-move is-${move.kind}`}>
                    <span aria-hidden="true">{move.mark}</span>
                    <span className="visually-hidden"> {move.label}</span>
                  </span>
                )}
              </div>
              <Button
                size="xs"
                variant="outline"
                className="item-history-toggle"
                aria-label={`Matches for ${item.title}`}
                {...disclosureProps(historyId, isOpen)}
                onClick={() => toggle(item.id)}
              >
                <span>Matches</span>
                <svg
                  className="item-history-chevron"
                  width="10"
                  height="10"
                  viewBox="0 0 10 10"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M3.5 1.5 7 5 3.5 8.5" />
                </svg>
              </Button>
            </div>
            <Collapse
              id={historyId}
              open={isOpen}
              onSettled={() => {
                moving.current.delete(item.id);
                justSettled.current = true;
                setSettled((count) => count + 1);
              }}
            >
              {opened.has(item.id) && (
                <CandidateHistory runId={runId} itemId={item.id} />
              )}
            </Collapse>
          </li>
        );
      })}
    </ol>
  );
}
