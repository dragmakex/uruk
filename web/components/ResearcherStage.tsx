"use client";

import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";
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
import {
  detectStageEvents,
  detectWorkMoves,
  type WorkMove,
} from "@/lib/handoff";
import { ROLES, ROLE_ORDER, roleLabel } from "@/lib/roles";
import type { AgentPanel, RunSnapshot } from "@/lib/types";
import { activityText, footerStat } from "./AgentCard";
import { Button } from "./Button";
import {
  MiniAgentAvatar,
  SATELLITE_CODE,
  type MiniMood,
} from "./MiniAgentAvatar";
import { Collapse, disclosureProps } from "./Collapse";
import { ReasoningThread } from "./ReasoningThread";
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

export type StageMode = "hero" | "live";

export interface StagePoint {
  x: number;
  y: number;
}

export interface StageRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** What the stage knows of its own size; every position derives from it. */
export interface StageGeometry {
  width: number;
  height: number;
  /** The Supervisor portrait's box. */
  portrait: StageRect;
  /** The shared-memory chip's box (run view only). */
  memory: StageRect | null;
}

export interface StageLayout {
  width: number;
  height: number;
  /** A satellite's box, medallion over label; also its hit target. */
  box: { width: number; height: number };
  medallion: number;
  /** Label type size; 0 on phone-sized stages, which show medallions only. */
  labelFont: number;
  portrait: StageRect;
  memory: StageRect | null;
  /** Where every tether starts: the Supervisor's chest. */
  origin: StagePoint;
  /** Box centre per worker, in stage pixels. */
  slots: StagePoint[];
}

/** Where a live speech chip fits beside its satellite. */
export interface SpeechChip {
  side: "left" | "right";
  maxWidth: number;
}

const THINKING_DRAWER_ID = "stage-thinking-drawer";

export const MAX_SATELLITES = 8;

const PORTRAIT_ASPECT = 615 / 1006;
/** Static WebP renders of the portrait, served as they are. */
const PORTRAIT_SRC_SET = [240, 320, 480, 615]
  .map((width) => `/images/supervisor-00-${width}.webp ${width}w`)
  .join(", ");
/** The portrait's rendered width per stage (its height times the aspect). */
const PORTRAIT_SIZES: Record<StageMode, string> = {
  live: "(max-width: 767px) 240px, 300px",
  hero: "(max-width: 767px) 240px, (min-height: 1200px) 615px, (min-height: 860px) 480px, 340px",
};
/** Free margin kept between a satellite and the stage's edge. */
const STAGE_EDGE = 4;
/** Padding of a satellite's hit box around its medallion and label. */
const BOX_PAD = 4;
/** Label height and medallion-to-label gap, in label type sizes. */
const LABEL_HEIGHT_EM = 1.9;
const LABEL_GAP_EM = 0.45;
/** The width reserved for the memory chip, whatever its count reads. */
const MEMORY_MIN_WIDTH = 200;
/** A press that travels less than this is a click, not a drag. */
const DRAG_THRESHOLD_PX = 4;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * The portrait and memory-chip boxes for a stage of this size. The portrait
 * box is the one the stage draws (it is passed to the stylesheet); the
 * memory chip is measured once the browser has laid it out.
 */
export function stageGeometry(
  width: number,
  height: number,
  mode: StageMode,
): StageGeometry {
  const top = mode === "live" ? 40 : 16;
  const portraitHeight = Math.max(0, Math.min(height - top, width * 0.687));
  const portraitWidth = portraitHeight * PORTRAIT_ASPECT;
  return {
    width,
    height,
    portrait: {
      left: (width - portraitWidth) / 2,
      top: height - portraitHeight,
      width: portraitWidth,
      height: portraitHeight,
    },
    memory:
      mode === "live"
        ? {
            left: (width - MEMORY_MIN_WIDTH) / 2,
            top: 0,
            width: MEMORY_MIN_WIDTH,
            height: 26,
          }
        : null,
  };
}

/** Stage sizes assumed until the browser has measured the real one. */
const NOMINAL_STAGE: Record<StageMode, StageGeometry> = {
  live: stageGeometry(1200, 480, "live"),
  hero: stageGeometry(720, 600, "hero"),
};

interface SatelliteSize {
  medallion: number;
  labelFont: number;
  width: number;
  height: number;
}

/**
 * A satellite's box at one density: 0 desktop (scaled by `unit` on large
 * stages), 1 tablet, 2 phone (medallion only). `shrink` scales all of it.
 */
function satelliteSize(
  density: number,
  unit: number,
  shrink: number,
): SatelliteSize {
  const medallion =
    (density === 0 ? 68 * unit : density === 1 ? 50 : 42) * shrink;
  const labelFont =
    (density === 0 ? 11 * unit : density === 1 ? 10 : 0) * shrink;
  const width =
    density === 2
      ? medallion + 2 * BOX_PAD
      : (density === 0 ? 120 * unit : 104) * shrink;
  return {
    medallion: Math.round(medallion * 100) / 100,
    labelFont: Math.round(labelFont * 100) / 100,
    width: Math.round(width),
    height: Math.round(
      medallion + labelFont * (LABEL_HEIGHT_EM + LABEL_GAP_EM) + 2 * BOX_PAD,
    ),
  };
}

/**
 * How much satellites of `size` must shrink for every side to fit its
 * region, and whether a side of three or four needs two columns to do it.
 * One column is preferred; two are used when rows cannot clear each other.
 */
