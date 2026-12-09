"use client";

import Image from "next/image";
import { Fragment, memo, useId, useMemo, useState, type ReactNode } from "react";
import { formatModelIdentity } from "@/lib/format";
import { roleLabel } from "@/lib/roles";
import type { ReasoningTrace } from "@/lib/types";
import { Button } from "./Button";
import { MiniAgentAvatar, SATELLITE_CODE } from "./MiniAgentAvatar";
import "./thinking-bubbles.css";

const ROLE_ACCENTS: Record<string, string> = {
  supervisor: "#5b72b0",
  generation: "#6782c9",
  reflection: "#947cc9",
  ranking: "#d4976c",
  proximity: "#6a9bc4",
  evolution: "#c77c96",
  meta_review: "#8278b8",
  search: "#7693bd",
  tool: "#8a8ea8",
};

interface Block {
  kind: "heading" | "paragraph" | "list";
  text?: string;
  items?: string[];
}

/** Formats inline **bold** and `code` cleanly without unsafe HTML. */
function formatInline(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code key={idx} className="bubble-code">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

/**
 * Splits raw model reasoning into structured readable blocks (headings,
 * paragraphs, and bullet/numbered lists) so it reads like crisp Apple Messages
 * bubbles instead of a raw `<pre>` wall.
 */
function parseReasoningBlocks(raw: string): Block[] {
  const normalized = raw.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  const chunks = normalized.split(/\n{2,}/);
  const blocks: Block[] = [];

  for (const chunk of chunks) {
    const lines = chunk
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    // Heading-only block (e.g. "### Step 1" or "**Analysis:**")
    if (lines.length === 1 && /^#{1,4}\s+/.test(lines[0]!)) {
      blocks.push({
        kind: "heading",
        text: lines[0]!.replace(/^#{1,4}\s+/, ""),
      });
      continue;
    }

    // Bullet or numbered list block
    const isList =
      lines.length >= 2 &&
      lines.every((l) => /^([-*•]|\d+[.)])\s+/.test(l));
    if (isList) {
      blocks.push({
        kind: "list",
        items: lines.map((l) => l.replace(/^([-*•]|\d+[.)])\s+/, "")),
      });
      continue;
    }

    // Clean prose paragraph (preserving single-newline flow nicely)
    blocks.push({
      kind: "paragraph",
      text: lines.join(" "),
    });
  }

  return blocks;
}

function BubbleAvatar({ role }: { role: string }) {
  const accent = ROLE_ACCENTS[role] ?? "#3357b3";
  if (role === "supervisor") {
    return (
      <span className="thought-avatar thought-avatar--lead" aria-hidden="true">
        <Image
          src="/images/supervisor-00-96.webp"
          alt=""
          width={40}
          height={40}
          unoptimized
          className="thought-avatar-img"
        />
      </span>
    );
  }
  return (
    <span
      className="thought-avatar"
      style={{ "--thought-accent": accent } as React.CSSProperties}
      aria-hidden="true"
    >
      <MiniAgentAvatar role={role} accentHex={accent} thinking={false} />
    </span>
  );
}

/** A trace longer than this is clipped until the reader asks for all of it. */
const CLIP_AFTER = 1200;
/** Never hide just a few more words behind a toggle. */
const CLIP_SLACK = 240;

/**
 * The opening of a long trace, cut at a paragraph or word boundary, or null
 * when the trace is short enough to show whole.
 */
function clipReasoning(content: string): string | null {
  if (content.length <= CLIP_AFTER + CLIP_SLACK) return null;
  const head = content.slice(0, CLIP_AFTER);
  const paragraph = head.lastIndexOf("\n\n");
  if (paragraph >= CLIP_AFTER / 2) return head.slice(0, paragraph);
  const word = head.search(/\s\S*$/);
  return `${(word >= CLIP_AFTER / 2 ? head.slice(0, word) : head).trimEnd()}…`;
}

