/**
 * Structure of the canonical human report (`REPORT.md`).
 *
 * The engine writes the report from a fixed, versioned template: the
 * question as `# title`, five numbered `## N. …` sections, and inside
 * `## 1. Findings` one `#### N. <title>` block per ranked idea made of
 * bold-labelled parts. This module only finds those boundaries so the page
 * can lay the same text out as cards and disclosures. It never rewrites
 * report text: every chunk is a verbatim slice of the source lines, with
 * only the structural heading/label lines and surrounding blank lines
 * removed. A document that does not follow the template yields `null`, and
 * the page renders it whole.
 */

export interface ReportPart {
  /** The bold label without its markers or trailing colon. */
  label: string;
  markdown: string;
}

export interface ReportIdea {
  rank: number;
  title: string;
  /** The Elo figure as written (e.g. `"1216"`), or null when not rated. */
  elo: string | null;
  /** Everything between the idea heading and its first part (rating lines). */
  rating: string;
  /** First paragraph of `What the idea is`. */
  summary: string;
  parts: ReportPart[];
}

export interface ReportSection {
  number: number;
  title: string;
  markdown: string;
}

export interface ReportStructure {
  title: string;
  /** Notices between the title and the first section. */
  preamble: string;
  /** Title of section 1, as written. */
  findingsTitle: string;
  /** Text in section 1 ahead of the first idea. */
  findingsIntro: string;
  ideas: ReportIdea[];
  /** Text in section 1 after the last idea (e.g. source disagreements). */
  findingsTail: string;
  /** Sections 2 and up, in document order. */
  sections: ReportSection[];
  /** The generator's closing line after the final rule, when present. */
  footer: string;
}

export const SUMMARY_LABEL = "What the idea is";

/** Labels that open a part inside an idea block. */
const PART_LABELS: ReadonlySet<string> = new Set([
  SUMMARY_LABEL,
  "How it works",
  "Where it would apply",
  "What you would expect to see",
  "More about the idea",
  "What trying it would involve",
  "What to read",
  "What we know so far",
  "What still needs to be understood",
]);

const TITLE = /^# (.+)$/;
const SECTION = /^## (\d+)\. (.+)$/;
const IDEA = /^#### (\d+)\. (.+)$/;
const LABEL = /^\*\*([^*]+?):?\*\*(.*)$/;
const ELO = /^\*\*Elo ([^*]+)\*\*/m;

interface Block {
  title: string;
  lines: string[];
}

/** Join lines back into markdown, dropping blank lines at either end. */
function chunk(lines: readonly string[]): string {
  return lines
    .join("\n")
    .replace(/^(?:[ \t]*\n)*/, "")
    .replace(/(?:\n[ \t]*)*$/, "")
    .replace(/^[ \t]+$/, "");
}

function parseIdea(rank: number, block: Block): ReportIdea | null {
  const parts: ReportPart[] = [];
  const head: string[] = [];
  let open: { label: string; lines: string[] } | null = null;
  for (const line of block.lines) {
    const [, label, rest = ""] = LABEL.exec(line) ?? [];
    if (label !== undefined && PART_LABELS.has(label)) {
      if (open) parts.push({ label: open.label, markdown: chunk(open.lines) });
      // Text sharing the label's line ("**Where it would apply:** bench")
      // is the start of that part.
      open = { label, lines: [rest.trim()] };
    } else {
      (open?.lines ?? head).push(line);
    }
  }
  if (open) parts.push({ label: open.label, markdown: chunk(open.lines) });

  const whole = parts.find((part) => part.label === SUMMARY_LABEL);
  if (!whole || whole.markdown === "") return null;
  const rating = chunk(head);
  return {
    rank,
    title: block.title,
    elo: ELO.exec(rating)?.[1] ?? null,
    rating,
    summary: whole.markdown.split(/\n[ \t]*\n/, 1)[0] ?? whole.markdown,
    parts,
  };
}