function fitSatellites(
  size: SatelliteSize,
  perSide: readonly number[],
  regionWidth: number,
  regionHeight: number,
  gap: number,
): { shrink: number; twoColumns: boolean } {
  const oneColumn = (rows: number): number =>
    rows === 0
      ? Infinity
      : Math.min(
          regionWidth / size.width,
          (regionHeight - (rows - 1) * gap) / (rows * size.height),
        );
  const twoColumns = (rows: number): number =>
    rows < 3
      ? oneColumn(rows)
      : Math.min(
          (regionWidth - gap) / (2 * size.width),
          (regionHeight - gap) / ((rows === 3 ? 2 : 2.8) * size.height),
        );
  const single = Math.min(...perSide.map(oneColumn));
  if (single >= 1) return { shrink: 1, twoColumns: false };
  const double = Math.min(...perSide.map(twoColumns));
  if (double >= 1) return { shrink: 1, twoColumns: true };
  return double > single
    ? { shrink: double, twoColumns: true }
    : { shrink: single, twoColumns: false };
}

/** One satellite of a side: distance out from the centre column, and height. */
interface SideSlot {
  reach: number;
  y: number;
}

/**
 * One side's satellites, top to bottom. A single column bows outward in the
 * middle; two columns put the outer rows on the inner column and the middle
 * ones on the outer, so neighbours in height never share a column.
 */
function placeSide(
  rows: number,
  twoColumns: boolean,
  size: SatelliteSize,
  gap: number,
  stageHeight: number,
  reach: { min: number; max: number; ideal: number },
): SideSlot[] {
  const middle = stageHeight / 2;
  const regionHeight = stageHeight - 2 * STAGE_EDGE;
  if (twoColumns && rows >= 3) {
    const pitch =
      size.width +
      Math.max(gap, Math.min(size.width * 0.3, reach.max - reach.min - size.width));
    const inner = clamp(reach.ideal - pitch / 2, reach.min, reach.max - pitch);
    const outer = inner + pitch;
    const cleared = size.height + gap;
    if (rows === 3) {
      const rise = clamp(
        cleared * 0.62,
        cleared / 2,
        (regionHeight - size.height) / 2,
      );
      return [
        { reach: inner, y: middle - rise },
        { reach: outer, y: middle },
        { reach: inner, y: middle + rise },
      ];
    }
    const rise = clamp(
      cleared * 0.55,
      size.height * 0.4,
      (regionHeight - size.height - cleared) / 2,
    );
    return [
      { reach: inner, y: middle - cleared / 2 - rise },
      { reach: outer, y: middle - cleared / 2 },
      { reach: outer, y: middle + cleared / 2 },
      { reach: inner, y: middle + cleared / 2 + rise },
    ];
  }

  const spare =
    rows > 1 ? (regionHeight - rows * size.height) / (rows - 1) : 0;
  const step = size.height + Math.min(spare, Math.max(gap, size.height * 0.28));
  const bow = rows >= 3 ? size.width * 0.4 : 0;
  return Array.from({ length: rows }, (_, row) => ({
    reach: clamp(
      reach.ideal +
        bow * (Math.sin((Math.PI * row) / Math.max(1, rows - 1)) - 0.5),
      reach.min,
      reach.max,
    ),
    y: middle + (row - (rows - 1) / 2) * step,
  }));
}

/**
 * Places up to eight satellites around the Supervisor: even indices on her
 * left, odd on her right, each side inside the free region between the
 * stage's edge and the centre column (portrait and memory chip). Rows clear
 * each other by a fixed gap, so no satellite overlaps another satellite,
 * the portrait or the memory chip at any stage size; when a side cannot
 * fit, every satellite shrinks, and a narrow stage drops to a denser size.
 */
export function layoutStage(
  geometry: StageGeometry,
  count: number,
): StageLayout {
  const { width, height, portrait, memory } = geometry;
  const total = clamp(count, 0, MAX_SATELLITES);
  const perSide = [Math.ceil(total / 2), Math.floor(total / 2)];
  const columnLeft = Math.min(portrait.left, memory?.left ?? Infinity);
  const columnRight = Math.max(
    portrait.left + portrait.width,
    memory ? memory.left + memory.width : -Infinity,
  );
  const sideWidth = Math.min(columnLeft, width - columnRight);
  const regionHeight = height - 2 * STAGE_EDGE;
  const unit = clamp(height / 520, 1, 3.4);

  let density = width >= 760 ? 0 : width >= 520 ? 1 : 2;
  for (;;) {
    const full = satelliteSize(density, unit, 1);
    const clearance = Math.max(12, Math.round(full.width * 0.16));
    const gap = Math.max(8, Math.round(full.height * 0.12));
    const fit = fitSatellites(
      full,
      perSide,
      sideWidth - clearance - STAGE_EDGE,
      regionHeight,
      gap,
    );
    if (fit.shrink < 0.86 && density < 2) {
      density += 1;
      continue;
    }
    // Just under the exact factor, so rounding a box up cannot undo the fit.
    const size =
      fit.shrink >= 1
        ? full
        : satelliteSize(density, unit, Math.max(0.4, fit.shrink) * 0.98);
    const reach = {
      min: clearance + size.width / 2,
      max: sideWidth - STAGE_EDGE - size.width / 2,
      ideal: 0,
    };
    reach.ideal = clamp(
      Math.min(0.34 * width - (columnRight - columnLeft) / 2, 0.6 * height),
      reach.min,
      reach.max,
    );
    const sides = perSide.map((rows) =>
      placeSide(rows, fit.twoColumns, size, gap, height, reach),
    );
    const slots: StagePoint[] = [];
    for (let index = 0; index < total; index += 1) {
      const side = index % 2;
      const slot = sides[side]![index >> 1]!;
      slots.push({
        x: side === 0 ? columnLeft - slot.reach : columnRight + slot.reach,
        y: slot.y,
      });
    }
    return {
      width,
      height,
      box: { width: size.width, height: size.height },
      medallion: size.medallion,
      labelFont: size.labelFont,
      portrait,
      memory,
      origin: {
        x: portrait.left + portrait.width / 2,
        y: portrait.top + portrait.height * 0.4,
      },
      slots,
    };
  }
}

/** `point` moved the least that keeps a satellite's whole box on stage. */
export function clampToStage(point: StagePoint, layout: StageLayout): StagePoint {
  const halfWidth = layout.box.width / 2;
  const halfHeight = layout.box.height / 2;
  return {
    x: clamp(point.x, halfWidth, Math.max(halfWidth, layout.width - halfWidth)),
    y: clamp(point.y, halfHeight, Math.max(halfHeight, layout.height - halfHeight)),
  };
}

