import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AgentReportView } from "./AgentReportView";

const records = Array.from({ length: 23 }, (_, index) => ({
  id: `item_${index + 1}`,
  kind: "hypothesis",
  rating: 1200 + index,
  derivation: null,
  hypothesis: { claim: `claim ${index + 1}`, predictions: [] },
  parent_ids: [],
}));

const report = {
  format_version: 1,
  human_report_markdown: `# q\n\n${"long text ".repeat(40)}`,
  manifest: {
    state: "completed",
    partial: false,
    uruk_version: "0.1.0",
    schema_version: 1,
    goal: { question: "why do these measurements disagree" },
    counts: { items: 7, sources: 1 },
    usage: { model_calls: 19, tokens: 16361, cost_usd: null, cost_note: "cost unknown" },
    prompts: [{ id: "meta.deliverable", hash: "500b13ed" }],
  },
  top_finding_ids: ["item_1", "item_2"],
  research_records: records,
  sources: [{ id: "src_1", title: "study-a", origin: { kind: "local_file" } }],
  works: [],
  searches: [],
  future_collection: [{ id: "x_1" }],
  future_note: "kept",
};

function collection(name: string): HTMLElement {
  const heading = screen.getByRole("heading", { level: 2, name: new RegExp(name) });
  return heading.closest("details")!;
}

describe("AgentReportView", () => {
  it("offers the unmodified JSON download and the way back to the human report", () => {
    render(<AgentReportView runId="run_abc" report={report} pages={{}} />);
    const download = screen.getByRole("link", { name: "Download JSON" });
    expect(download).toHaveAttribute("href", "/api/runs/run_abc/report.json");
    expect(screen.getByRole("link", { name: "Human report" })).toHaveAttribute(
      "href",
      "/runs/run_abc/report",
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "why do these measurements disagree" }),
    ).toBeInTheDocument();
  });

  it("summarises the manifest as tiles and omits a cost nobody reported", () => {
    render(<AgentReportView runId="run_abc" report={report} pages={{}} />);
    expect(screen.getByRole("region", { name: "Run" })).toHaveTextContent("statecompleted");
    expect(screen.getByRole("region", { name: "Counts" })).toHaveTextContent("items7");
    const usage = screen.getByRole("region", { name: "Usage" });
    expect(usage).toHaveTextContent("tokens16,361");
    expect(usage).not.toHaveTextContent("cost_usd");
    expect(screen.getByRole("region", { name: "Versions" })).toHaveTextContent(
      "format_version1schema_version1uruk_version0.1.0",
    );
    // What is not a tile is still listed, including why cost is unknown.
    const manifest = collection("Manifest");
    expect(manifest).toHaveTextContent("usage.cost_notecost unknown");
    expect(manifest).toHaveTextContent("meta.deliverable");
  });

  it("shows a collection ten records at a time, closed until asked for", () => {
    render(<AgentReportView runId="run_abc" report={report} pages={{}} />);
    const research = collection("Research records");
    expect(research).not.toHaveAttribute("open");
    expect(research.querySelector("summary")).toHaveTextContent("23");
    expect(research.querySelectorAll(".rpt-records > li")).toHaveLength(10);
    expect(research).toHaveTextContent("1 to 10 of 23");
    expect(within(research).getByRole("button", { name: "Previous", hidden: true })).toBeDisabled();
    expect(within(research).getByRole("link", { name: "Next", hidden: true })).toHaveAttribute(
      "href",
      "/runs/run_abc/report/agent?research_records=2#research_records",
    );
    // A collection that fits on one page has no pager.
    expect(collection("Sources").querySelector("nav")).toBeNull();
    expect(collection("Works")).toHaveTextContent("This export has no entries here.");
  });

  it("opens the requested page, clamps past the end, and keeps other pages in its links", () => {
    render(
      <AgentReportView
        runId="run_abc"
        report={report}
        pages={{ research_records: 99, sources: 1 }}
      />,
    );
    const research = collection("Research records");
    expect(research).toHaveAttribute("open");
    expect(research).toHaveTextContent("21 to 23 of 23");
    expect(research.querySelectorAll(".rpt-records > li")).toHaveLength(3);
    expect(within(research).getByRole("button", { name: "Next" })).toBeDisabled();
    expect(within(research).getByRole("link", { name: "Previous" })).toHaveAttribute(
      "href",
      "/runs/run_abc/report/agent?research_records=2&sources=1#research_records",
    );
  });

  it("renders scalar fields as rows and folds nested values as JSON", () => {
    render(<AgentReportView runId="run_abc" report={report} pages={{ research_records: 1 }} />);
    const first = collection("Research records").querySelector(".rpt-records > li")!;
    expect(first).toHaveTextContent("rating1200");
    expect(first).toHaveTextContent("derivationnull");
    expect(first).toHaveTextContent("parent_ids[]");
    const nested = first.querySelector("details")!;
    expect(nested).not.toHaveAttribute("open");
    expect(nested.querySelector("summary")).toHaveTextContent("hypothesis2 fields");
    expect(nested.querySelector("pre")!.textContent).toBe(
      JSON.stringify({ claim: "claim 1", predictions: [] }, null, 2),
    );
  });

  it("lists top-level keys it does not know so nothing is hidden", () => {
    render(<AgentReportView runId="run_abc" report={report} pages={{}} />);
    expect(collection("future_collection").querySelector("summary")).toHaveTextContent("1");
    const other = collection("Other fields");
    expect(other).toHaveTextContent("future_notekept");
    expect(other).toHaveTextContent("human_report_markdown");
    expect(collection("Top findings")).toHaveTextContent("item_2");
  });

  it("says so when the export is not an object, keeping the download", () => {
    render(<AgentReportView runId="run_abc" report={"oops"} pages={{}} />);
    expect(screen.getByRole("alert")).toHaveTextContent("This export cannot be shown");
    expect(screen.getByRole("link", { name: "Download JSON" })).toBeInTheDocument();
  });
});
