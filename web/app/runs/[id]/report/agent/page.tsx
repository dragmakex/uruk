import type { Metadata } from "next";
import { AgentReportView } from "@/components/AgentReportView";
import { ApiDown } from "@/components/ApiDown";
import { Button } from "@/components/Button";
import { ApiFailure, fetchAgentReport } from "@/lib/api";
import { identityCookieHeader } from "@/lib/server-identity";

export const metadata: Metadata = { title: "Agent report" };
export const dynamic = "force-dynamic";

/**
 * The agent export, shown for people. `AGENT_REPORT.json` stays the
 * record: Download JSON serves it unmodified from the engine, and this
 * page only lays out what the file holds. Each collection is paged on the
 * server through its own query parameter (`?research_records=2`), so the
 * page never carries more than ten records per collection.
 */
export default async function AgentReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;

  let report: unknown;
  try {
    report = await fetchAgentReport(id, await identityCookieHeader());
  } catch (e) {
    if (e instanceof ApiFailure && e.kind === "not_found") {
      return (
        <div className="canvas">
          <div className="empty-state">
            <h1>No agent report yet</h1>
            <p>
              The agent report is exported when the run finishes (or is stopped). If the run is
              still live, watch it instead.
            </p>
            <Button href={`/runs/${encodeURIComponent(id)}`} variant="outline" size="sm">
              Back to run
            </Button>
          </div>
        </div>
      );
    }
    const detail = e instanceof ApiFailure ? `kind: ${e.kind}` : "unexpected failure";
    return (
      <div className="canvas">
        <div className="page-head">
          <h1>Agent report</h1>
        </div>
        <ApiDown detail={detail} />
      </div>
    );
  }

  const pages: Record<string, number> = {};
  for (const [key, value] of Object.entries(await searchParams)) {
    const page = typeof value === "string" ? Number(value) : Number.NaN;
    if (Number.isInteger(page) && page >= 1) pages[key] = page;
  }

  return <AgentReportView runId={id} report={report} pages={pages} />;
}