/** Space kept between a dropped satellite and whatever it settles beside. */
const DROP_GAP = 8;

/**
 * The free spot nearest `point` for a satellite's box: on stage and clear of
 * every box in `taken`, the portrait and the memory chip. The candidates are
 * the point itself and every spot flush against an obstacle's side, so the
 * box moves no further than it must. `null` when the stage has no room.
 */
export function settleOnStage(
  point: StagePoint,
  taken: readonly StagePoint[],
  layout: StageLayout,
): StagePoint | null {
  const halfWidth = layout.box.width / 2;
  const halfHeight = layout.box.height / 2;
  const obstacles: StageRect[] = taken.map((other) => ({
    left: other.x - halfWidth,
    top: other.y - halfHeight,
    width: layout.box.width,
    height: layout.box.height,
  }));
  obstacles.push(layout.portrait);
  if (layout.memory) obstacles.push(layout.memory);

  const xs = [point.x];
  const ys = [point.y];
  for (const box of obstacles) {
    xs.push(box.left - halfWidth - DROP_GAP, box.left + box.width + halfWidth + DROP_GAP);
    ys.push(box.top - halfHeight - DROP_GAP, box.top + box.height + halfHeight + DROP_GAP);
  }

  let best: StagePoint | null = null;
  let bestDistance = Infinity;
  for (const x of xs) {
    for (const y of ys) {
      const at = clampToStage({ x, y }, layout);
      const distance = Math.hypot(at.x - point.x, at.y - point.y);
      if (
        distance < bestDistance &&
        obstacles.every(
          (box) =>
            at.x + halfWidth <= box.left ||
            at.x - halfWidth >= box.left + box.width ||
            at.y + halfHeight <= box.top ||
            at.y - halfHeight >= box.top + box.height,
        )
      ) {
        best = at;
        bestDistance = distance;
      }
    }
  }
  return best;
}

/**
 * Where the speech chip of satellite `index` fits: beside its medallion,
 * toward the Supervisor when there is room, else away from her, narrowed to
 * the free run before the next satellite, the portrait, the memory chip or
 * the stage's edge. `null` when neither side has room for readable text.
 */
export function speechChipPlacement(
  index: number,
  points: readonly StagePoint[],
  layout: StageLayout,
): SpeechChip | null {
  const font = layout.labelFont;
  const self = points[index];
  if (!self || font < 10.5) return null;

  const top = self.y - layout.box.height / 2 + BOX_PAD + layout.medallion * 0.16;
  const bottom = top + font * 2.2;
  const start = layout.medallion / 2 + 6;
  const halfWidth = layout.box.width / 2;
  const halfHeight = layout.box.height / 2;

  const room = (toward: 1 | -1): number => {
    const from = self.x + toward * start;
    let run = toward === 1 ? layout.width - STAGE_EDGE - from : from - STAGE_EDGE;
    const block = (left: number, boxTop: number, w: number, h: number) => {
      if (boxTop >= bottom + 4 || boxTop + h <= top - 4) return;
      if (toward === 1) {
        if (left + w > from) run = Math.min(run, left - 6 - from);
      } else if (left < from) {
        run = Math.min(run, from - (left + w + 6));
      }
    };
    block(
      layout.portrait.left,
      layout.portrait.top,
      layout.portrait.width,
      layout.portrait.height,
    );
    if (layout.memory) {
      block(
        layout.memory.left,
        layout.memory.top,
        layout.memory.width,
        layout.memory.height,
      );
    }
    for (let other = 0; other < points.length; other += 1) {
      if (other === index) continue;
      const point = points[other]!;
      block(
        point.x - halfWidth,
        point.y - halfHeight,
        layout.box.width,
        layout.box.height,
      );
    }
    return run;
  };

  const sides: readonly (1 | -1)[] =
    self.x < layout.origin.x ? [1, -1] : [-1, 1];
  for (const toward of sides) {
    const maxWidth = Math.floor(Math.min(font * 22, room(toward)));
    if (maxWidth >= font * 6.5) {
      return { side: toward === 1 ? "right" : "left", maxWidth };
    }
  }
  return null;
}

/** Where the visitor dropped each satellite, as fractions of the stage. */
type Placement = Readonly<Record<string, StagePoint>>;

const NO_PLACEMENT: Placement = {};
const PLACEMENT_KEY: Record<StageMode, string> = {
  live: "uruk-stage-layout-live",
  hero: "uruk-stage-layout-hero",
};
const placementListeners = new Set<() => void>();
/** Holds a placement for the session when storage refuses the write. */
const placementFallback: Partial<Record<StageMode, string>> = {};

function subscribePlacement(listener: () => void): () => void {
  placementListeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    placementListeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function readPlacement(mode: StageMode): string {
  try {
    return localStorage.getItem(PLACEMENT_KEY[mode]) ?? "";
  } catch {
    return placementFallback[mode] ?? "";
  }
}

function writePlacement(mode: StageMode, placement: Placement): void {
  const raw = Object.keys(placement).length > 0 ? JSON.stringify(placement) : "";
  placementFallback[mode] = raw;
  try {
    if (raw) localStorage.setItem(PLACEMENT_KEY[mode], raw);
    else localStorage.removeItem(PLACEMENT_KEY[mode]);
  } catch {
    // Storage is unavailable: the placement lasts for this page only.
  }
  for (const listener of placementListeners) listener();
}

function parsePlacement(raw: string): Placement {
  if (!raw) return NO_PLACEMENT;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return NO_PLACEMENT;
    const placement: Record<string, StagePoint> = {};
    for (const [role, point] of Object.entries(value)) {
      const { x, y } = (point ?? {}) as Partial<StagePoint>;
      if (Number.isFinite(x) && Number.isFinite(y)) {
        placement[role] = { x: x as number, y: y as number };
      }
    }
    return placement;
  } catch {
    return NO_PLACEMENT;
  }
}

