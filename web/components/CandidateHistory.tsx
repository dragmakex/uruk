"use client";

import { useEffect, useState } from "react";
import { fetchCandidateHistory } from "@/lib/api";
import { formatDelta, formatElo, formatModelIdentity } from "@/lib/format";
import type {
  CandidateHistory as History,
  HistoryEntry,
  HistoryResult,
  HistoryTally,
  MatchMethod,
} from "@/lib/types";
import { Button } from "./Button";
import { RECORD_PAGE_SIZE, RecordTablePager } from "./RecordTableControls";
import "./paged-lists.css";

const RESULT_WORD: Record<HistoryResult, string> = {
  won: "won",
  lost: "lost",
  drew: "drew",
  unresolved: "no basis to decide",
};

/** The one-letter mark, so a column of results scans vertically. */
const RESULT_MARK: Record<HistoryResult, string> = {
  won: "W",
  lost: "L",
  drew: "=",
  unresolved: "–",
};

const METHOD_LABEL: Record<MatchMethod, string> = {
  pairwise: "one-turn comparison",
  debate: "multi-turn debate",
};

const RESULT_ORDER: readonly HistoryResult[] = ["won", "lost", "drew", "unresolved"];

/** "2 won, 1 lost" — only the results that actually occurred. */
function tallyText(tally: HistoryTally): string {
  return RESULT_ORDER.filter((result) => tally[result] > 0)
    .map((result) => `${tally[result]} ${RESULT_WORD[result]}`)
    .join(", ");
}

function HistoryRow({ entry }: { entry: HistoryEntry }) {
  return (
    <li className={`history-row is-${entry.result}`}>
      <span className="history-mark" aria-hidden="true">
        {RESULT_MARK[entry.result]}
      </span>
      <span className="visually-hidden">{RESULT_WORD[entry.result]} </span>
      <span className="history-opponent">{entry.opponent_title}</span>
      <span className="history-elo micro-ink">
        {formatElo(entry.rating_before)}
        <span aria-hidden="true"> {"\u2192"} </span>
        <span className="visually-hidden"> became </span>
        {formatElo(entry.rating_after)}
      </span>
      <span
        className={`history-delta micro ${
          entry.delta > 0 ? "delta-up" : entry.delta < 0 ? "delta-down" : ""
        }`}
      >
        {formatDelta(entry.delta)}
      </span>
      <span className="history-method micro">
        {METHOD_LABEL[entry.method]} · judge {formatModelIdentity(entry.judge_model)}
      </span>
      <p className="history-rationale">{entry.rationale}</p>
    </li>
  );
}

function HistoryPages({ runId, itemId }: { runId: string; itemId: string }) {
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"reading" | "ready" | "failed">("reading");
  // The last page that was read. It stays up, dimmed, while another is read.
  const [history, setHistory] = useState<History | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchCandidateHistory(
      runId,
      itemId,
      { offset: (page - 1) * RECORD_PAGE_SIZE, limit: RECORD_PAGE_SIZE },
      controller.signal,
    )
      .then((next) => {
        if (controller.signal.aborted) return;
        setHistory(next);
        setStatus("ready");
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus("failed");
      });
    return () => controller.abort();
  }, [runId, itemId, page, attempt]);

  const retry = (
    <Button
      size="xs"
      variant="outline"
      onClick={() => {
        setStatus("reading");
        setAttempt((n) => n + 1);
      }}
    >
      Retry
    </Button>
  );

  if (history === null) {
    return status === "failed" ? (
      <div className="history-note history-retry micro" role="alert">
        <span>history could not be read</span>
        {retry}
      </div>
    ) : (
      <p className="history-note micro" role="status">
        reading history…
      </p>
    );
  }
  if (history.total === 0) {
    return <p className="history-note micro">no recorded matches yet</p>;
  }

  return (
    <div className="history">
      <p className="history-tally micro-ink">
        {history.total} match{history.total === 1 ? "" : "es"} ·{" "}
        {tallyText(history.tally)} · newest first
      </p>
      <ol className="history-rows" aria-busy={status === "reading"}>
        {history.matches.map((entry) => (
          <HistoryRow key={entry.id} entry={entry} />
        ))}
      </ol>
      {status === "failed" && (
        <div className="history-retry micro" role="alert">
          <span>page {page} could not be read</span>
          {retry}
        </div>
      )}
      <RecordTablePager
        label="match history"
        page={page}
        totalPages={Math.ceil(history.total / RECORD_PAGE_SIZE)}
        disabled={status === "reading"}
        onPage={(next) => {
          setPage(next);
          setStatus("reading");
        }}
      />
    </div>
  );
}

/**
 * One candidate's matches, read from the record a page at a time, starting
 * when the panel is opened and stopping when it closes. The tally is the
 * service's count over every match, whatever page is shown. A failed read
 * says so rather than showing an empty history, and a candidate with no
 * matches says exactly that.
 */
export function CandidateHistory({
  runId,
  itemId,
}: {
  runId: string;
  itemId: string;
}) {
  // Another candidate starts at its own first page, not this one's.
  return <HistoryPages key={`${runId}/${itemId}`} runId={runId} itemId={itemId} />;
}
