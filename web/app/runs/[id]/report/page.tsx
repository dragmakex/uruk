import type { Metadata } from "next";
import { ApiDown } from "@/components/ApiDown";
import { Button } from "@/components/Button";
import { ReportView } from "@/components/ReportView";
import { ApiFailure, fetchReport } from "@/lib/api";
import { identityCookieHeader } from "@/lib/server-identity";
import type { ReportView as Report } from "@/lib/types";

export const metadata: Metadata = { title: "Report" };
export const dynamic = "force-dynamic";

/**
 * The exported report, rendered for reading. The report is the
 * scientific record, so the canonical bytes remain available unmodified:
 * Markdown serves `REPORT.md` verbatim and Download PDF serves its
 * deterministic PDF twin, both straight from the engine. The rendering is
 * a readable arrangement of those bytes, never a substitute for them
 * (web/README.md documents this choice).
 */
export default async function ReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  let report: Report;
  try {
    report = await fetchReport(id, await identityCookieHeader());
  } catch (e) {
    if (e instanceof ApiFailure && e.kind === "not_found") {
      return (
        <div className="canvas">
          <div className="empty-state">
            <h1>No report yet</h1>
            <p>
              A report is exported when the run finishes (or is stopped). If
              the run is still live, watch it instead.
            </p>
            <Button href={`/runs/${encodeURIComponent(id)}`} variant="outline" size="sm">
              Back to run
            </Button>
          </div>
        </div>
      );
    }
    const detail =
      e instanceof ApiFailure ? `kind: ${e.kind}` : "unexpected failure";
    return (
      <div className="canvas">
        <div className="page-head">
          <h1>Report</h1>
        </div>
        <ApiDown detail={detail} />
      </div>
    );
  }

  return (
    <ReportView runId={report.run_id} markdown={report.markdown} manifest={report.manifest} />
  );
}