/** The visitor's saved satellite positions for `mode`, kept in step across tabs. */
function useStoredPlacement(mode: StageMode): Placement {
  const raw = useSyncExternalStore(
    subscribePlacement,
    () => readPlacement(mode),
    () => "",
  );
  return useMemo(() => parsePlacement(raw), [raw]);
}

function sameRect(a: StageRect | null, b: StageRect | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    Math.abs(a.left - b.left) < 0.5 &&
    Math.abs(a.top - b.top) < 0.5 &&
    Math.abs(a.width - b.width) < 0.5 &&
    Math.abs(a.height - b.height) < 0.5
  );
}

/**
 * The stage's measured size and memory-chip box, read again whenever either
 * resizes; `null` until the first measurement. The portrait box is computed
 * from the size (`stageGeometry`) and handed to the stylesheet, so the two
 * cannot disagree, whatever a browser makes of zoom and container units.
 */
function useStageGeometry(
  mode: StageMode,
  viewportRef: RefObject<HTMLElement | null>,
  memoryRef: RefObject<HTMLElement | null>,
): StageGeometry | null {
  const [geometry, setGeometry] = useState<StageGeometry | null>(null);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || typeof ResizeObserver === "undefined") return;
    const memory = memoryRef.current;

    const measure = () => {
      // Client rects are in screen pixels, which page zoom (large displays)
      // scales; the layout itself is in CSS pixels.
      const screen = viewport.getBoundingClientRect();
      if (screen.width === 0 || screen.height === 0) return;
      const scale = screen.width / viewport.offsetWidth || 1;
      const stage = { width: screen.width / scale, height: screen.height / scale };
      const within = (element: HTMLElement | null): StageRect | null => {
        const rect = element?.getBoundingClientRect();
        if (!rect || rect.width === 0 || rect.height === 0) return null;
        return {
          left: (rect.left - screen.left) / scale,
          top: (rect.top - screen.top) / scale,
          width: rect.width / scale,
          height: rect.height / scale,
        };
      };
      const assumed = stageGeometry(stage.width, stage.height, mode);
      const chip = within(memory);
      // The chip widens with its count; reserving a fixed width keeps the
      // satellites where they are when it does.
      const reserved = chip && Math.max(chip.width, MEMORY_MIN_WIDTH);
      const next: StageGeometry = {
        width: stage.width,
        height: stage.height,
        portrait: assumed.portrait,
        memory:
          chip && reserved
            ? {
                ...chip,
                left: chip.left - (reserved - chip.width) / 2,
                width: reserved,
              }
            : assumed.memory,
      };
      setGeometry((held) =>
        held &&
        Math.abs(held.width - next.width) < 0.5 &&
        Math.abs(held.height - next.height) < 0.5 &&
        sameRect(held.portrait, next.portrait) &&
        sameRect(held.memory, next.memory)
          ? held
          : next,
      );
    };

    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    if (memory) observer.observe(memory);
    return () => observer.disconnect();
  }, [mode, viewportRef, memoryRef]);

  return geometry;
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
      y: hovered ? [0, -8, -4] : [0, -6, 0],
      rotate: hovered ? [0, -1.6, 1.6, 0] : 0,
      scale: hovered ? 1.02 : 1,
    };
  }
  switch (gesture.kind) {
    case "cheer":
      return {
        y: [0, -10, -2, -6, 0],
        rotate: [0, -5, 5, -2.5, 0],
        scale: [1, 1.035, 0.99, 1.02, 1],
      };
    case "eureka":
      return {
        y: [0, -12, 2, -4, 0],
        rotate: [0, 3.2, -2.4, 0],
        scale: [1, 1.04, 0.99, 1.01, 1],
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
  isDragging: boolean,
) {
  if (isDragging) return { y: 0, rotate: 0, scale: 1.06 };
  const baseScale = isHovered ? 1.08 : isSelected ? 1.04 : 1;
  if (!gesture) {
    return {
      y: isHovered ? -4 : [0, isThinking ? -5 : -3, 0],
      rotate: isHovered ? [0, -4, 4, 0] : 0,
      scale: baseScale,
    };
  }
  switch (gesture.kind) {
    case "hop":
      return {
        y: [0, -10, 2, -5, 0],
        rotate: [0, -6, 6, -2, 0],
        scale: [
          baseScale,
          baseScale * 1.08,
          baseScale * 0.96,
          baseScale * 1.03,
          baseScale,
        ],
      };
    case "wave":
      return {
        y: [0, -6, -3, -5, 0],
        rotate: [0, -10, 10, -6, 4, 0],
        scale: [baseScale, baseScale * 1.05, baseScale * 1.02, baseScale],
      };
    case "nod":
      return {
        y: [0, 5, -2, 5, 0],
        rotate: [0, 4, -2, 4, 0],
        scale: [baseScale, baseScale * 1.04, baseScale],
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
 * to it (hover, click, drag); on the homepage (`autonomous`) it also gestures
 * now and then, which claims no run activity and sends nothing. The button
 * is the satellite's fixed box; only the figure inside it moves.
 */
const MiniSatellite = memo(function MiniSatellite({
  worker,
  index,
  x,
  y,
  isSelected,
  isHovered,
  isThinking,
  isDragging,
  liveSpeech,
  chipSide,
  chipWidth,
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
  onDragMove,
  onDragEnd,
}: {
  worker: StageMember;
  index: number;
  /** Centre of the satellite's box, in stage pixels. */
  x: number;
  y: number;
  isSelected: boolean;
  isHovered: boolean;
  isThinking: boolean;
  isDragging: boolean;
  liveSpeech: string | null;
  /** Side and width the speech chip fits in; `null` side hides it. */
  chipSide: SpeechChip["side"] | null;
  chipWidth: number;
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
  onHover: (role: string | null, x?: number, y?: number) => void;
  onAutonomousGesture: (role: string) => void;
  /** The box centre the pointer is dragging this satellite to. */
  onDragMove: (role: string, x: number, y: number) => void;
  /** The drag ended at this centre; `commit` is false when it was cancelled. */
  onDragEnd: (role: string, x: number, y: number, commit: boolean) => void;
}) {
  const [blinking, setBlinking] = useState(false);
  const [gesture, setGesture] = useState<MiniGestureState | null>(null);
  const seqRef = useRef(0);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
    /** Screen pixels per stage pixel (above 1 under page zoom). */
    scale: number;
  } | null>(null);
  /** Set when a press ended a drag, so the click it also fires is ignored. */
  const draggedRef = useRef(false);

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
    if (draggedRef.current) {
      draggedRef.current = false;
      return;
    }
    seqRef.current += 1;
    const seq = seqRef.current;
    setGesture({ kind: Math.random() < 0.5 ? "hop" : "wave", seq });
    window.setTimeout(() => {
      setGesture((cur) => (cur?.seq === seq ? null : cur));
    }, 860);
    onSelect(worker.role);
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    draggedRef.current = false;
    // Dragging is for a mouse or pen on a fine-pointer device only.
    if (
      event.button !== 0 ||
      event.pointerType === "touch" ||
      (typeof window.matchMedia === "function" &&
        window.matchMedia("(pointer: coarse)").matches)
    ) {
      return;
    }
    const button = event.currentTarget;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: x,
      originY: y,
      moved: false,
      scale: button.getBoundingClientRect().width / button.offsetWidth || 1,
    };
    // Capture keeps the drag alive when the pointer outruns the satellite.
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = (event.clientX - drag.startX) / drag.scale;
    const dy = (event.clientY - drag.startY) / drag.scale;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      drag.moved = true;
    }
    onDragMove(worker.role, drag.originX + dx, drag.originY + dy);
  };

  const endDrag = (
    event: React.PointerEvent<HTMLButtonElement>,
    commit: boolean,
  ) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (!drag.moved) return;
    draggedRef.current = true;
    onDragEnd(
      worker.role,
      drag.originX + (event.clientX - drag.startX) / drag.scale,
      drag.originY + (event.clientY - drag.startY) / drag.scale,
      commit,
    );
  };

  // The visitor's click outranks a run event, which outranks idle bobbing.
  const eventGesture: MiniGestureState | null = received
    ? { kind: "hop", seq: received.seq }
    : stored
      ? { kind: "nod", seq: stored.seq }
      : null;
  const activeGesture = isDragging ? null : (gesture ?? eventGesture);

  const mood: MiniMood =
    activeGesture?.kind === "hop" || isHovered
      ? "happy"
      : activeGesture !== null || isSelected || isThinking
        ? "excited"
        : "idle";
  const isWaving = isHovered || gesture?.kind === "wave";

  return (
    <m.button
      type="button"
      className={`stage-mini-agent${isSelected ? " is-selected" : ""}${isThinking ? " is-thinking" : ""}${isDragging ? " is-dragging" : ""}`}
      style={
        {
          "--mini-accent": worker.accentHex,
          "--x": `${x}px`,
          "--y": `${y}px`,
        } as React.CSSProperties
      }
      aria-label={`Inspect ${worker.label}`}
      aria-pressed={isSelected}
      onMouseEnter={() => onHover(worker.role, x, y)}
      onMouseLeave={() => onHover(null)}
      onClick={handleClick}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(event) => endDrag(event, true)}
      onPointerCancel={(event) => endDrag(event, false)}
    >
      <m.span
        className="stage-mini-body"
        style={{
          rotateY: miniRotateY,
          rotateX: miniRotateX,
          transformPerspective: 650,
        }}
        animate={miniGestureAnimate(
          activeGesture,
          isThinking,
          isSelected,
          isHovered,
          isDragging,
        )}
        transition={
          activeGesture
            ? { duration: 0.72, ease: [0.22, 1, 0.36, 1] }
            : isHovered || isDragging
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
        {(gesture || isHovered) && !isDragging && (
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
          {worker.code && (
            <span className="stage-mini-code">{worker.code}</span>
          )}
          <span className="stage-mini-name">{worker.label}</span>
        </span>
      </m.span>

      {/* What this satellite is working on, where it covers no one else */}
      {liveSpeech && chipSide && !isDragging && (
        <LiveSpeechChip text={liveSpeech} side={chipSide} maxWidth={chipWidth} />
      )}
    </m.button>
  );
});

/**
 * The longest run of whole words from `text` that fits `width` pixels in
 * `source`'s type, without trailing punctuation; a first word too long on
 * its own is cut by character. Measured off-screen, never in the chip.
 */
function fitWords(text: string, width: number, source: HTMLElement): string {
  const style = getComputedStyle(source);
  const probe = document.createElement("span");
  probe.style.cssText =
    "position:absolute;left:-9999px;top:0;visibility:hidden;white-space:pre";
  probe.style.fontFamily = style.fontFamily;
  probe.style.fontSize = style.fontSize;
  probe.style.fontWeight = style.fontWeight;
  probe.style.fontStyle = style.fontStyle;
  probe.style.letterSpacing = style.letterSpacing;
  document.body.append(probe);
  const fits = (candidate: string): boolean => {
    probe.textContent = candidate;
    return probe.getBoundingClientRect().width <= width;
  };

  const words = text.split(" ");
  // Binary search on the word count: `low` words always fit.
  let low = 0;
  let high = words.length;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (fits(words.slice(0, mid).join(" "))) low = mid;
    else high = mid - 1;
  }
  let shown = words.slice(0, low).join(" ");
  if (shown === "") {
    const first = words[0] ?? "";
    let end = first.length;
    while (end > 1 && !fits(first.slice(0, end))) end -= 1;
    shown = first.slice(0, end);
  }
  probe.remove();
  return shown.replace(/[\s,;:.\-–—]+$/, "");
}

