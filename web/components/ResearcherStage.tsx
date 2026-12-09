"use client";

import Image from "next/image";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  LazyMotion,
  MotionConfig,
  domAnimation,
  m,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  type MotionValue,
} from "framer-motion";
import { fetchTaskReasoning } from "@/lib/api";
import {
  detectStageEvents,
  detectWorkMoves,
  type WorkMove,
} from "@/lib/handoff";
import { ROLES, ROLE_ORDER, roleLabel } from "@/lib/roles";
import type { AgentPanel, ReasoningTrace, RunSnapshot } from "@/lib/types";
import { activityText, footerStat } from "./AgentCard";
import { Button } from "./Button";
import {
  MiniAgentAvatar,
  SATELLITE_CODE,
  type MiniMood,
} from "./MiniAgentAvatar";
import { ThinkingBubbles } from "./ThinkingBubbles";
import "./researcher-stage.css";

interface StageMember {
  role: string;
  label: string;
  code: string;
  description: string;
  state: "thinking" | "waiting" | "idle" | null;
  activity: string;
  stat: string | null;
  reasoningPreview: string | null;
  linkedTaskId: string | null;
  linkedStrategy: string | null;
  detailHref: string | null;
  accentHex: string;
}

export interface AgentExchange {
  id: string;
  fromRole: string;
  toRole: string;
  text: string;
  live: boolean;
}

type LeadGestureKind = "cheer" | "eureka" | "nod" | "curious";
type MiniGestureKind = "hop" | "wave" | "nod";

interface LeadGestureState {
  kind: LeadGestureKind;
  seq: number;
}

interface MiniGestureState {
  kind: MiniGestureKind;
  seq: number;
}

/** One observed run event an agent is acting out; `seq` keys its animation. */
interface ActionPulse {
  seq: number;
  count: number;
}

/** A hand-off travelling the supervisor's tether toward `role`. */
interface TetherSignal {
  seq: number;
  role: string;
}

/** Harmonious non-green pastel role accents. */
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

function accentFor(role: string): string {
  return ROLE_ACCENTS[role] ?? "#3357b3";
}

function codeFor(role: string): string {
  if (role === "supervisor") return "00";
  return SATELLITE_CODE[role] ?? "";
}

function randomBetween(minMs: number, maxMs: number): number {
  return Math.round(minMs + Math.random() * (maxMs - minMs));
}

function pickRandom<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)]!;
}

