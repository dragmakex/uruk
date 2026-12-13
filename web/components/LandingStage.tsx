"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ApiFailure, fetchRuns } from "@/lib/api";
import { useRunStream } from "@/lib/sse";
import type { RunOverview } from "@/lib/types";
import { ResearcherStage } from "./ResearcherStage";

/** How often the landing page looks for the run its stage should follow. */
const RUN_POLL_MS = 8000;

/**
 * The run the landing stage follows, asked for as exactly that: the newest
 * run in state `running`, one row, instead of every run this browser has.
 */
const NEWEST_RUNNING = { offset: 0, limit: 1, state: "running" } as const;

/** This browser's newest running run, rechecked while the page is visible. */
function useRunningRun(): RunOverview | null {
  const [run, setRun] = useState<RunOverview | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    const poll = async () => {
      try {
        if (!document.hidden) {
          const next = (await fetchRuns(NEWEST_RUNNING)).runs[0] ?? null;
          if (!cancelled) setRun((cur) => (cur?.id === next?.id ? cur : next));
        }
      } catch (error) {
        // An unreachable or failing API leaves no run to follow right now.
        if (!(error instanceof ApiFailure)) throw error;
        if (!cancelled) setRun(null);
      } finally {
        if (!cancelled) timer = window.setTimeout(() => void poll(), RUN_POLL_MS);
      }
    };
    void poll();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  return run;
}

/**
 * The landing stage follows this browser's newest running run, so its agents
 * act out only what that run records; with nothing running they stay idle.
 */
export function LandingStage() {
  const run = useRunningRun();
  return (
    <div className="landing-stage">
      <header className="landing-identity">
        <h1 className="landing-title">URUKAI</h1>
        <p className="landing-caption">
          <span className="landing-caption-mobile">
            autonomous research team
          </span>
          <span className="landing-caption-desktop">
            An autonomous research team for your deep research goals.
          </span>
        </p>
      </header>
      {run === null ? (
        <ResearcherStage mode="hero" />
      ) : (
        <LiveLandingStage key={run.id} run={run} />
      )}
    </div>
  );
}

function LiveLandingStage({ run }: { run: RunOverview }) {
  const { snapshot } = useRunStream(run.id, null);
  return (
    <>
      <Link
        href={`/runs/${encodeURIComponent(run.id)}`}
        className="landing-live-link"
      >
        <span className="landing-eyebrow-dot" aria-hidden="true" />
        <span className="landing-live-label">Live</span>{" "}
        <span className="landing-live-question">{run.question}</span>
      </Link>
      <ResearcherStage mode="hero" snapshot={snapshot} />
    </>
  );
}