/**
 * What a thinking satellite is working on: as many whole words as the chip
 * has room for, then live typing dots. It springs out of the medallion, and
 * each new line fades in over the last.
 */
const LiveSpeechChip = memo(function LiveSpeechChip({
  text,
  side,
  maxWidth,
}: {
  text: string;
  side: SpeechChip["side"];
  maxWidth: number;
}) {
  const textRef = useRef<HTMLSpanElement | null>(null);
  const key = `${maxWidth}\u0000${text}`;
  const [fit, setFit] = useState<{ key: string; shown: string } | null>(null);
  const shown = fit?.key === key ? fit.shown : text;

  // The full line renders first; if it overflows, the words that fit
  // replace it before the browser paints.
  useLayoutEffect(() => {
    const element = textRef.current;
    if (!element || element.scrollWidth <= element.clientWidth) return;
    setFit({ key, shown: fitWords(text, element.clientWidth, element) });
  }, [key, text]);

  return (
    <span
      className={`stage-live-chip stage-live-chip--${side}`}
      style={{ maxWidth }}
      aria-hidden="true"
    >
      <span key={key} ref={textRef} className="stage-live-chip-text">
        {shown}
      </span>
      <span className="thinking-dots">
        <i />
        <i />
        <i />
      </span>
    </span>
  );
});