function shortSpeech(text: string, max = 38): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1)}…`;
}

/** Homepage overview: Supervisor (00) + 6 satellites (01–06), showing strictly what each does. */
function buildShowcaseMembers(): StageMember[] {
  return ROLE_ORDER.map((role) => {
    const meta = ROLES[role];
    return {
      role,
      label: meta?.label ?? role,
      code: codeFor(role),
      description: meta?.description ?? "Research specialist",
      state: null,
      activity: meta?.description ?? "Research specialist",
      stat: null,
      reasoningPreview: null,
      linkedTaskId: null,
      linkedStrategy: null,
      detailHref: null,
      accentHex: accentFor(role),
    };
  });
}

function buildSnapshotMembers(snapshot: RunSnapshot): StageMember[] {
  const byRole = new Map<string, AgentPanel>();
  for (const panel of snapshot.agents) {
    byRole.set(panel.role, panel);
  }
  const ordered: AgentPanel[] = [];
  for (const role of ROLE_ORDER) {
    const found = byRole.get(role);
    if (found) ordered.push(found);
  }
  for (const panel of snapshot.agents) {
    if (!ordered.includes(panel)) ordered.push(panel);
  }

  return ordered.map((panel) => {
    const meta = ROLES[panel.role];
    const linkedTask = panel.current ?? panel.last_finished;
    const previewTask = panel.current?.reasoning_preview
      ? panel.current
      : panel.last_finished?.reasoning_preview
        ? panel.last_finished
        : null;
    return {
      role: panel.role,
      label: roleLabel(panel.role),
      code: codeFor(panel.role),
      description: meta?.description ?? "",
      state: panel.state,
      activity: activityText(panel),
      stat: footerStat(panel, snapshot.stats),
      reasoningPreview: previewTask?.reasoning_preview ?? null,
      linkedTaskId: linkedTask?.id ?? null,
      linkedStrategy: linkedTask?.strategy ?? null,
      detailHref: linkedTask
        ? `/runs/${encodeURIComponent(snapshot.run.id)}/tasks/${encodeURIComponent(linkedTask.id)}/reasoning`
        : null,
      accentHex: accentFor(panel.role),
    };
  });
}

/** Derives real agent-to-agent exchanges directly from observed snapshot activity. */
function deriveSnapshotExchanges(snapshot: RunSnapshot): AgentExchange[] {
  const exchanges: AgentExchange[] = [];
  for (const panel of snapshot.agents) {
    if (panel.role === "supervisor") continue;
    if (panel.current) {
      exchanges.push({
        id: `cur-${panel.role}-${panel.current.id}`,
        fromRole: "supervisor",
        toRole: panel.role,
        text: panel.current.reasoning_preview
          ? shortSpeech(panel.current.reasoning_preview.split(/\r?\n/, 1)[0] ?? "", 68)
          : `Dispatched ${panel.current.strategy.replaceAll("_", " ")}`,
        live: true,
      });
    } else if (panel.last_finished) {
      exchanges.push({
        id: `fin-${panel.role}-${panel.last_finished.id}`,
        fromRole: panel.role,
        toRole: "supervisor",
        text: `Reported ${panel.last_finished.strategy.replaceAll("_", " ")} (${panel.last_finished.state})`,
        live: false,
      });
    }
  }
  return exchanges.slice(0, 4);
}

/** Symmetrical orbital coordinates (in % of viewport) flanking the central Supervisor. */
function orbitPosition(index: number, total: number): { x: number; y: number } {
  const isLeft = index % 2 === 0;
  const sideIndex = Math.floor(index / 2);
  const sideCount = Math.ceil((isLeft ? total : Math.max(1, total - 1)) / 2);

  if (sideCount <= 1) {
    return { x: isLeft ? 15 : 85, y: 44 };
  }
  if (sideCount === 2) {
    const ys = [29, 57];
    const xs = isLeft ? [15, 13] : [85, 87];
    return { x: xs[sideIndex] ?? 15, y: ys[sideIndex] ?? 44 };
  }
  const t = sideIndex / Math.max(1, sideCount - 1);
  const y = 20 + t * 44;
  const bow = Math.sin(t * Math.PI) * 5.5;
  const x = isLeft ? 16 - bow : 84 + bow;
  return { x, y };
}

const SPRING_BODY = { stiffness: 155, damping: 19, mass: 0.8 };
const SPRING_EYE = { stiffness: 310, damping: 23, mass: 0.48 };
const SPRING_CONTROL = { type: "spring" as const, stiffness: 340, damping: 22 };

/** Travel time of a hand-off along its tether. */
const SIGNAL_TRAVEL_MS = 760;
/** How long an agent acts out one observed event. */
const ACTION_HOLD_MS = 1400;

const LEAD_GESTURES: readonly LeadGestureKind[] = [
  "cheer",
  "eureka",
  "nod",
  "curious",
];
const MINI_GESTURES: readonly MiniGestureKind[] = ["hop", "wave", "nod"];

function leadGestureAnimate(gesture: LeadGestureState | null, hovered: boolean) {
  if (!gesture) {
    return {
      y: hovered ? [0, -10, -5] : [0, -7, 0],
      rotate: hovered ? [0, -1.6, 1.6, 0] : 0,
      scale: hovered ? 1.032 : 1,
    };
  }
  switch (gesture.kind) {
    case "cheer":
      return {
        y: [0, -14, -2, -9, 0],
        rotate: [0, -6.5, 6.5, -3.5, 0],
        scale: [1, 1.055, 0.99, 1.03, 1],
      };
    case "eureka":
      return {
        y: [0, -18, 2, -6, 0],
        rotate: [0, 3.2, -2.4, 0],
        scale: [1, 1.065, 0.985, 1.015, 1],
      };
    case "nod":
      return {
        y: [0, 10, -4, 9, 0],
        rotate: [0, 2.4, -1.2, 2.0, 0],
        scale: [1, 0.985, 1.02, 0.99, 1],
      };
    case "curious":
      return {
        y: [0, -7, -5, 0],
        rotate: [0, -8.5, -7.5, 0],
        scale: [1, 1.025, 1.02, 1],
      };
  }
}

function miniGestureAnimate(
  gesture: MiniGestureState | null,
  isThinking: boolean,
  isSelected: boolean,
  isHovered: boolean,
) {
  const baseScale = isHovered ? 1.15 : isSelected ? 1.09 : 1;
  if (!gesture) {
    return {
      y: isHovered ? -7 : [0, isThinking ? -7 : -4.5, 0],
      rotate: isHovered ? [0, -5, 5, 0] : 0,
      scale: baseScale,
    };
  }
  switch (gesture.kind) {
    case "hop":
      return {
        y: [0, -16, 3, -8, 0],
        rotate: [0, -8, 8, -3, 0],
        scale: [
          baseScale,
          baseScale * 1.14,
          baseScale * 0.94,
          baseScale * 1.05,
          baseScale,
        ],
      };
    case "wave":
      return {
        y: [0, -8, -4, -7, 0],
        rotate: [0, -12, 12, -8, 5, 0],
        scale: [baseScale, baseScale * 1.08, baseScale * 1.04, baseScale],
      };
    case "nod":
      return {
        y: [0, 6, -3, 6, 0],
        rotate: [0, 4, -2, 4, 0],
        scale: [baseScale, baseScale * 1.05, baseScale],
      };
  }
}

function gestureSparkSymbol(kind: MiniGestureKind): string {
  if (kind === "wave") return "♪";
  if (kind === "hop") return "✦";
  return "!";
}

/**
 * Isolated, memoized satellite with its own randomized blink timer. It acts
 * out what the run recorded (`received`, `stored`) and what the visitor does
 * to it (hover, click); on the homepage (`autonomous`) it also gestures now
 * and then, which claims no run activity and sends nothing.
 */
const MiniSatellite = memo(function MiniSatellite({
  worker,
  index,
  pos,
  isSelected,
  isHovered,
  isThinking,
  liveSpeech,
  received,
  stored,
  autonomous,
  miniRotateY,
  miniRotateX,
  miniEyeX,
  miniEyeY,
  onSelect,
  onHover,
  onAutonomousGesture,
}: {
  worker: StageMember;
  index: number;
  pos: { x: number; y: number };
  isSelected: boolean;
  isHovered: boolean;
  isThinking: boolean;
  liveSpeech: string | null;
  /** A hand-off from the supervisor that just landed on this agent. */
  received: ActionPulse | null;
  /** Records this agent just committed to shared memory. */
  stored: ActionPulse | null;
  /** Whether the satellite gestures on its own (homepage only). */
  autonomous: boolean;
  miniRotateY: MotionValue<number>;
  miniRotateX: MotionValue<number>;
  miniEyeX: MotionValue<number>;
  miniEyeY: MotionValue<number>;
  onSelect: (role: string) => void;
  onHover: (role: string | null, pos?: { x: number; y: number }) => void;
  onAutonomousGesture: (role: string) => void;
}) {
  const [blinking, setBlinking] = useState(false);
  const [gesture, setGesture] = useState<MiniGestureState | null>(null);
  const seqRef = useRef(0);

  useEffect(() => {
    const reducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) return;

    let cancelled = false;
    const timers: number[] = [];

    const scheduleBlink = (initialExtra = 0) => {
      const t = window.setTimeout(() => {
        if (cancelled) return;
        if (!document.hidden) {
          setBlinking(true);
          const tOpen = window.setTimeout(() => {
            if (cancelled) return;
            setBlinking(false);
            scheduleBlink();
          }, randomBetween(115, 160));
          timers.push(tOpen);
        } else {
          scheduleBlink();
        }
      }, initialExtra + randomBetween(2000, 5800));
      timers.push(t);
    };

    scheduleBlink(650 + index * 240);

    return () => {
      cancelled = true;
      for (const id of timers) window.clearTimeout(id);
    };
  }, [index]);

  useEffect(() => {
    if (!autonomous) return;
    const reducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) return;

    let cancelled = false;
    const timers: number[] = [];

    const scheduleGesture = (initialExtra = 0) => {
      const t = window.setTimeout(() => {
        if (cancelled) return;
        if (!document.hidden) {
          seqRef.current += 1;
          const seq = seqRef.current;
          setGesture({ kind: pickRandom(MINI_GESTURES), seq });
          onAutonomousGesture(worker.role);
          const tClear = window.setTimeout(() => {
            if (!cancelled) {
              setGesture((cur) => (cur?.seq === seq ? null : cur));
            }
          }, 860);
          timers.push(tClear);
        }
        scheduleGesture();
      }, initialExtra + randomBetween(3200, 7600));
      timers.push(t);
    };

    scheduleGesture(1100 + index * 320);

    return () => {
      cancelled = true;
      for (const id of timers) window.clearTimeout(id);
    };
  }, [autonomous, index, onAutonomousGesture, worker.role]);

  const handleClick = () => {
    seqRef.current += 1;
    const seq = seqRef.current;
    setGesture({ kind: Math.random() < 0.5 ? "hop" : "wave", seq });
    window.setTimeout(() => {
      setGesture((cur) => (cur?.seq === seq ? null : cur));
    }, 860);
    onSelect(worker.role);
  };

  // The visitor's click outranks a run event, which outranks idle bobbing.
  const eventGesture: MiniGestureState | null = received
    ? { kind: "hop", seq: received.seq }
    : stored
      ? { kind: "nod", seq: stored.seq }
      : null;
  const activeGesture = gesture ?? eventGesture;

  const mood: MiniMood =
    activeGesture?.kind === "hop" || isHovered
      ? "happy"
      : activeGesture !== null || isSelected || isThinking
        ? "excited"
        : "idle";
  const isWaving = isHovered || gesture?.kind === "wave";
  const isLeftSide = pos.x < 50;

  return (
    <div
      className={`stage-mini-slot stage-mini-slot--${index}`}
      style={{
        left: `${pos.x}%`,
        top: `${pos.y}%`,
      }}
    >
      <m.button
        type="button"
        className={`stage-mini-agent${isSelected ? " is-selected" : ""}${isThinking ? " is-thinking" : ""}`}
        style={
          {
            "--mini-accent": worker.accentHex,
            rotateY: miniRotateY,
            rotateX: miniRotateX,
            transformPerspective: 650,
          } as React.CSSProperties
        }
        aria-label={`Inspect ${worker.label}`}
        aria-pressed={isSelected}
        onMouseEnter={() => onHover(worker.role, pos)}
        onMouseLeave={() => onHover(null)}
        onClick={handleClick}
        animate={miniGestureAnimate(
          activeGesture,
          isThinking,
          isSelected,
          isHovered,
        )}
        whileTap={{ scale: 0.92 }}
        transition={
          activeGesture
            ? { duration: 0.72, ease: [0.22, 1, 0.36, 1] }
            : isHovered
              ? {
                  rotate: { duration: 0.55, ease: "easeInOut" },
                  scale: SPRING_CONTROL,
                  y: SPRING_CONTROL,
                }
              : {
                  y: {
                    duration: isThinking ? 2.8 : 4.2,
                    repeat: Infinity,
                    ease: "easeInOut",
                    delay: index * 0.38,
                  },
                  scale: SPRING_CONTROL,
                }
        }
      >
        {(gesture || isHovered) && (
          <m.span
            key={gesture?.seq ?? `hover-${worker.role}`}
            className="stage-gesture-spark"
            aria-hidden="true"
            initial={{ opacity: 0, y: 5, scale: 0.5 }}
            animate={{
              opacity: [0, 1, 1, 0],
              y: -12,
              scale: [0.6, 1.2, 1.0, 0.85],
            }}
            transition={{ duration: 0.78, ease: "easeOut" }}
          >
            {gesture ? gestureSparkSymbol(gesture.kind) : "♪"}
          </m.span>
        )}

        {/* Live speech chip while this satellite is actively running work */}
        {liveSpeech && (
          <span
            className={`stage-live-chip ${isLeftSide ? "stage-live-chip--right" : "stage-live-chip--left"}`}
            aria-hidden="true"
          >
            {liveSpeech}
          </span>
        )}

        <span className="stage-mini-core">
          {received && (
            <m.span
              key={`received-${received.seq}`}
              className="stage-mini-ripple"
              aria-hidden="true"
              initial={{ opacity: 0.9, scale: 1 }}
              animate={{ opacity: 0, scale: 1.6 }}
              transition={{ duration: 0.9, ease: "easeOut" }}
            />
          )}
          <span className="stage-mini-medallion">
            <MiniAgentAvatar
              role={worker.role}
              accentHex={worker.accentHex}
              thinking={isThinking}
              blinking={blinking}
              mood={mood}
              waving={isWaving}
              gazeX={miniEyeX}
              gazeY={miniEyeY}
            />
          </span>
          {stored && (
            <m.span
              key={`stored-${stored.seq}`}
              className="stage-mini-stored"
              aria-hidden="true"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: [0, 1, 1, 0], y: -18 }}
              transition={{ duration: ACTION_HOLD_MS / 1000, ease: "easeOut" }}
            >
              <StorageGlyph className="stage-mini-stored-icon" />+
              {stored.count}
            </m.span>
          )}
        </span>
        <span className="stage-mini-label">
          <span
            className="stage-mini-dot"
            style={{ backgroundColor: worker.accentHex }}
            aria-hidden="true"
          />
          {worker.code && (
            <span className="stage-mini-code">{worker.code}</span>
          )}
          <span>{worker.label}</span>
        </span>
      </m.button>
    </div>
  );
});

/** Shared-memory glyph: a small storage cylinder drawn in `currentColor`. */
function StorageGlyph({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <ellipse cx="8" cy="3.8" rx="5.4" ry="2.1" stroke="currentColor" strokeWidth="1.4" />
      <path
        d="M2.6 3.8v8.4c0 1.16 2.42 2.1 5.4 2.1s5.4-.94 5.4-2.1V3.8"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path
        d="M2.6 8c0 1.16 2.42 2.1 5.4 2.1s5.4-.94 5.4-2.1"
        stroke="currentColor"
        strokeWidth="1.4"
      />
    </svg>
  );
}

/** `map` without `role`'s pulse, unless a newer pulse replaced it. */
function dropPulse(
  map: Record<string, ActionPulse>,
  role: string,
  seq: number,
): Record<string, ActionPulse> {
  if (map[role]?.seq !== seq) return map;
  const next = { ...map };
  delete next[role];
  return next;
}

export function ResearcherStage({
  snapshot,
  mode = "live",
  onMove,
}: {
  snapshot?: RunSnapshot | null;
  mode?: "hero" | "live";
  onMove?: (move: WorkMove) => void;
}) {
  const isLive = Boolean(snapshot);
  const members = useMemo(
    () => (snapshot ? buildSnapshotMembers(snapshot) : buildShowcaseMembers()),
    [snapshot],
  );
  const workers = useMemo(
    () => members.filter((m) => m.role !== "supervisor"),
    [members],
  );
  const liveExchanges = useMemo(
    () => (snapshot && mode === "live" ? deriveSnapshotExchanges(snapshot) : []),
    [mode, snapshot],
  );

  const [selectedRole, setSelectedRole] = useState<string>("supervisor");
  const [hoveredRole, setHoveredRole] = useState<string | null>(null);
  const [leadBlinking, setLeadBlinking] = useState(false);
  const [leadGesture, setLeadGesture] = useState<LeadGestureState | null>(null);
  // Observed run events being acted out; each entry lives for one animation.
  const [signals, setSignals] = useState<TetherSignal[]>([]);
  const [receivedByRole, setReceivedByRole] = useState<
    Record<string, ActionPulse>
  >({});
  const [storedByRole, setStoredByRole] = useState<
    Record<string, ActionPulse>
  >({});
  const [memoryPulse, setMemoryPulse] = useState<ActionPulse | null>(null);
  const reduceMotion = useReducedMotion();

  // Inline iMessage-style reasoning drawer state (live mode only)
  const [thinkingOpen, setThinkingOpen] = useState(false);
  const [reasoningState, setReasoningState] = useState<{
    taskId: string | null;
    status: "idle" | "loading" | "ready" | "error";
    traces: ReasoningTrace[];
  }>({ taskId: null, status: "idle", traces: [] });

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const characterFrameRef = useRef<HTMLDivElement | null>(null);
  const prevAgentsRef = useRef<readonly AgentPanel[] | null>(null);
  const cachedRectsRef = useRef<{
    eyeOriginX: number;
    eyeOriginY: number;
    stageCx: number;
    stageCy: number;
    stageHalfW: number;
    stageHalfH: number;
  } | null>(null);
  const gestureSeqRef = useRef(0);
  const leadClickCycleRef = useRef(0);
  const eventTimersRef = useRef(new Set<number>());
  const lastPointerMoveRef = useRef(0);

  const activeMember =
    members.find((m) => m.role === selectedRole) ?? members[0]!;
  const anyThinking = isLive && members.some((m) => m.state === "thinking");

  const positionedWorkers = useMemo(
    () =>
      workers.slice(0, 8).map((worker, index, arr) => ({
        worker,
        index,
        pos: orbitPosition(index, arr.length),
      })),
    [workers],
  );

  const posByRole = useMemo(
    () =>
      new Map(positionedWorkers.map(({ worker, pos }) => [worker.role, pos])),
    [positionedWorkers],
  );
  const posByRoleRef = useRef(posByRole);
  useEffect(() => {
    posByRoleRef.current = posByRole;
  }, [posByRole]);
  const storedRecords = useMemo(
    () => snapshot?.agents.reduce((sum, panel) => sum + panel.records, 0) ?? 0,
    [snapshot],
  );

  // Global cursor gaze & 3D spatial follow motion values
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const gazeNormX = useMotionValue(0);
  const gazeNormY = useMotionValue(0);

  const smoothX = useSpring(pointerX, SPRING_BODY);
  const smoothY = useSpring(pointerY, SPRING_BODY);
  const smoothGazeX = useSpring(gazeNormX, SPRING_EYE);
  const smoothGazeY = useSpring(gazeNormY, SPRING_EYE);

  const characterX = useTransform(smoothX, [-1, 1], [-16, 16]);
  const characterY = useTransform(smoothY, [-1, 1], [-9, 9]);
  const characterRotateY = useTransform(smoothGazeX, [-1, 1], [-13, 13]);
  const characterRotateX = useTransform(smoothGazeY, [-1, 1], [7, -7]);
  const characterRotateZ = useTransform(smoothX, [-1, 1], [-2.5, 2.5]);

  const orbitShiftX = useTransform(smoothX, [-1, 1], [-10, 10]);
  const orbitShiftY = useTransform(smoothY, [-1, 1], [-7, 7]);
  const miniRotateY = useTransform(smoothGazeX, [-1, 1], [-14, 14]);
  const miniRotateX = useTransform(smoothGazeY, [-1, 1], [9, -9]);

  const leadEyeX = useTransform(smoothGazeX, [-1, 1], [-9.2, 9.2]);
  const leadEyeY = useTransform(smoothGazeY, [-1, 1], [-3.4, 4.4]);

  const miniEyeX = useTransform(smoothGazeX, [-1, 1], [-3.1, 3.1]);
  const miniEyeY = useTransform(smoothGazeY, [-1, 1], [-1.7, 2.0]);

  const glanceAtPosition = useCallback(
    (pos: { x: number; y: number }) => {
      const gx = pos.x < 50 ? -0.9 : 0.9;
      const gy = Math.max(-0.65, Math.min(0.75, (pos.y - 34) / 34));
      gazeNormX.set(gx);
      gazeNormY.set(gy);
      pointerX.set(gx * 0.65);
      pointerY.set(gy * 0.55);
    },
    [gazeNormX, gazeNormY, pointerX, pointerY],
  );

  /** Runs `task` after `ms`, cancelled if the stage unmounts first. */
  const later = useCallback((ms: number, task: () => void) => {
    const timers = eventTimersRef.current;
    const id = window.setTimeout(() => {
      timers.delete(id);
      task();
    }, ms);
    timers.add(id);
  }, []);

  useEffect(() => {
    const timers = eventTimersRef.current;
    return () => {
      for (const id of timers) window.clearTimeout(id);
      timers.clear();
    };
  }, []);

  // Act out only what the run recorded between two snapshots: a hand-off
  // travels the supervisor's tether and lands on the worker, a commit rises
  // from its agent into shared memory. The first snapshot animates nothing.
  useEffect(() => {
    if (!snapshot) return;
    const prev = prevAgentsRef.current;
    prevAgentsRef.current = snapshot.agents;
    if (!prev) return;

    const moves = detectWorkMoves(prev, snapshot.agents);
    if (moves.length > 0) onMove?.(moves[0]!);

    const events = detectStageEvents(prev, snapshot.agents);
    if (events.length === 0) return;

    let storedTotal = 0;
    let supervisorActed = false;
    for (const event of events) {
      gestureSeqRef.current += 1;
      const pulse: ActionPulse = {
        seq: gestureSeqRef.current,
        count: event.count,
      };
      const role = event.role;
      if (event.kind === "dispatch") {
        supervisorActed = true;
        const land = () => {
          setSignals((cur) => cur.filter((s) => s.seq !== pulse.seq));
          setReceivedByRole((cur) => ({ ...cur, [role]: pulse }));
          later(ACTION_HOLD_MS, () =>
            setReceivedByRole((cur) => dropPulse(cur, role, pulse.seq)),
          );
        };
        if (reduceMotion) {
          land();
        } else {
          setSignals((cur) => [...cur, { seq: pulse.seq, role }]);
          later(SIGNAL_TRAVEL_MS, land);
        }
      } else {
        storedTotal += event.count;
        if (role === "supervisor") {
          supervisorActed = true;
        } else {
          setStoredByRole((cur) => ({ ...cur, [role]: pulse }));
          later(ACTION_HOLD_MS, () =>
            setStoredByRole((cur) => dropPulse(cur, role, pulse.seq)),
          );
        }
      }
    }

    if (storedTotal > 0) {
      gestureSeqRef.current += 1;
      const flash: ActionPulse = {
        seq: gestureSeqRef.current,
        count: storedTotal,
      };
      setMemoryPulse(flash);
      later(ACTION_HOLD_MS, () =>
        setMemoryPulse((cur) => (cur?.seq === flash.seq ? null : cur)),
      );
    }

    if (supervisorActed) {
      gestureSeqRef.current += 1;
      const seq = gestureSeqRef.current;
      setLeadGesture({ kind: "nod", seq });
      later(920, () =>
        setLeadGesture((cur) => (cur?.seq === seq ? null : cur)),
      );
    }
  }, [snapshot, onMove, later, reduceMotion]);

  // Fetch full provider reasoning on demand when the inline thinking drawer is open
  useEffect(() => {
    if (!isLive || !snapshot || !thinkingOpen) return;
    const taskId = activeMember.linkedTaskId;
    if (!taskId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- sync empty task state
      setReasoningState({ taskId: null, status: "ready", traces: [] });
      return;
    }

    let cancelled = false;
    setReasoningState((prev) => ({
      taskId,
      status: prev.taskId === taskId && prev.traces.length > 0 ? "ready" : "loading",
      traces: prev.taskId === taskId ? prev.traces : [],
    }));

    fetchTaskReasoning(snapshot.run.id, taskId)
      .then((detail) => {
        if (cancelled) return;
        setReasoningState({
          taskId,
          status: "ready",
          traces: detail.reasoning,
        });
      })
      .catch(() => {
        if (cancelled) return;
        setReasoningState({ taskId, status: "error", traces: [] });
      });

    return () => {
      cancelled = true;
    };
  }, [isLive, snapshot, thinkingOpen, activeMember.linkedTaskId]);

  // Zero-reflow cached rects + global pointer tracking (skipped on touch-only phones)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const reducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) return;

    const hasFinePointer =
      typeof window.matchMedia !== "function" ||
      !window.matchMedia("(hover: none) and (pointer: coarse)").matches;
    if (!hasFinePointer) return;

    const refreshRects = () => {
      const frame = characterFrameRef.current;
      const stage = viewportRef.current;
      if (!frame || !stage) return;
      const fRect = frame.getBoundingClientRect();
      const sRect = stage.getBoundingClientRect();
      if (fRect.width === 0 || sRect.width === 0) return;
      cachedRectsRef.current = {
        eyeOriginX: fRect.left + fRect.width * 0.501,
        eyeOriginY: fRect.top + fRect.height * 0.202,
        stageCx: sRect.left + sRect.width * 0.5,
        stageCy: sRect.top + sRect.height * 0.5,
        stageHalfW: Math.max(sRect.width * 0.65, 220),
        stageHalfH: Math.max(sRect.height * 0.65, 220),
      };
    };

    refreshRects();
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(refreshRects)
        : null;
    if (viewportRef.current) ro?.observe(viewportRef.current);

    const onWindowPointerMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      lastPointerMoveRef.current = Date.now();
      let cached = cachedRectsRef.current;
      if (!cached) {
        refreshRects();
        cached = cachedRectsRef.current;
      }
      if (!cached) return;

      const dx = e.clientX - cached.eyeOriginX;
      const dy = e.clientY - cached.eyeOriginY;
      const dist = Math.hypot(dx, dy);
      const strength = Math.min(1, dist / 220);
      const angle = Math.atan2(dy, dx);
      gazeNormX.set(Math.cos(angle) * strength);
      gazeNormY.set(Math.sin(angle) * strength);

      const nx = (e.clientX - cached.stageCx) / cached.stageHalfW;
      const ny = (e.clientY - cached.stageCy) / cached.stageHalfH;
      pointerX.set(Math.max(-1, Math.min(1, nx)));
      pointerY.set(Math.max(-1, Math.min(1, ny)));
    };

    const onWindowBlur = () => {
      gazeNormX.set(0);
      gazeNormY.set(0);
      pointerX.set(0);
      pointerY.set(0);
    };

    window.addEventListener("pointermove", onWindowPointerMove, {
      passive: true,
    });
    window.addEventListener("scroll", refreshRects, { passive: true });
    window.addEventListener("resize", refreshRects, { passive: true });
    window.addEventListener("blur", onWindowBlur);
    return () => {
      ro?.disconnect();
      window.removeEventListener("pointermove", onWindowPointerMove);
      window.removeEventListener("scroll", refreshRects);
      window.removeEventListener("resize", refreshRects);
      window.removeEventListener("blur", onWindowBlur);
    };
  }, [gazeNormX, gazeNormY, pointerX, pointerY]);

  // Randomized organic blinking & occasional double-blink for Supervisor (00)
  useEffect(() => {
    const reducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) return;

    let cancelled = false;
    const timers: number[] = [];

    const scheduleBlink = (initialExtra = 0) => {
      const delay = initialExtra + randomBetween(1800, 4900);
      const t = window.setTimeout(() => {
        if (cancelled) return;
        if (document.hidden) {
          scheduleBlink();
          return;
        }
        setLeadBlinking(true);
        const dur = randomBetween(115, 160);
        const tOpen = window.setTimeout(() => {
          if (cancelled) return;
          setLeadBlinking(false);
          if (Math.random() < 0.24) {
            const t2 = window.setTimeout(() => {
              if (cancelled) return;
              setLeadBlinking(true);
              const t2Open = window.setTimeout(() => {
                if (cancelled) return;
                setLeadBlinking(false);
                scheduleBlink();
              }, 115);
              timers.push(t2Open);
            }, 130);
            timers.push(t2);
          } else {
            scheduleBlink();
          }
        }, dur);
        timers.push(tOpen);
      }, delay);
      timers.push(t);
    };

    scheduleBlink(700);
    return () => {
      cancelled = true;
      for (const id of timers) window.clearTimeout(id);
    };
  }, []);

  // Homepage only: the supervisor gestures now and then and looks around the
  // team. None of it claims run activity or draws a message.
  useEffect(() => {
    if (mode !== "hero") return;
    const reducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) return;

    let cancelled = false;
    const timers: number[] = [];

    const scheduleGesture = (initialExtra = 0) => {
      const t = window.setTimeout(() => {
        if (cancelled) return;
        if (!document.hidden) {
          gestureSeqRef.current += 1;
          const seq = gestureSeqRef.current;
          setLeadGesture({ kind: pickRandom(LEAD_GESTURES), seq });
          if (Date.now() - lastPointerMoveRef.current > 2200) {
            gazeNormX.set((Math.random() - 0.5) * 1.4);
            gazeNormY.set((Math.random() - 0.5) * 0.65);
          }
          const tClear = window.setTimeout(() => {
            if (!cancelled) {
              setLeadGesture((cur) => (cur?.seq === seq ? null : cur));
            }
          }, 920);
          timers.push(tClear);
        }
        scheduleGesture();
      }, initialExtra + randomBetween(3200, 6800));
      timers.push(t);
    };

    scheduleGesture(1100);
    return () => {
      cancelled = true;
      for (const id of timers) window.clearTimeout(id);
    };
  }, [gazeNormX, gazeNormY, mode]);

  // A homepage satellite's own gesture draws the supervisor's glance.
  const handleSatelliteAutonomousGesture = useCallback(
    (role: string) => {
      const pos = posByRoleRef.current.get(role);
      if (!pos || Date.now() - lastPointerMoveRef.current <= 2400) return;
      gazeNormX.set(pos.x < 50 ? -0.78 : 0.78);
      gazeNormY.set(Math.max(-0.5, Math.min(0.6, (pos.y - 36) / 36)));
    },
    [gazeNormX, gazeNormY],
  );

  const handleSatelliteHover = useCallback(
    (role: string | null, pos?: { x: number; y: number }) => {
      setHoveredRole(role);
      if (role && pos) {
        glanceAtPosition(pos);
      }
    },
    [glanceAtPosition],
  );

  const selectRole = useCallback(
    (role: string, openDrawer = false) => {
      setSelectedRole(role);
      if (isLive && openDrawer) {
        setThinkingOpen(true);
      }
      gestureSeqRef.current += 1;
      const seq = gestureSeqRef.current;

      if (role === "supervisor") {
        const kind =
          LEAD_GESTURES[leadClickCycleRef.current % LEAD_GESTURES.length]!;
        leadClickCycleRef.current += 1;
        gazeNormX.set(0);
        gazeNormY.set(0);
        setLeadGesture({ kind, seq });
        window.setTimeout(() => {
          setLeadGesture((cur) => (cur?.seq === seq ? null : cur));
        }, 920);
      } else {
        const hit = positionedWorkers.find((w) => w.worker.role === role);
        if (hit) glanceAtPosition(hit.pos);
        setLeadGesture({ kind: "nod", seq });
        window.setTimeout(() => {
          setLeadGesture((cur) => (cur?.seq === seq ? null : cur));
        }, 880);
      }
    },
    [gazeNormX, gazeNormY, glanceAtPosition, isLive, positionedWorkers],
  );

  const leadHovered = hoveredRole === "supervisor";
  const leadHappyEyes = leadGesture?.kind === "cheer";
  const leadEyesClosed = leadBlinking || leadHappyEyes;
  const leadShowBlush =
    leadHovered ||
    leadGesture?.kind === "cheer" ||
    leadGesture?.kind === "eureka";
  const leadAntennaActive =
    leadHovered ||
    leadGesture?.kind === "eureka" ||
    leadGesture?.kind === "cheer" ||
    hoveredRole !== null ||
    anyThinking;

  // Build fallback preview bubble when full trace is still loading or provider only emitted preview
  const previewTrace: ReasoningTrace[] = useMemo(() => {
    if (!activeMember.reasoningPreview) return [];
    return [
      {
        started_at: snapshot?.run.updated_at ?? "",
        finished_at: null,
        model: null,
        content: activeMember.reasoningPreview,
        streaming: activeMember.state === "thinking",
      },
    ];
  }, [activeMember.reasoningPreview, activeMember.state, snapshot?.run.updated_at]);

  const displayedTraces =
    reasoningState.traces.length > 0 ? reasoningState.traces : previewTrace;

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <section
          className={`researcher-stage${mode === "hero" ? " researcher-stage--hero" : " researcher-stage--live"}`}
          aria-label="Interactive research team"
          style={
            {
              "--stage-accent": activeMember.accentHex,
            } as React.CSSProperties
          }
        >
          <div className="researcher-stage-viewport" ref={viewportRef}>
            {/* Subtle orbital tracks (no glow) */}
            <div className="stage-ring stage-ring--inner" aria-hidden="true" />
            <div className="stage-ring stage-ring--outer" aria-hidden="true" />

            {/* Shared memory (run view): rises when an agent commits records */}
            {mode === "live" && (
              <div
                className={`stage-memory${memoryPulse ? " is-receiving" : ""}`}
              >
                <StorageGlyph className="stage-memory-icon" />
                <span>Shared memory</span>
                <span className="stage-memory-count">
                  {storedRecords.toLocaleString("en-US")}
                </span>
                {memoryPulse && (
                  <m.span
                    key={memoryPulse.seq}
                    className="stage-memory-plus"
                    aria-hidden="true"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: [0, 1, 1, 0], y: -8 }}
                    transition={{
                      duration: ACTION_HOLD_MS / 1000,
                      ease: "easeOut",
                    }}
                  >
                    +{memoryPulse.count}
                  </m.span>
                )}
              </div>
            )}

            {/* Orbital tethers; a hand-off lights its tether as it travels */}
            <svg
              className="stage-tethers"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {positionedWorkers.map(({ worker, pos }) => {
                const isSelected = selectedRole === worker.role;
                const isHovered = hoveredRole === worker.role;
                const isThinking = isLive && worker.state === "thinking";
                const lit =
                  isSelected ||
                  isHovered ||
                  signals.some((signal) => signal.role === worker.role);
                return (
                  <line
                    key={worker.role}
                    x1="50"
                    y1="44"
                    x2={pos.x}
                    y2={pos.y}
                    stroke={worker.accentHex}
                    strokeWidth={lit ? "0.52" : isThinking ? "0.42" : "0.24"}
                    strokeDasharray={lit || isThinking ? undefined : "1.2 1.2"}
                    strokeOpacity={lit ? 0.8 : isThinking ? 0.58 : 0.24}
                  />
                );
              })}

              {/* A hand-off travelling from the supervisor to its worker */}
              {signals.map((signal) => {
                const to = posByRole.get(signal.role);
                if (!to) return null;
                return (
                  <m.line
                    key={signal.seq}
                    className="stage-signal"
                    x1="50"
                    y1="44"
                    x2={to.x}
                    y2={to.y}
                    stroke={accentFor(signal.role)}
                    strokeWidth="1.3"
                    strokeLinecap="round"
                    initial={{ pathLength: 0.16, pathOffset: 0, opacity: 0 }}
                    animate={{ pathOffset: 0.84, opacity: [0, 1, 1, 0.3] }}
                    transition={{
                      duration: SIGNAL_TRAVEL_MS / 1000,
                      ease: [0.45, 0, 0.25, 1],
                    }}
                  />
                );
              })}
            </svg>

            {/* Orbiting gender-swapped sci-fi satellite specialists (01–06) */}
            <m.div
              className="stage-orbit-layer"
              style={{ x: orbitShiftX, y: orbitShiftY }}
            >
              {positionedWorkers.map(({ worker, index, pos }) => {
                const isThinking = isLive && worker.state === "thinking";
                const liveSpeech = isThinking
                  ? shortSpeech(
                      worker.reasoningPreview?.split(/\r?\n/, 1)[0] ??
                        worker.activity,
                      28,
                    )
                  : null;
                return (
                  <MiniSatellite
                    key={worker.role}
                    worker={worker}
                    index={index}
                    pos={pos}
                    isSelected={selectedRole === worker.role}
                    isHovered={hoveredRole === worker.role}
                    isThinking={isThinking}
                    liveSpeech={liveSpeech}
                    received={receivedByRole[worker.role] ?? null}
                    stored={storedByRole[worker.role] ?? null}
                    autonomous={mode === "hero"}
                    miniRotateY={miniRotateY}
                    miniRotateX={miniRotateX}
                    miniEyeX={miniEyeX}
                    miniEyeY={miniEyeY}
                    onSelect={(role) => selectRole(role, true)}
                    onHover={handleSatelliteHover}
                    onAutonomousGesture={handleSatelliteAutonomousGesture}
                  />
                );
              })}
            </m.div>

            {/* Central Gender-Swapped Chief Scientist Supervisor (00) */}
            <m.div
              className="stage-character-anchor"
              style={{
                x: characterX,
                y: characterY,
                rotateY: characterRotateY,
                rotateX: characterRotateX,
                rotateZ: characterRotateZ,
                transformPerspective: 900,
              }}
            >
              <m.button
                type="button"
                className="stage-character-hit"
                aria-label="Focus Supervisor"
                onMouseEnter={() => setHoveredRole("supervisor")}
                onMouseLeave={() =>
                  setHoveredRole((cur) => (cur === "supervisor" ? null : cur))
                }
                onClick={() => selectRole("supervisor", true)}
                whileTap={{ scale: 0.975 }}
                transition={SPRING_CONTROL}
              >
                <m.div
                  className="stage-character-breathe"
                  animate={leadGestureAnimate(leadGesture, leadHovered)}
                  transition={
                    leadGesture
                      ? { duration: 0.82, ease: [0.22, 1, 0.36, 1] }
                      : {
                          y: {
                            duration: leadHovered ? 2.4 : 4.6,
                            repeat: Infinity,
                            ease: "easeInOut",
                          },
                          rotate: leadHovered
                            ? {
                                duration: 1.8,
                                repeat: Infinity,
                                ease: "easeInOut",
                              }
                            : SPRING_CONTROL,
                          scale: SPRING_CONTROL,
                        }
                  }
                >
                  <div
                    className="stage-character-frame"
                    ref={characterFrameRef}
                  >
                    <Image
                      src="/images/supervisor-00.png"
                      alt="URUKAI Principal Researcher"
                      fill
                      preload={mode === "hero"}
                      loading="eager"
                      fetchPriority={mode === "hero" ? "high" : "auto"}
                      sizes="(max-width: 500px) 220px, (max-width: 767px) 250px, (min-width: 2200px) 480px, 340px"
                      className="stage-character-img"
                      draggable={false}
                    />
                    <svg
                      className="stage-eyes-svg"
                      viewBox="0 0 615 1006"
                      aria-hidden="true"
                    >
                      <defs>
                        <clipPath id="lead-eye-clip-l">
                          <path d="M235 203 Q261 192 284 205 L284 226 L235 226 Z" />
                        </clipPath>
                        <clipPath id="lead-eye-clip-r">
                          <path d="M332 205 Q355 192 382 203 L382 226 L332 226 Z" />
                        </clipPath>
                      </defs>

                      <m.g
                        initial={false}
                        animate={{ opacity: leadShowBlush ? 0.48 : 0 }}
                        transition={{ duration: 0.25 }}
                      >
                        <ellipse
                          cx={248}
                          cy={234}
                          rx={18}
                          ry={8.5}
                          fill="#f28da2"
                        />
                        <ellipse
                          cx={368}
                          cy={234}
                          rx={18}
                          ry={8.5}
                          fill="#f28da2"
                        />
                      </m.g>

                      {!leadEyesClosed && (
                        <>
                          <g clipPath="url(#lead-eye-clip-l)">
                            <m.g style={{ x: leadEyeX, y: leadEyeY }}>
                              <ellipse
                                cx={261}
                                cy={203}
                                rx={10.2}
                                ry={10.2}
                                fill="#131d36"
                              />
                              <circle
                                cx={257.6}
                                cy={199.6}
                                r={2.4}
                                fill="#ffffff"
                              />
                            </m.g>
                          </g>
                          <g clipPath="url(#lead-eye-clip-r)">
                            <m.g style={{ x: leadEyeX, y: leadEyeY }}>
                              <ellipse
                                cx={355}
                                cy={203}
                                rx={10.2}
                                ry={10.2}
                                fill="#131d36"
                              />
                              <circle
                                cx={351.6}
                                cy={199.6}
                                r={2.4}
                                fill="#ffffff"
                              />
                            </m.g>
                          </g>
                        </>
                      )}

                      {leadAntennaActive && (
                        <g>
                          <m.circle
                            cx={207}
                            cy={16}
                            r={8}
                            fill="none"
                            stroke="#3357b3"
                            strokeWidth="3.5"
                            initial={{ r: 7, opacity: 0.85 }}
                            animate={{ r: [7, 26], opacity: [0.85, 0] }}
                            transition={{
                              duration: 1.1,
                              repeat: Infinity,
                              ease: "easeOut",
                            }}
                          />
                          <m.circle
                            cx={414}
                            cy={16}
                            r={8}
                            fill="none"
                            stroke="#3357b3"
                            strokeWidth="3.5"
                            initial={{ r: 7, opacity: 0.85 }}
                            animate={{ r: [7, 26], opacity: [0.85, 0] }}
                            transition={{
                              duration: 1.1,
                              repeat: Infinity,
                              ease: "easeOut",
                              delay: 0.18,
                            }}
                          />
                        </g>
                      )}

                      {leadGesture?.kind === "eureka" && (
                        <m.g
                          key={`eureka-${leadGesture.seq}`}
                          initial={{ opacity: 0, scale: 0.5, y: 12 }}
                          animate={{
                            opacity: [0, 1, 1, 0],
                            scale: [0.6, 1.25, 1.1, 0.9],
                            y: -8,
                          }}
                          transition={{ duration: 0.85, ease: "easeOut" }}
                          style={{ transformOrigin: "308px 34px" }}
                        >
                          <path
                            d="M308 4 L314 22 L332 28 L314 34 L308 52 L302 34 L284 28 L302 22 Z"
                            fill="#3357b3"
                          />
                        </m.g>
                      )}
                      {leadGesture?.kind === "curious" && (
                        <m.text
                          key={`curious-${leadGesture.seq}`}
                          x={448}
                          y={88}
                          fill="#1e3a74"
                          fontSize="44"
                          fontWeight="800"
                          fontFamily="ui-sans-serif, -apple-system, sans-serif"
                          initial={{ opacity: 0, y: 16, rotate: -10 }}
                          animate={{
                            opacity: [0, 1, 1, 0],
                            y: -6,
                            rotate: 8,
                          }}
                          transition={{ duration: 0.85, ease: "easeOut" }}
                        >
                          ?
                        </m.text>
                      )}
                      {leadGesture?.kind === "cheer" && (
                        <m.text
                          key={`cheer-${leadGesture.seq}`}
                          x={442}
                          y={82}
                          fill="#3357b3"
                          fontSize="42"
                          fontWeight="700"
                          fontFamily="ui-sans-serif, -apple-system, sans-serif"
                          initial={{ opacity: 0, y: 16, scale: 0.7 }}
                          animate={{
                            opacity: [0, 1, 1, 0],
                            y: -12,
                            scale: 1.15,
                          }}
                          transition={{ duration: 0.85, ease: "easeOut" }}
                        >
                          ♪
                        </m.text>
                      )}
                    </svg>
                  </div>
                </m.div>
              </m.button>
            </m.div>

            {/* Liquid Glass companion role info pill */}
            <div
              className="stage-response-pill"
              role="status"
              aria-live="polite"
            >
              <m.div
                key={`${activeMember.role}-${activeMember.state ?? "info"}`}
                className="stage-response-copy"
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              >
                <div className="stage-response-head">
                  <span
                    className="stage-dock-dot"
                    style={{ backgroundColor: activeMember.accentHex }}
                    aria-hidden="true"
                  />
                  {activeMember.code && (
                    <span className="stage-role-code">{activeMember.code}</span>
                  )}
                  <span className="stage-response-name">
                    {activeMember.label}
                  </span>
                  {isLive && activeMember.state && (
                    <span
                      className={`stage-response-badge${activeMember.state === "thinking" ? " is-thinking" : ""}`}
                    >
                      {activeMember.state}
                    </span>
                  )}
                  {isLive && activeMember.stat && (
                    <span className="micro">{activeMember.stat}</span>
                  )}
                </div>
                <p className="stage-response-text">
                  {isLive && activeMember.reasoningPreview
                    ? shortSpeech(
                        activeMember.reasoningPreview.split(/\r?\n/, 1)[0] ?? "",
                        120,
                      )
                    : activeMember.activity}
                </p>
              </m.div>

              {isLive && (
                <div className="stage-response-actions">
                  <Button
                    variant={thinkingOpen ? "outline" : "primary"}
                    size="xs"
                    aria-expanded={thinkingOpen}
                    onClick={() => setThinkingOpen((open) => !open)}
                  >
                    {thinkingOpen ? "Hide thinking" : "Thinking"}
                  </Button>
                </div>
              )}
            </div>
          </div>

          {/* Live agent-to-agent message ribbon (live runs only) */}
          {isLive && liveExchanges.length > 0 && (
            <div
              className="stage-exchange-strip"
              aria-label="Live agent messages"
            >
              {liveExchanges.map((ex) => {
                const targetRole =
                  ex.fromRole === "supervisor" ? ex.toRole : ex.fromRole;
                return (
                  <m.button
                    key={ex.id}
                    type="button"
                    className={`stage-exchange-pill${ex.live ? " is-live" : ""}`}
                    onClick={() => selectRole(targetRole, true)}
                    whileTap={{ scale: 0.975 }}
                    transition={SPRING_CONTROL}
                  >
                    <span className="stage-exchange-route">
                      {codeFor(ex.fromRole)} {roleLabel(ex.fromRole)}
                      <span aria-hidden="true"> → </span>
                      {codeFor(ex.toRole)} {roleLabel(ex.toRole)}
                    </span>
                    <span className="stage-exchange-msg">{ex.text}</span>
                  </m.button>
                );
              })}
            </div>
          )}

          {/* Inline Apple Messages-style thinking drawer when an agent is clicked during a live run */}
          {isLive && thinkingOpen && (
            <div
              className="stage-thinking-drawer"
              role="region"
              aria-label={`${activeMember.label} thinking`}
            >
              <div className="stage-thinking-head">
                <div className="stage-thinking-title">
                  <span className="stage-role-code">{activeMember.code}</span>
                  <strong>{activeMember.label}</strong>
                  {activeMember.linkedStrategy && (
                    <span className="micro">
                      {activeMember.linkedStrategy.replaceAll("_", " ")}
                    </span>
                  )}
                </div>
                <div className="stage-thinking-actions">
                  {activeMember.detailHref && (
                    <Button
                      href={activeMember.detailHref}
                      variant="outline"
                      size="xs"
                    >
                      Full trace →
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => setThinkingOpen(false)}
                    aria-label="Close thinking panel"
                  >
                    Close
                  </Button>
                </div>
              </div>

              {reasoningState.status === "loading" &&
              displayedTraces.length === 0 ? (
                <p className="micro stage-thinking-empty">
                  Loading {activeMember.label.toLowerCase()} reasoning…
                </p>
              ) : reasoningState.status === "error" &&
                displayedTraces.length === 0 ? (
                <p className="micro stage-thinking-empty" role="alert">
                  Could not load reasoning trace for this task right now.
                </p>
              ) : displayedTraces.length === 0 ? (
                <p className="micro stage-thinking-empty">
                  {activeMember.activity} No provider reasoning trace has been
                  recorded yet for {activeMember.label}.
                </p>
              ) : (
                <ThinkingBubbles
                  role={activeMember.role}
                  traces={displayedTraces}
                  compact
                />
              )}
            </div>
          )}
        </section>
      </MotionConfig>
    </LazyMotion>
  );
}
