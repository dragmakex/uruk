/**
 * The Urukai lab roster: stable role metadata and the original researcher
 * each role is drawn as. The portraits are hand-built SVG sprites in
 * `public/images/crew/` — three 400×460 panes per file (hair | coat | face)
 * layered at the same position by `components/Portrait.tsx`, with the visor
 * glow overlaid through `visor`, the head transform the panes expect.
 *
 * A run is a loop, not a pipeline; this is who does what in it. Iris and
 * Forge are optional workers that only join a run when their permission is
 * granted.
 */

export interface CrewMember {
  /** Stable role id used by the engine and the records. */
  role: string;
  /** Two-digit lab code printed on the badge. */
  code: string;
  /** The researcher's name. */
  name: string;
  /** The role's label as the UI spells it. */
  label: string;
  /** What the role does, as a recorded fact — never an execution order. */
  description: string;
  /** Accent colour for badges, tethers and highlights. */
  accent: string;
  sprite: string;
  /** Head transform shared by the sprite panes; the visor draws inside it. */
  visor: string;
  featured?: boolean;
}

function member(
  role: string,
  code: string,
  name: string,
  label: string,
  description: string,
  accent: string,
  tilt: number,
  width = 1,
  height = 1,
  featured = false,
): CrewMember {
  return {
    role,
    code,
    name,
    label,
    description,
    accent,
    sprite: `/images/crew/${name === "Dr. Vega" ? "vega" : name.toLowerCase()}.svg`,
    visor: `rotate(${tilt} 200 245) translate(200 190) scale(${width} ${height}) translate(-200 -190)`,
    featured,
  };
}

export const SUPERVISOR = member(
  "supervisor",
  "00",
  "Dr. Vega",
  "Supervisor",
  "Plans research, allocates work and checks stopping conditions",
  "#849cea",
  -6,
  1,
  1,
  true,
);

/** The Supervisor plus the six specialists every run runs with. */
export const CREW: readonly CrewMember[] = [
  SUPERVISOR,
  member(
    "generation",
    "01",
    "Edison",
    "Generation",
    "Drafts literature-grounded ideas, alone or through simulated debate",
    "#de7e48",
    4,
    0.97,
    1.02,
  ),
  member(
    "reflection",
    "02",
    "Lilith",
    "Reflection",
    "Reviews each idea, from a quick screen to deep verification",
    "#a58be0",
    6,
    1.07,
    1.03,
  ),
  member(
    "ranking",
    "03",
    "Atlas",
    "Ranking",
    "Compares ideas in pairs and keeps an Elo ranking",
    "#e36e63",
    -4,
    1.08,
  ),
  member(
    "proximity",
    "04",
    "Pythagoras",
    "Proximity",
    "Groups related ideas and flags duplicates",
    "#41b9ad",
    3,
    0.98,
    0.97,
  ),
  member(
    "evolution",
    "05",
    "York",
    "Evolution",
    "Refines reviewed ideas into new, linked candidates",
    "#f3ab51",
    -6,
    1.03,
    1.02,
  ),
  member(
    "meta_review",
    "06",
    "Shaka",
    "Meta-review",
    "Summarises recurring critiques and writes the final overview",
    "#498cd6",
    4,
    0.97,
    1.04,
  ),
];

/** The six specialists, in lab order 01–06. */
export const SPECIALISTS: readonly CrewMember[] = CREW.slice(1);

/** Optional workers: present in the art, absent from a run unless granted. */
export const OPTIONAL_WORKERS: readonly CrewMember[] = [
  member("search", "07", "Iris", "Search", "Finds and acquires literature", "#d26895", 5, 1.02, 0.97),
  member("tool", "08", "Forge", "Tool", "Runs permitted computational checks", "#91b0d5", 1, 1.08, 0.97),
];

export function crewFor(role: string): CrewMember | undefined {
  return [...CREW, ...OPTIONAL_WORKERS].find((m) => m.role === role);
}