/**
 * The satellites and their tethers. It owns the drag in progress, so moving
 * one satellite redraws only it and its tether, not the whole stage.
 */
const StageOrbit = memo(function StageOrbit({
  workers,
  layout,
  positions,
  selectedRole,
  hoveredRole,
  isLive,
  autonomous,
  signals,
  receivedByRole,
  storedByRole,
  miniRotateY,
  miniRotateX,
  miniEyeX,
  miniEyeY,
  onSelect,
  onHover,
  onAutonomousGesture,
  onPlace,
}: {
  workers: readonly StageMember[];
  layout: StageLayout;
  /** Box centre per role, in stage pixels. */
  positions: ReadonlyMap<string, StagePoint>;
  selectedRole: string;
  hoveredRole: string | null;
  isLive: boolean;
  autonomous: boolean;
  signals: readonly TetherSignal[];
  receivedByRole: Readonly<Record<string, ActionPulse>>;
  storedByRole: Readonly<Record<string, ActionPulse>>;
  miniRotateY: MotionValue<number>;
  miniRotateX: MotionValue<number>;
  miniEyeX: MotionValue<number>;
  miniEyeY: MotionValue<number>;
  onSelect: (role: string) => void;
  onHover: (role: string | null, x?: number, y?: number) => void;
  onAutonomousGesture: (role: string) => void;
  /** The visitor dropped `role` at this box centre. */
  onPlace: (role: string, point: StagePoint) => void;
}) {
  const [drag, setDrag] = useState<{ role: string; point: StagePoint } | null>(
    null,
  );

  const handleDragMove = useCallback(
    (role: string, x: number, y: number) => {
      setDrag({ role, point: clampToStage({ x, y }, layout) });
    },
    [layout],
  );
  const handleDragEnd = useCallback(
    (role: string, x: number, y: number, commit: boolean) => {
      setDrag(null);
      if (commit) onPlace(role, clampToStage({ x, y }, layout));
    },
    [layout, onPlace],
  );

  const points = workers.map((worker) =>
    drag?.role === worker.role ? drag.point : positions.get(worker.role)!,
  );
  // A tether ends at its satellite's medallion, which sits above the label.
  const medallionLift =
    (layout.labelFont * (LABEL_HEIGHT_EM + LABEL_GAP_EM)) / 2;

  return (
    <>
      {/* Quiet tethers; one brightens for its selected or hovered agent */}
      <svg
        className="stage-tethers"
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {workers.map((worker, index) => {
          const lit =
            selectedRole === worker.role ||
            hoveredRole === worker.role ||
            drag?.role === worker.role ||
            signals.some((signal) => signal.role === worker.role);
          return (
            <line
              key={worker.role}
              className={`stage-tether${lit ? " is-lit" : ""}`}
              style={{ "--mini-accent": worker.accentHex } as React.CSSProperties}
              x1={layout.origin.x}
              y1={layout.origin.y}
              x2={points[index]!.x}
              y2={points[index]!.y - medallionLift}
            />
          );
        })}

        {/* A hand-off travelling from the supervisor to its worker */}
        {signals.map((signal) => {
          const to =
            points[workers.findIndex((worker) => worker.role === signal.role)];
          if (!to) return null;
          return (
            <m.line
              key={signal.seq}
              className="stage-signal"
              x1={layout.origin.x}
              y1={layout.origin.y}
              x2={to.x}
              y2={to.y - medallionLift}
              stroke={accentFor(signal.role)}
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

      <div className="stage-orbit-layer">
        {workers.map((worker, index) => {
          const isThinking = isLive && worker.state === "thinking";
          const chip = isThinking
            ? speechChipPlacement(index, points, layout)
            : null;
          return (
            <MiniSatellite
              key={worker.role}
              worker={worker}
              index={index}
              x={points[index]!.x}
              y={points[index]!.y}
              isSelected={selectedRole === worker.role}
              isHovered={hoveredRole === worker.role}
              isThinking={isThinking}
              isDragging={drag?.role === worker.role}
              liveSpeech={
                chip
                  ? (worker.reasoningPreview?.split(/\r?\n/, 1)[0] || worker.activity)
                      .replace(/\s+/g, " ")
                      .trim()
                  : null
              }
              chipSide={chip?.side ?? null}
              chipWidth={chip?.maxWidth ?? 0}
              received={receivedByRole[worker.role] ?? null}
              stored={storedByRole[worker.role] ?? null}
              autonomous={autonomous}
              miniRotateY={miniRotateY}
              miniRotateX={miniRotateX}
              miniEyeX={miniEyeX}
              miniEyeY={miniEyeY}
              onSelect={onSelect}
              onHover={onHover}
              onAutonomousGesture={onAutonomousGesture}
              onDragMove={handleDragMove}
              onDragEnd={handleDragEnd}
            />
          );
        })}
      </div>
    </>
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
  mode?: StageMode;
  onMove?: (move: WorkMove) => void;
}) {
  const isLive = Boolean(snapshot);
  const members = useMemo(
    () => (snapshot ? buildSnapshotMembers(snapshot) : buildShowcaseMembers()),
    [snapshot],
  );
  const workers = useMemo(
    () =>
      members.filter((m) => m.role !== "supervisor").slice(0, MAX_SATELLITES),
    [members],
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

  // Inline reasoning drawer (live runs only). Its thread stays mounted until
  // the close has finished, and is not fetched before the first open.
  const [thinkingOpen, setThinkingOpen] = useState(false);
  const [drawerHeld, setDrawerHeld] = useState(false);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const characterFrameRef = useRef<HTMLDivElement | null>(null);
  const memoryRef = useRef<HTMLDivElement | null>(null);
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

  const geometry = useStageGeometry(mode, viewportRef, memoryRef);
  const layout = useMemo(
    () => layoutStage(geometry ?? NOMINAL_STAGE[mode], workers.length),
    [geometry, mode, workers.length],
  );
  const placement = useStoredPlacement(mode);
  // Satellites the visitor left alone keep their slots, which never overlap;
  // each dropped one then settles on the free spot nearest where it was left,
  // so a drop or a smaller stage never stacks one satellite on another.
  const positions = useMemo(() => {
    const byRole = new Map<string, StagePoint>();
    workers.forEach((worker, index) => {
      if (!placement[worker.role]) byRole.set(worker.role, layout.slots[index]!);
    });
    workers.forEach((worker, index) => {
      const moved = placement[worker.role];
      if (!moved) return;
      const dropped = { x: moved.x * layout.width, y: moved.y * layout.height };
      byRole.set(
        worker.role,
        settleOnStage(dropped, [...byRole.values()], layout) ??
          layout.slots[index]!,
      );
    });
    return byRole;
  }, [workers, placement, layout]);
  const hasMoved = workers.some((worker) => placement[worker.role]);
  const stageRef = useRef({ layout, positions });
  useEffect(() => {
    stageRef.current = { layout, positions };
  }, [layout, positions]);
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

  const characterX = useTransform(smoothX, [-1, 1], [-8, 8]);
  const characterY = useTransform(smoothY, [-1, 1], [-5, 5]);
  const characterRotateY = useTransform(smoothGazeX, [-1, 1], [-13, 13]);
  const characterRotateX = useTransform(smoothGazeY, [-1, 1], [7, -7]);
  const characterRotateZ = useTransform(smoothX, [-1, 1], [-2.5, 2.5]);

  const miniRotateY = useTransform(smoothGazeX, [-1, 1], [-14, 14]);
  const miniRotateX = useTransform(smoothGazeY, [-1, 1], [9, -9]);

  const leadEyeX = useTransform(smoothGazeX, [-1, 1], [-9.2, 9.2]);
  const leadEyeY = useTransform(smoothGazeY, [-1, 1], [-3.4, 4.4]);

  const miniEyeX = useTransform(smoothGazeX, [-1, 1], [-3.1, 3.1]);
  const miniEyeY = useTransform(smoothGazeY, [-1, 1], [-1.7, 2.0]);

  /** Turns the supervisor toward a point on stage, `strength` of the way. */
  const glanceAt = useCallback(
    (x: number, y: number, strength: number) => {
      const { layout: stage } = stageRef.current;
      const eyeLine = stage.portrait.top + stage.portrait.height * 0.2;
      const gx = (x < stage.origin.x ? -1 : 1) * strength;
      const gy = clamp(
        (y - eyeLine) / (stage.height * 0.34),
        -0.72 * strength,
        0.83 * strength,
      );
      gazeNormX.set(gx);
      gazeNormY.set(gy);
      return { gx, gy };
    },
    [gazeNormX, gazeNormY],
  );

  /** A deliberate glance: the supervisor's body leans with her eyes. */
  const glanceAtPosition = useCallback(
    (x: number, y: number) => {
      const { gx, gy } = glanceAt(x, y, 0.9);
      pointerX.set(gx * 0.65);
      pointerY.set(gy * 0.55);
    },
    [glanceAt, pointerX, pointerY],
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
      const pos = stageRef.current.positions.get(role);
      if (!pos || Date.now() - lastPointerMoveRef.current <= 2400) return;
      glanceAt(pos.x, pos.y, 0.78);
    },
    [glanceAt],
  );

  const handleSatelliteHover = useCallback(
    (role: string | null, x?: number, y?: number) => {
      setHoveredRole(role);
      if (role && x !== undefined && y !== undefined) {
        glanceAtPosition(x, y);
      }
    },
    [glanceAtPosition],
  );

  const openThinking = useCallback(() => {
    setDrawerHeld(true);
    setThinkingOpen(true);
  }, []);

  const closeThinking = useCallback(() => setThinkingOpen(false), []);

  const releaseDrawer = useCallback((open: boolean) => {
    if (!open) setDrawerHeld(false);
  }, []);

  const selectRole = useCallback(
    (role: string) => {
      setSelectedRole(role);
      if (isLive) openThinking();
      gestureSeqRef.current += 1;
      const seq = gestureSeqRef.current;

      if (role === "supervisor") {
        const kind =
          LEAD_GESTURES[leadClickCycleRef.current % LEAD_GESTURES.length]!;
        leadClickCycleRef.current += 1;
        gazeNormX.set(0);
        gazeNormY.set(0);
        setLeadGesture({ kind, seq });
        later(920, () =>
          setLeadGesture((cur) => (cur?.seq === seq ? null : cur)),
        );
      } else {
        const pos = stageRef.current.positions.get(role);
        if (pos) glanceAtPosition(pos.x, pos.y);
        setLeadGesture({ kind: "nod", seq });
        later(880, () =>
          setLeadGesture((cur) => (cur?.seq === seq ? null : cur)),
        );
      }
    },
    [gazeNormX, gazeNormY, glanceAtPosition, isLive, later, openThinking],
  );

  const handlePlace = useCallback(
    (role: string, point: StagePoint) => {
      const { layout: stage } = stageRef.current;
      writePlacement(mode, {
        ...parsePlacement(readPlacement(mode)),
        [role]: {
          x: Math.round((point.x / stage.width) * 1e4) / 1e4,
          y: Math.round((point.y / stage.height) * 1e4) / 1e4,
        },
      });
    },
    [mode],
  );

  const resetLayout = useCallback(() => {
    writePlacement(mode, NO_PLACEMENT);
  }, [mode]);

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

  const noReasoning = (
    <p className="micro stage-thinking-empty">
      {activeMember.activity} No provider reasoning trace has been recorded yet
      for {activeMember.label}.
    </p>
  );

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <section
          className={`researcher-stage${mode === "hero" ? " researcher-stage--hero" : " researcher-stage--live"}`}
          aria-label="Interactive research team"
        >
          <div
            className="researcher-stage-viewport"
            ref={viewportRef}
            data-ready={geometry ? "" : undefined}
            data-labels={layout.labelFont > 0 ? undefined : "off"}
            style={
              {
                "--sat-w": `${layout.box.width}px`,
                "--sat-h": `${layout.box.height}px`,
                "--sat-medallion": `${layout.medallion}px`,
                "--sat-font": `${layout.labelFont}px`,
                // Set once measured; until then the stylesheet's estimate holds.
                ...(geometry && {
                  "--portrait-w": `${layout.portrait.width}px`,
                  "--portrait-h": `${layout.portrait.height}px`,
                }),
              } as React.CSSProperties
            }
          >
            {/* Shared memory (run view): rises when an agent commits records */}
            {mode === "live" && (
              <div
                className={`stage-memory${memoryPulse ? " is-receiving" : ""}`}
                ref={memoryRef}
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

            <StageOrbit
              workers={workers}
              layout={layout}
              positions={positions}
              selectedRole={selectedRole}
              hoveredRole={hoveredRole}
              isLive={isLive}
              autonomous={mode === "hero"}
              signals={signals}
              receivedByRole={receivedByRole}
              storedByRole={storedByRole}
              miniRotateY={miniRotateY}
              miniRotateX={miniRotateX}
              miniEyeX={miniEyeX}
              miniEyeY={miniEyeY}
              onSelect={selectRole}
              onHover={handleSatelliteHover}
              onAutonomousGesture={handleSatelliteAutonomousGesture}
              onPlace={handlePlace}
            />

            {/* The Supervisor (00): a fixed box; only the figure in it moves */}
            <m.button
              type="button"
              className="stage-character-hit"
              aria-label="Focus Supervisor"
              onMouseEnter={() => setHoveredRole("supervisor")}
              onMouseLeave={() =>
                setHoveredRole((cur) => (cur === "supervisor" ? null : cur))
              }
              onClick={() => selectRole("supervisor")}
            >
              <div className="stage-character-frame" ref={characterFrameRef}>
                <m.div
                  className="stage-character-parallax"
                  style={{
                    x: characterX,
                    y: characterY,
                    rotateY: characterRotateY,
                    rotateX: characterRotateX,
                    rotateZ: characterRotateZ,
                    transformPerspective: 900,
                  }}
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
                    {/* Pre-sized static WebPs: no optimizer round trip on
                        first paint, and the browser picks the width. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      className="stage-character-img"
                      src="/images/supervisor-00-480.webp"
                      srcSet={PORTRAIT_SRC_SET}
                      sizes={PORTRAIT_SIZES[mode]}
                      width={615}
                      height={1006}
                      alt="URUKAI Principal Researcher"
                      loading="eager"
                      fetchPriority={mode === "hero" ? "high" : "auto"}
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
                  </m.div>
                </m.div>
              </div>
            </m.button>
          </div>

          {/* The selected member: who it is and what it last did */}
          <div className="stage-response-pill" role="status" aria-live="polite">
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

            {(isLive || hasMoved) && (
              <div className="stage-response-actions">
                {hasMoved && (
                  <Button variant="outline" size="xs" onClick={resetLayout}>
                    Reset layout
                  </Button>
                )}
                {isLive && (
                  <Button
                    variant={thinkingOpen ? "outline" : "primary"}
                    size="xs"
                    {...disclosureProps(THINKING_DRAWER_ID, thinkingOpen)}
                    onClick={thinkingOpen ? closeThinking : openThinking}
                  >
                    {thinkingOpen ? "Hide thinking" : "Thinking"}
                  </Button>
                )}
              </div>
            )}
          </div>

          {/* Inline thinking drawer: the selected agent's reasoning thread */}
          {isLive && snapshot && (
            <Collapse
              id={THINKING_DRAWER_ID}
              open={thinkingOpen}
              className="stage-thinking-collapse"
              onSettled={releaseDrawer}
            >
              {drawerHeld && (
                <div
                  className="stage-thinking-drawer"
                  role="region"
                  aria-label={`${activeMember.label} thinking`}
                >
                  <div className="stage-thinking-head">
                    <div className="stage-thinking-title">
                      <span className="stage-role-code">
                        {activeMember.code}
                      </span>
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
                        onClick={closeThinking}
                        aria-label="Close thinking panel"
                      >
                        Close
                      </Button>
                    </div>
                  </div>

                  {activeMember.linkedTaskId ? (
                    <ReasoningThread
                      runId={snapshot.run.id}
                      taskId={activeMember.linkedTaskId}
                      role={activeMember.role}
                      pageSize={1}
                      compact
                      revision={activeMember.reasoningPreview ?? ""}
                      fallback={noReasoning}
                    />
                  ) : (
                    noReasoning
                  )}
                </div>
              )}
            </Collapse>
          )}
        </section>
      </MotionConfig>
    </LazyMotion>
  );
}
