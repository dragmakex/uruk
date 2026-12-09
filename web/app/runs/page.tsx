import { Button } from "@/components/Button";
import type { Metadata } from "next";
import Link from "next/link";
import { ApiDown } from "@/components/ApiDown";
import { PageLinks, readPage, requestedPage } from "@/components/PageLinks";
import { ApiFailure, fetchRuns } from "@/lib/api";
import { queueNote, shortRunId, stateLabel } from "@/lib/format";
import { identityCookieHeader } from "@/lib/server-identity";
import type { RunOverview, RunPage } from "@/lib/types";

export const metadata: Metadata = { title: "Runs" };
export const dynamic = "force-dynamic";

/** Runs shown per page, newest first; each page is its own URL. */
const PAGE_SIZE = 10;

/** A card's status line is deliberately concise. */
function cardState(run: RunOverview): string {
  if (run.state === "running" && run.paused_since !== null) {
    return "queued";
  }
  return stateLabel(run.state);
}

/** Operational detail belongs below the question, not in the status line. */
function cardDetail(run: RunOverview): string | null {
  if (run.state === "queued" && run.queue_position !== null) {
    return `position ${run.queue_position} (${queueNote(run.queue_position)})`;
  }
  if (run.state === "running" && run.paused_since !== null) {
    return "waiting for a slot";
  }
  return null;
}

function RunCard({ run }: { run: RunOverview }) {
  const created = run.created_at.slice(0, 16).replace("T", " ");
  return (
    <Link href={`/runs/${encodeURIComponent(run.id)}`} className="run-card">
      <div className="run-card-top">
        <span className="micro">
          run {shortRunId(run.id)}, {created} UTC
        </span>
        <span className="micro-ink" aria-label="run status">{cardState(run)}</span>
      </div>
      <p className="run-card-question" style={{ margin: 0 }}>
        {run.question}
      </p>
      <p className="micro" style={{ marginTop: 6, marginBottom: 0 }}>
        {run.mode}
        {cardDetail(run) ? `, ${cardDetail(run)}` : ""}
        {run.stop_condition ? `, ${run.stop_condition.replace(/_/g, " ")}` : ""}
        {run.iterations > 0
          ? `, ${run.iterations} round${run.iterations === 1 ? "" : "s"}`
          : ""}
      </p>
    </Link>
  );
}

export default async function RunsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const params = await searchParams;

  let listing: { page: number; totalPages: number; data: RunPage };
  try {
    const cookie = await identityCookieHeader();
    listing = await readPage(requestedPage(params.page), PAGE_SIZE, (page) =>
      fetchRuns(page, cookie),
    );
  } catch (e) {
    const detail =
      e instanceof ApiFailure ? `kind: ${e.kind}` : "unexpected failure";
    return (
      <div className="canvas canvas-narrow">
        <div className="page-head">
          <h1>Runs</h1>
        </div>
        <ApiDown detail={detail} />
      </div>
    );
  }
  const { runs, total } = listing.data;

  return (
    <div className="canvas canvas-narrow">
      <div className="page-head">
        <h1>Runs</h1>
        {total > 0 && (
          <span className="micro">
            {total} run{total === 1 ? "" : "s"}, newest first
          </span>
        )}
      </div>
      {total === 0 ? (
        <div className="empty-state">
          <h2>No runs in this browser yet</h2>
          <p>
            Specify a research goal and Urukai plans, drafts, reviews, and
            ranks candidate answers against it. Runs stay available to this
            browser through an anonymous cookie; clearing site data loses
            access to them.
          </p>
          <Button href="/runs/new" variant="primary" size="md">
            Start research
          </Button>
        </div>
      ) : (
        <>
          <div>
            {runs.map((run) => (
              <RunCard key={run.id} run={run} />
            ))}
          </div>
          <PageLinks
            label="runs"
            page={listing.page}
            totalPages={listing.totalPages}
            hrefFor={(page) => (page === 1 ? "/runs" : `/runs?page=${page}`)}
          />
          <p className="micro" style={{ marginTop: 12 }}>
            Runs started in this browser. Access rests on an anonymous
            cookie: clearing site data loses it, and other browsers cannot
            see these runs.
          </p>
        </>
      )}
    </div>
  );
}