/** Whether `line` is the next heading of a 1, 2, 3, … numbered series. */
function nextInSeries(pattern: RegExp, line: string, seen: number): string | null {
  const [, number, title] = pattern.exec(line) ?? [];
  return title !== undefined && Number(number) === seen + 1 ? title : null;
}

/**
 * Split section 1 into intro, idea blocks and tail. The tail is the
 * findings-level text after the last idea: it starts at a `###` heading or
 * at a bold `**Label:**` line of its own that is not an idea part.
 */
function parseFindings(
  lines: readonly string[],
): Pick<ReportStructure, "findingsIntro" | "ideas" | "findingsTail"> | null {
  let total = 0;
  for (const line of lines) {
    if (nextInSeries(IDEA, line, total) !== null) total += 1;
  }
  if (total === 0) return null;

  const intro: string[] = [];
  const blocks: Block[] = [];
  let tail: string[] | null = null;
  let previous = "";
  for (const line of lines) {
    const current = blocks.at(-1);
    const title = nextInSeries(IDEA, line, blocks.length);
    if (tail) {
      tail.push(line);
    } else if (title !== null) {
      blocks.push({ title, lines: [] });
    } else if (!current) {
      intro.push(line);
    } else if (blocks.length === total && startsTail(line, previous)) {
      tail = [line];
    } else {
      current.lines.push(line);
    }
    previous = line;
  }

  const ideas: ReportIdea[] = [];
  for (const block of blocks) {
    const idea = parseIdea(ideas.length + 1, block);
    if (!idea) return null;
    ideas.push(idea);
  }
  return { findingsIntro: chunk(intro), ideas, findingsTail: chunk(tail ?? []) };
}

function startsTail(line: string, previous: string): boolean {
  if (line.startsWith("### ")) return true;
  const label = LABEL.exec(line)?.[1];
  return (
    label !== undefined &&
    !PART_LABELS.has(label) &&
    line.trimEnd().endsWith(":**") &&
    previous.trim() === ""
  );
}

/**
 * Parse the canonical report, or return `null` when the document does not
 * follow the template (older or partial exports, or a run without ranked
 * ideas) so the caller renders the markdown whole.
 */
export function parseReportStructure(markdown: string): ReportStructure | null {
  let title: string | null = null;
  const preamble: string[] = [];
  // Section headings count only in sequence (1, 2, 3, …), so a numbered
  // `##` line inside generated text is left in the section that holds it.
  const blocks: Block[] = [];
  for (const line of markdown.split(/\r?\n/)) {
    if (title === null) {
      if (line.trim() === "") continue;
      title = TITLE.exec(line)?.[1] ?? null;
      if (title === null) return null;
      continue;
    }
    const heading = nextInSeries(SECTION, line, blocks.length);
    if (heading !== null) blocks.push({ title: heading, lines: [] });
    else (blocks.at(-1)?.lines ?? preamble).push(line);
  }
  const [first, ...rest] = blocks;
  const last = rest.at(-1);
  if (title === null || !first || !last) return null;

  const findings = parseFindings(first.lines);
  if (!findings) return null;

  // The generator closes the document with a rule and a provenance line.
  let footer = "";
  const rule = last.lines.lastIndexOf("---");
  if (rule !== -1) {
    footer = chunk(last.lines.slice(rule + 1));
    last.lines.length = rule;
  }

  return {
    title,
    preamble: chunk(preamble),
    findingsTitle: first.title,
    ...findings,
    sections: rest.map((block, index) => ({
      number: index + 2,
      title: block.title,
      markdown: chunk(block.lines),
    })),
    footer,
  };
}

/** The markdown of the part with this label, or null when the idea lacks it. */
export function partOf(idea: ReportIdea, label: string): string | null {
  const part = idea.parts.find((candidate) => candidate.label === label);
  return part && part.markdown !== "" ? part.markdown : null;
}
