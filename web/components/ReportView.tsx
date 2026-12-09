import type { ReactNode } from "react";
import { Button, ButtonGroup } from "@/components/Button";
import { ReportMarkdown } from "@/components/ReportMarkdown";
import { shortRunId, stateLabel } from "@/lib/format";
import {
  SUMMARY_LABEL,
  parseReportStructure,
  partOf,
  type ReportIdea,
  type ReportSection,
} from "@/lib/report-structure";
import "./report.css";

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function plural(count: number, one: string, many: string): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
}

/** The quiet facts under the title; a fact is shown only when recorded. */
export function manifestFacts(manifest: Record<string, unknown> | null): string[] {
  if (!manifest) return [];
  const facts: string[] = [];
  if (typeof manifest.state === "string") {
    const state =
      manifest.state === "budget-exhausted" ? stateLabel("budget-exhausted") : manifest.state;
    facts.push(state.replace(/^./, (letter) => letter.toUpperCase()));
  }
  if (manifest.partial === true) facts.push("Partial result");
  const counts = asRecord(manifest.counts);
  if (typeof counts?.items === "number") facts.push(plural(counts.items, "idea", "ideas"));
  if (typeof counts?.sources === "number") {
    facts.push(plural(counts.sources, "source", "sources"));
  }
  const usage = asRecord(manifest.usage);
  if (typeof usage?.model_calls === "number") {
    facts.push(plural(usage.model_calls, "model call", "model calls"));
  }
  if (typeof usage?.cost_usd === "number") facts.push(`$${usage.cost_usd.toFixed(4)}`);
  return facts;
}

/**
 * The action group both report pages share. The page being viewed offers
 * its own canonical download as the primary action and links to the other
 * report; the downloads are the engine's unmodified files.
 */
export function ReportActions({ runId, current }: { runId: string; current: "human" | "agent" }) {
  const run = `/runs/${encodeURIComponent(runId)}`;
  const api = `/api/runs/${encodeURIComponent(runId)}`;
  return (
    <ButtonGroup className="rpt-actions">
      {current === "human" ? (
        <>
          <Button href={`${api}/report.pdf`} variant="primary" size="sm">
            Download PDF
          </Button>
          <Button href={`${api}/report.md`} variant="outline" size="sm">
            Markdown
          </Button>
        </>
      ) : (
        <>
          <Button href={`${api}/report.json`} variant="primary" size="sm" download>
            Download JSON
          </Button>
          <Button href={`${run}/report`} variant="outline" size="sm">
            Human report
          </Button>
        </>
      )}
      <Button href={`${run}/citations`} variant="outline" size="sm">
        Citations
      </Button>
      {current === "human" && (
        <Button href={`${run}/report/agent`} variant="outline" size="sm">
          Agent report
        </Button>
      )}
      <Button href={run} variant="outline" size="sm">
        Back to run
      </Button>
    </ButtonGroup>
  );
}

