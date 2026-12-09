"use client";

import { Button, ButtonGroup } from "./Button";
import { useCallback, useEffect, useRef, useState } from "react";
import { stopRun } from "@/lib/api";
import { humanizeFailure } from "@/lib/errors";
import {
  elapsedBetween,
  formatClock,
  isTerminal,
  pausedNote,
  queuedNote,
  rankingMethod,
  roundLabel,
  stateLabel,
} from "@/lib/format";
import { useRunStream, type StreamStatus } from "@/lib/sse";
import type { RunSnapshot } from "@/lib/types";
import { moveSentence, type WorkMove } from "@/lib/handoff";
import { roleLabel } from "@/lib/roles";
import { DecisionLedger } from "./DecisionLedger";
import { RankingList } from "./RankingList";
import { RankedOverview } from "./RankedOverview";
import { RunCommandStrip } from "./RunCommandStrip";
import { ResearcherStage } from "./ResearcherStage";
import { TournamentFeed } from "./TournamentFeed";
import "./live-dashboard.css";

type RecordTab = "matches" | "candidates" | "decisions";

function connectionNote(status: StreamStatus): string | null {
  switch (status) {
    case "connecting":
      return "connecting";
    case "reconnecting":
      return "connection lost, retrying";
    case "failed":
      return "stream closed, data may be stale";
    case "ended":
      return null; // The terminal banner already says the run finished.
    case "live":
      return null;
  }
}

/**
 * Research seconds consumed: from the run's first start, minus every
 * settled provider wait and the one still open. Null while queued. Live
 * runs tick against now (frozen during a provider wait), finished runs
 * freeze at their last update.
 */
function useElapsedSeconds(snapshot: RunSnapshot | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  const running = snapshot !== null && !isTerminal(snapshot.run.state);

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);

  if (snapshot === null || snapshot.run.started_at === null) return null;
  const settled = snapshot.run.paused_secs;
  if (!running) {
    const total = elapsedBetween(snapshot.run.started_at, snapshot.run.updated_at);
    return total === null ? null : Math.max(0, total - settled);
  }
  const wait = snapshot.run.provider_wait;
  const end = wait !== null ? Date.parse(wait.since) : now;
  const started = Date.parse(snapshot.run.started_at);
  if (Number.isNaN(started) || Number.isNaN(end)) return null;
  return Math.max(0, Math.floor((end - started) / 1000) - settled);
}

/**
 * The streamlined Apple HIG live run view: sticky glass header with real
 * budget and state facts, the interactive live agent arena with live
 * agent-to-agent messaging and Apple Messages-style thinking bubbles, the
 * glanceable top-five ranking overview, and a clean segmented workspace for
 * Matches, Candidates, and Decisions.
 */