const ThoughtRow = memo(function ThoughtRow({
  role,
  code,
  label,
  step,
  trace,
}: {
  role: string;
  code: string;
  label: string;
  step: number;
  trace: ReasoningTrace;
}) {
  const [expanded, setExpanded] = useState(false);
  const bodyId = useId();
  const clipped = useMemo(() => clipReasoning(trace.content), [trace.content]);
  const shown = clipped !== null && !expanded ? clipped : trace.content;
  const blocks = useMemo(() => parseReasoningBlocks(shown), [shown]);

  return (
    <li className="thought-row">
      <BubbleAvatar role={role} />
      <div className="thought-stack">
        <div className="thought-sender">
          {code && <span className="thought-code">{code}</span>}
          <span className="thought-role">{label}</span>
          <span className="thought-step">Thinking {step}</span>
          <span className="thought-model">
            {trace.model === null
              ? "model not reported"
              : formatModelIdentity(trace.model)}
          </span>
        </div>

        <article className="thought-bubble">
          <div className="thought-body" id={bodyId}>
            {blocks.length === 0 ? (
              <p className="thought-p thought-muted">
                Waiting for reasoning output…
              </p>
            ) : (
              blocks.map((block, bIdx) => {
                if (block.kind === "heading") {
                  return (
                    <h4 key={bIdx} className="thought-h">
                      {formatInline(block.text ?? "")}
                    </h4>
                  );
                }
                if (block.kind === "list") {
                  return (
                    <ul key={bIdx} className="thought-list">
                      {(block.items ?? []).map((item, iIdx) => (
                        <li key={iIdx}>{formatInline(item)}</li>
                      ))}
                    </ul>
                  );
                }
                return (
                  <p key={bIdx} className="thought-p">
                    {formatInline(block.text ?? "")}
                  </p>
                );
              })
            )}
          </div>

          {clipped !== null && (
            <div className="thought-more">
              <Button
                size="xs"
                variant="outline"
                aria-expanded={expanded}
                aria-controls={bodyId}
                onClick={() => setExpanded((open) => !open)}
              >
                {expanded ? "Show less" : "Show full reasoning"}
              </Button>
              {!expanded && (
                <span className="micro">
                  {clipped.length.toLocaleString("en-US")} of{" "}
                  {trace.content.length.toLocaleString("en-US")} characters
                </span>
              )}
            </div>
          )}

          <footer className="thought-foot">
            <time dateTime={trace.started_at}>{trace.started_at}</time>
            {trace.streaming ? (
              <span
                className="thinking-dots"
                aria-label="Receiving more thinking"
              >
                <i />
                <i />
                <i />
              </span>
            ) : null}
          </footer>
        </article>
      </div>
    </li>
  );
});

/**
 * Formats an agent's reasoning traces as clean Apple Messages-style bubbles
 * with the character's editorial avatar, structured headings/lists/prose, and
 * live typing dots while streaming. A long trace opens clipped, so a 20 KB
 * reply is only laid out when the reader asks for it. `firstStep` numbers
 * the first trace given, for a thread that shows only its newest part.
 */
export function ThinkingBubbles({
  role,
  traces,
  compact = false,
  firstStep = 1,
}: {
  role: string;
  traces: readonly ReasoningTrace[];
  compact?: boolean;
  firstStep?: number;
}) {
  const accent = ROLE_ACCENTS[role] ?? "#3357b3";
  const code = role === "supervisor" ? "00" : SATELLITE_CODE[role] ?? "";
  const label = roleLabel(role);

  return (
    <ol
      className={`thought-feed${compact ? " thought-feed--compact" : ""}`}
      aria-label="Agent thinking messages"
      style={{ "--thought-accent": accent } as React.CSSProperties}
    >
      {traces.map((trace, index) => (
        // Keyed by position in the task's whole history, so loading earlier
        // traces above never remounts the ones already on screen.
        <ThoughtRow
          key={firstStep + index}
          role={role}
          code={code}
          label={label}
          step={firstStep + index}
          trace={trace}
        />
      ))}
    </ol>
  );
}