/** Page header shared by both report pages. */
export function ReportHeader({
  kind,
  runId,
  title,
  facts,
}: {
  kind: "human" | "agent";
  runId: string;
  title: string;
  facts: string[];
}) {
  return (
    <header className="rpt-head">
      <p className="micro rpt-eyebrow">
        {kind === "human" ? "Human report" : "Agent report"}, run {shortRunId(runId)}
      </p>
      <h1 className="rpt-title">{title}</h1>
      {facts.length > 0 && (
        <ul className="rpt-facts" aria-label="Run facts">
          {facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
      )}
      <ReportActions runId={runId} current={kind} />
    </header>
  );
}

/**
 * A disclosure built on native `<details>`, so it opens without script.
 * The anchor sits inside the content: following an in-page link to it
 * makes the browser reveal the disclosure before scrolling.
 */
export function Disclosure({
  id,
  open,
  heading,
  meta,
  children,
}: {
  id?: string;
  open?: boolean;
  heading: ReactNode;
  meta?: ReactNode;
  children: ReactNode;
}) {
  return (
    <details className="rpt-disclosure" open={open}>
      <summary className="rpt-disclosure-summary">
        <span className="rpt-disclosure-heading">{heading}</span>
        {meta !== undefined && <span className="micro rpt-disclosure-meta">{meta}</span>}
        <span className="rpt-chevron" aria-hidden="true" />
      </summary>
      <div className="rpt-disclosure-body">
        {id !== undefined && <span id={id} className="rpt-anchor" />}
        {children}
      </div>
    </details>
  );
}

function Group({
  title,
  note,
  className,
  children,
}: {
  title: string;
  note?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={className ? `rpt-group ${className}` : "rpt-group"}>
      <h4 className="rpt-group-title">{title}</h4>
      {note !== undefined && <p className="rpt-group-note">{note}</p>}
      {children}
    </section>
  );
}

function Labelled({ label, markdown }: { label: string; markdown: string | null }) {
  if (markdown === null) return null;
  return (
    <div className="rpt-labelled">
      <h5 className="rpt-label">{label}</h5>
      <ReportMarkdown markdown={markdown} />
    </div>
  );
}

function IdeaCard({ idea, open }: { idea: ReportIdea; open: boolean }) {
  const whole = partOf(idea, SUMMARY_LABEL) ?? idea.summary;
  const restOfSummary = whole.slice(idea.summary.length).trim();
  const works = partOf(idea, "How it works");
  const applies = partOf(idea, "Where it would apply");
  const more = partOf(idea, "More about the idea");
  const trying = partOf(idea, "What trying it would involve");
  const expect = partOf(idea, "What you would expect to see");
  const reading = partOf(idea, "What to read");
  const known = partOf(idea, "What we know so far");
  const unknown = partOf(idea, "What still needs to be understood");
  const headingId = `idea-${idea.rank}`;

  return (
    <li className="rpt-idea">
      <article aria-labelledby={headingId}>
        <div className="rpt-idea-head">
          <span className="rpt-rank" aria-hidden="true">
            {idea.rank}
          </span>
          <h3 className="rpt-idea-title" id={headingId}>
            <span className="visually-hidden">Idea {idea.rank}: </span>
            {idea.title}
          </h3>
          <span className="micro-ink rpt-elo">
            {idea.elo !== null ? `Elo ${idea.elo}` : "Not rated"}
          </span>
          <ReportMarkdown markdown={idea.summary} className="rpt-idea-summary" />
        </div>
        <details className="rpt-disclosure rpt-idea-more" open={open}>
          <summary className="rpt-disclosure-summary">
            <span className="rpt-disclosure-heading">
              How it works, how to try it, what to read
            </span>
            <span className="rpt-chevron" aria-hidden="true" />
          </summary>
          <div className="rpt-disclosure-body rpt-idea-body">
            {restOfSummary !== "" && (
              <ReportMarkdown markdown={restOfSummary} className="rpt-idea-rest" />
            )}
            {(works !== null || applies !== null || more !== null) && (
              <Group title="How it works">
                {works !== null && <ReportMarkdown markdown={works} />}
                <Labelled label="Where it applies" markdown={applies} />
                <Labelled label="More about the idea" markdown={more} />
              </Group>
            )}
            {(trying !== null || expect !== null) && (
              <Group
                title="How to try it"
                note="The reproduction recipe: what to do, then what you should see."
                className="rpt-recipe"
              >
                <Labelled label="What trying it involves" markdown={trying} />
                <Labelled label="What you would expect to see" markdown={expect} />
              </Group>
            )}
            {reading !== null && (
              <Group
                title="Read next"
                note="In reading order; begin with the first entry."
                className="rpt-reading"
              >
                <ReportMarkdown markdown={reading} />
              </Group>
            )}
            {(known !== null || unknown !== null) && (
              <Group title="Known and still open">
                <Labelled label="What we know so far" markdown={known} />
                <Labelled label="What still needs to be understood" markdown={unknown} />
              </Group>
            )}
            {idea.rating !== "" && (
              <ReportMarkdown markdown={idea.rating} className="rpt-idea-rating" />
            )}
          </div>
        </details>
      </article>
    </li>
  );
}

/** In-page names for the template's numbered sections. */
const SECTION_NAV: Record<number, { id: string; label: string }> = {
  2: { id: "evidence", label: "Evidence" },
  3: { id: "scope", label: "Scope" },
  4: { id: "methods", label: "Methods" },
  5: { id: "reproduction", label: "Reproduction" },
};

function navOf(section: ReportSection): { id: string; label: string } {
  return SECTION_NAV[section.number] ?? { id: `section-${section.number}`, label: section.title };
}

/**
 * The human report, laid out for reading: the question, the ranked ideas
 * as cards that open into a reproduction recipe and a reading list, then
 * the remaining sections as disclosures with reproduction first. Every
 * piece of text is a slice of the canonical markdown rendered through
 * `ReportMarkdown`; a document that does not follow the template is
 * rendered whole instead.
 */
export function ReportView({
  runId,
  markdown,
  manifest,
}: {
  runId: string;
  markdown: string;
  manifest: Record<string, unknown> | null;
}) {
  const structure = parseReportStructure(markdown);
  const facts = manifestFacts(manifest);

  if (!structure) {
    return (
      <div className="canvas">
        <ReportHeader
          kind="human"
          runId={runId}
          title={`Human report, run ${shortRunId(runId)}`}
          facts={facts}
        />
        <article className="rpt-surface rpt-whole">
          <ReportMarkdown markdown={markdown} />
        </article>
      </div>
    );
  }

  // Reproduction leads the sections so it sits directly under the ideas.
  const sections = [
    ...structure.sections.filter((section) => section.number === 5),
    ...structure.sections.filter((section) => section.number !== 5),
  ];

  return (
    <div className="canvas">
      <ReportHeader kind="human" runId={runId} title={structure.title} facts={facts} />
      {structure.preamble !== "" && (
        <ReportMarkdown markdown={structure.preamble} className="rpt-preamble" />
      )}
      <div className="rpt-layout">
        <nav className="rpt-nav" aria-label="Report sections">
          <ul>
            <li>
              <a href="#ideas">Ideas</a>
            </li>
            {sections.map((section) => {
              const nav = navOf(section);
              return (
                <li key={section.number}>
                  <a href={`#${nav.id}`}>{nav.label}</a>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="rpt-main">
          <section aria-labelledby="ideas">
            <h2 className="rpt-section-title" id="ideas">
              {structure.findingsTitle}
            </h2>
            {structure.findingsIntro !== "" && (
              <ReportMarkdown markdown={structure.findingsIntro} className="rpt-intro" />
            )}
            <ol className="rpt-ideas">
              {structure.ideas.map((idea, index) => (
                <IdeaCard key={idea.rank} idea={idea} open={index === 0} />
              ))}
            </ol>
            {structure.findingsTail !== "" && (
              <ReportMarkdown markdown={structure.findingsTail} className="rpt-surface rpt-tail" />
            )}
          </section>
          <div className="rpt-sections">
            {sections.map((section) => (
              <Disclosure
                key={section.number}
                id={navOf(section).id}
                open={section.number === 5}
                heading={<h2 className="rpt-disclosure-title">{section.title}</h2>}
              >
                <ReportMarkdown markdown={section.markdown} />
              </Disclosure>
            ))}
          </div>
          {structure.footer !== "" && (
            <ReportMarkdown markdown={structure.footer} className="rpt-footer" />
          )}
        </div>
      </div>
    </div>
  );
}