export function LiveRun({
  runId,
  initial,
}: {
  runId: string;
  initial: RunSnapshot | null;
}) {
  const stream = useRunStream(runId, initial);
  const snapshot = stream.snapshot;
  const elapsed = useElapsedSeconds(snapshot);
  const [stopping, setStopping] = useState(false);
  const [stopError, setStopError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<RecordTab>("matches");
  const headRef = useRef<HTMLDivElement | null>(null);
  const hasSnapshot = snapshot !== null;

  // Measure the sticky header whenever its content reflows so sticky offsets
  // stay aligned across phone, tablet, desktop, and 4K viewports.
  useEffect(() => {
    const head = headRef.current;
    if (head === null) return;
    const sync = () => {
      const height = Math.round(head.getBoundingClientRect().height);
      if (height > 0) {
        document.documentElement.style.setProperty(
          "--run-head-height",
          `${height}px`,
        );
      }
    };
    sync();
    if (typeof ResizeObserver === "undefined") {
      return () =>
        document.documentElement.style.removeProperty("--run-head-height");
    }
    const observer = new ResizeObserver(sync);
    observer.observe(head);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty("--run-head-height");
    };
  }, [hasSnapshot]);

  // Announce state transitions politely, not every snapshot.
  const [announcement, setAnnouncement] = useState("");
  const lastAnnounced = useRef<string | null>(null);
  useEffect(() => {
    if (snapshot === null) return;
    const key = snapshot.run.state;
    if (lastAnnounced.current !== key) {
      lastAnnounced.current = key;
      setAnnouncement(`Run is ${stateLabel(snapshot.run.state)}.`);
    }
  }, [snapshot]);

  const handleMove = useCallback((move: WorkMove) => {
    setAnnouncement(moveSentence(move, roleLabel));
  }, []);

  async function onStop() {
    if (!window.confirm("Stop this run? Pending work is cancelled.")) return;
    setStopping(true);
    setStopError(null);
    try {
      await stopRun(runId);
      // The stream reports the cancelled state; nothing else to do here.
    } catch (e) {
      setStopError(humanizeFailure(e).message);
    } finally {
      setStopping(false);
    }
  }

  if (snapshot === null) {
    return (
      <div className="canvas">
        {stream.status === "failed" ? (
          <div className="error-box" role="alert">
            <h1>Can&apos;t connect right now</h1>
            <p>
              We couldn&apos;t load this research run right now. Make sure the
              research service is running, then refresh the page.
            </p>
          </div>
        ) : stream.parseErrors > 0 ? (
          <div className="error-box" role="alert">
            <h1>Update needed</h1>
            <p>
              This page received an unexpected update from the research service.
              Please refresh the page or restart the app to get back in sync.
            </p>
          </div>
        ) : (
          <div className="empty-state" aria-busy="true">
            <h1>Connecting</h1>
            <p>Waiting for the first run snapshot from the API.</p>
          </div>
        )}
      </div>
    );
  }

  const { run, goal, stats, usage } = snapshot;
  const terminal = isTerminal(run.state);
  const onQueue = run.queue_position !== null;
  const note = connectionNote(stream.status);
  const method = rankingMethod(goal.budget.max_debate_turns);
  const modeLabel = goal.mode === "task" ? "Bounded task" : "Research tournament";

  const tabs: Array<{ id: RecordTab; label: string; count: number }> = [
    { id: "matches", label: "Matches", count: stats.matches },
    { id: "candidates", label: "Candidates", count: stats.items },
    { id: "decisions", label: "Decisions", count: stats.decisions },
  ];

  return (
    <>
      <div className="run-head" ref={headRef}>
        <h1 className="run-head-question" title={goal.question}>
          {goal.question}
        </h1>
        <div className="run-head-facts">
          <span className="micro-ink">{method}</span>
          <span className="micro-ink">
            {roundLabel(run.state, run.iterations, goal.budget.max_iterations)}
          </span>
          <span className="micro-ink" aria-label="elapsed time" suppressHydrationWarning>
            {elapsed !== null ? formatClock(elapsed) : "--:--"}
          </span>
          {note !== null && <span className="conn-note">{note}</span>}
          {!terminal && (
            <Button
              variant="outline"
              size="sm"
              onClick={onStop}
              disabled={stopping}
            >
              {stopping ? "Stopping" : "Stop"}
            </Button>
          )}
        </div>
        <RunCommandStrip snapshot={snapshot} />
      </div>

      <div className="canvas">
        <p className="visually-hidden" aria-live="polite">
          {announcement}
        </p>

        {stopError !== null && (
          <div className="error-box" role="alert" style={{ marginBottom: 24 }}>
            <h2>Failed</h2>
            <p>{stopError}</p>
          </div>
        )}

        {terminal && (
          <div
            className="empty-state"
            style={{ marginBottom: 28, maxWidth: "none" }}
          >
            <h2>
              {stateLabel(run.state).replace(/^./, (letter) =>
                letter.toUpperCase(),
              )}
            </h2>
            <p>
              {usage.model_calls} model calls,{" "}
              {usage.tokens.toLocaleString("en-US")} tokens,{" "}
              {usage.cost_usd !== null
                ? `$${usage.cost_usd.toFixed(4)}`
                : "cost unknown"}
              .
            </p>
            <ButtonGroup equal>
              <Button
                href={`/runs/${encodeURIComponent(run.id)}/report`}
                variant="primary"
                size="cta"
              >
                Human report
              </Button>
              <Button
                href={`/api/runs/${encodeURIComponent(run.id)}/report.json`}
                variant="outline"
                size="cta"
              >
                Agent report
              </Button>
            </ButtonGroup>
          </div>
        )}

        {run.queue_position !== null && (
          <div
            className="empty-state"
            role="status"
            aria-label="Queued"
            style={{ marginBottom: 28, maxWidth: "none" }}
          >
            <h2>Queued</h2>
            <p>
              {run.queue_provider_waiting
                ? `${queuedNote(run.queue_position, run.eta_seconds)} The engine is at capacity right now, so the runs ahead are paused. Yours starts automatically when its turn comes.`
                : `${queuedNote(run.queue_position, run.eta_seconds)} Stop remains available.`}
            </p>
          </div>
        )}

        {!onQueue && !terminal && run.provider_wait !== null && (
          <div
            className="empty-state"
            role="status"
            aria-label="Paused"
            style={{ marginBottom: 24, maxWidth: "none" }}
          >
            <h2>Queued</h2>
            <p>{pausedNote()} Stop remains available.</p>
          </div>
        )}

        {/* A run waiting on the queue has no agents, matches, or
            candidates to show: an empty arena would imply activity
            that has not started yet. */}
        {!onQueue && (
          <div className="live-dashboard-stack">
            {/* 1. Interactive live agent arena with messages & thinking bubbles */}
            <ResearcherStage
              snapshot={snapshot}
              mode="live"
              onMove={handleMove}
            />

            {/* 2. Glanceable top-five leading candidates */}
            <div id="run-overview">
              <RankedOverview snapshot={snapshot} />
            </div>

            {/* 3. Unified Apple HIG segmented workspace for Matches, Candidates & Decisions */}
            <section
              id="run-records"
              className="live-records-shell"
              aria-label="Run records"
            >
              <div className="live-records-head">
                <div className="live-records-heading">
                  <h2>Tournament &amp; records</h2>
                  <span className="live-mode-chip">{modeLabel}</span>
                </div>

                <div
                  className="live-segmented"
                  role="tablist"
                  aria-label="Record views"
                >
                  {tabs.map((tab) => {
                    const selected = activeTab === tab.id;
                    return (
                      <Button
                        key={tab.id}
                        id={`tab-${tab.id}`}
                        role="tab"
                        variant={selected ? "primary" : "outline"}
                        size="xs"
                        className="live-seg-btn"
                        aria-selected={selected}
                        aria-controls={`panel-${tab.id}`}
                        onClick={() => setActiveTab(tab.id)}
                      >
                        <span>{tab.label}</span>
                        <span className="live-seg-count" aria-hidden="true">
                          {tab.count.toLocaleString("en-US")}
                        </span>
                      </Button>
                    );
                  })}
                </div>
              </div>

              <div
                id="panel-matches"
                role="tabpanel"
                aria-labelledby="tab-matches"
                className="live-records-panel"
                hidden={activeTab !== "matches"}
              >
                <TournamentFeed
                  key={run.id}
                  runId={run.id}
                  matchCount={stats.matches}
                />
              </div>

              <div
                id="panel-candidates"
                role="tabpanel"
                aria-labelledby="tab-candidates"
                className="live-records-panel"
                hidden={activeTab !== "candidates"}
              >
                <RankingList
                  key={runId}
                  runId={runId}
                  itemCount={stats.items}
                  revision={`${run.updated_at}:${snapshot.plan?.revision ?? "none"}:${stats.items}:${stats.matches}:${stats.reviews}:${stats.decisions}`}
                />
              </div>

              <div
                id="panel-decisions"
                role="tabpanel"
                aria-labelledby="tab-decisions"
                className="live-records-panel"
                hidden={activeTab !== "decisions"}
              >
                <DecisionLedger
                  key={runId}
                  runId={runId}
                  decisionCount={stats.decisions}
                />
              </div>
            </section>
          </div>
        )}
      </div>
    </>
  );
}
