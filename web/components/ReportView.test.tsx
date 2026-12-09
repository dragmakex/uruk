import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { REPORT_FIXTURE } from "@/lib/report-structure.test";
import { ReportView } from "./ReportView";

function renderReport(markdown = REPORT_FIXTURE, manifest: Record<string, unknown> | null = null) {
  return render(<ReportView runId="run_abc" markdown={markdown} manifest={manifest} />);
}

describe("ReportView", () => {
  it("titles the page with the question and one line of recorded facts", () => {
    renderReport(REPORT_FIXTURE, {
      state: "budget-exhausted",
      counts: { items: 7, sources: 1 },
      usage: { model_calls: 19, tokens: 16361, cost_usd: null },
    });
    expect(
      screen.getByRole("heading", { level: 1, name: "why do these measurements disagree" }),
    ).toBeInTheDocument();
    const facts = within(screen.getByRole("list", { name: "Run facts" }))
      .getAllByRole("listitem")
      .map((item) => item.textContent);
    // Cost is unknown for this run, so it is not shown at all.
    expect(facts).toEqual(["Budget exhausted", "7 ideas", "1 source", "19 model calls"]);
  });

  it("shows cost once the provider reported one", () => {
    renderReport(REPORT_FIXTURE, { usage: { model_calls: 2, cost_usd: 0.0312 } });
    expect(screen.getByRole("list", { name: "Run facts" })).toHaveTextContent("$0.0312");
  });

  it("links the unmodified downloads and the other views, without a link to itself", () => {
    renderReport();
    const hrefs = Object.fromEntries(
      ["Download PDF", "Markdown", "Citations", "Agent report", "Back to run"].map((name) => [
        name,
        screen.getByRole("link", { name }).getAttribute("href"),
      ]),
    );
    expect(hrefs).toEqual({
      "Download PDF": "/api/runs/run_abc/report.pdf",
      Markdown: "/api/runs/run_abc/report.md",
      Citations: "/runs/run_abc/citations",
      "Agent report": "/runs/run_abc/report/agent",
      "Back to run": "/runs/run_abc",
    });
    expect(screen.queryByRole("link", { name: "Human report" })).toBeNull();
  });

  it("lists each idea as a card whose summary shows while its detail is folded", () => {
    renderReport();
    const cards = screen.getAllByRole("article");
    expect(cards).toHaveLength(2);
    expect(within(cards[0]!).getByRole("heading", { level: 3 })).toHaveTextContent(
      "Idea 1: Thermal drift",
    );
    expect(cards[0]).toHaveTextContent("Elo 1216");
    expect(cards[1]).toHaveTextContent("Not rated");

    const [first, second] = cards.map((card) => card.querySelector("details")!);
    expect(first).toHaveAttribute("open");
    expect(second).not.toHaveAttribute("open");
    // The one-paragraph summary sits outside the fold.
    expect(first).not.toHaveTextContent("instrument drift explains the disagreement");
    expect(cards[0]).toHaveTextContent("instrument drift explains the disagreement");
    // The rest of a longer summary is not dropped.
    expect(second).toHaveTextContent("A second paragraph of the claim.");
  });

  it("orders an idea's detail as mechanism, recipe, reading, then open questions", () => {
    renderReport();
    const first = screen.getAllByRole("article")[0]!;
    expect(
      within(first)
        .getAllByRole("heading", { level: 4 })
        .map((heading) => heading.textContent),
    ).toEqual(["How it works", "How to try it", "Read next", "Known and still open"]);

    const recipe = within(first).getByRole("heading", { name: "How to try it" }).parentElement!;
    expect(recipe).toHaveTextContent("replicate across three independent sites");
    expect(recipe).toHaveTextContent("Thermal drift predicts a measurable shift");

    const reading = within(first).getByRole("heading", { name: "Read next" }).parentElement!;
    const entries = reading.querySelectorAll(".rpt-prose > ol > li");
    expect(entries).toHaveLength(2);
    expect(entries[0]).toHaveTextContent("Start here: study-a");
    const paper = within(reading).getAllByRole("link", { name: "Read the paper" })[0];
    expect(paper).toHaveAttribute("href", "https://example.org/study-a");
    expect(paper).toHaveAttribute("target", "_blank");
    expect(paper).toHaveAttribute("rel", "noreferrer noopener");
    const internal = within(reading).getByRole("link", { name: "View this source in Urukai" });
    expect(internal).toHaveAttribute("href", "/runs/run_1/sources/src_1");
    expect(internal).not.toHaveAttribute("target");
  });

  it("puts reproduction first and open, and folds the other sections", () => {
    const { container } = renderReport();
    const sections = Array.from(container.querySelectorAll(".rpt-sections > details")).map(
      (details) => [details.querySelector("h2")!.textContent, details.hasAttribute("open")],
    );
    expect(sections).toEqual([
      ["Reproduction and next steps", true],
      ["Evidence and further reading", false],
      ["Question, scope, and work performed", false],
      ["Methods, uncertainty, and limitations", false],
    ]);
    const nav = screen.getByRole("navigation", { name: "Report sections" });
    const targets = within(nav)
      .getAllByRole("link")
      .map((link) => [link.textContent, link.getAttribute("href")]);
    expect(targets).toEqual([
      ["Ideas", "#ideas"],
      ["Reproduction", "#reproduction"],
      ["Evidence", "#evidence"],
      ["Scope", "#scope"],
      ["Methods", "#methods"],
    ]);
    for (const [, href] of targets) {
      expect(container.querySelector(href!)).not.toBeNull();
    }
    // Notices, findings-level text and the provenance line all stay on the page.
    expect(container).toHaveTextContent("Partial result.");
    expect(container).toHaveTextContent("Study A reports an increase");
    expect(container).toHaveTextContent("Generated by Urukai 0.1.0");
  });

  it("renders a document that does not follow the template in full", () => {
    const { container } = renderReport(
      "# Old export\n\n## Summary\n\nFree-form findings.\n\n## Notes\n\n- one\n- two\n",
    );
    expect(screen.getByRole("heading", { level: 1, name: "Old export" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Summary" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Notes" })).toBeInTheDocument();
    expect(container).toHaveTextContent("Free-form findings.");
    expect(container.querySelectorAll("li li, article li")).toHaveLength(2);
    expect(container.querySelector("details")).toBeNull();
    expect(screen.getByRole("link", { name: "Markdown" })).toHaveAttribute(
      "href",
      "/api/runs/run_abc/report.md",
    );
  });

  it("never turns raw HTML in a report slice into markup", () => {
    const { container } = renderReport(
      REPORT_FIXTURE.replace(
        "instrument drift explains the disagreement",
        'drift <script>window.pwned = true</script> <img src="x" onerror="x"> explains',
      ),
    );
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getAllByRole("article")[0]).toHaveTextContent("explains");
  });
});
