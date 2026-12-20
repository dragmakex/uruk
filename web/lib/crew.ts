/**
 * The Urukai research team, in lab order. Original roster names and stable
 * two-digit codes; portraits are optimized 3:2 images supplied at
 * `public/scientists/<name>.webp` (never edited by the site itself).
 *
 * Captions carry a name and a role only. Iris (Search) and Forge (Tools)
 * are optional specialists; Forge is a tools specialist, not an executable.
 */

export interface CrewMember {
  /** Stable role id used by the engine and the records. */
  role: string;
  /** Two-digit lab code shown on the picker. */
  code: string;
  /** The researcher's name. */
  name: string;
  /** The role's label as the UI spells it. */
  label: string;
  /** Portrait image served from `public/scientists/`. */
  image: string;
}

function member(
  role: string,
  code: string,
  name: string,
  label: string,
  image: string,
): CrewMember {
  return { role, code, name, label, image: `/scientists/${image}.webp` };
}

/** The whole team, Vega first. */
export const ROSTER: readonly CrewMember[] = [
  member("supervisor", "00", "Dr. Vega", "Head Scientist", "vega"),
  member("generation", "01", "Edison", "Generation", "edison"),
  member("reflection", "02", "Lilith", "Reflection", "lilith"),
  member("ranking", "03", "Atlas", "Ranking", "atlas"),
  member("proximity", "04", "Pythagoras", "Proximity", "pythagoras"),
  member("evolution", "05", "York", "Evolution", "york"),
  member("meta_review", "06", "Shaka", "Meta-review", "shaka"),
  member("search", "07", "Iris", "Search", "iris"),
  member("tool", "08", "Forge", "Tools", "forge"),
];

/** The team lead; the literal above guarantees position zero. */
export const HEAD_SCIENTIST: CrewMember = ROSTER[0]!;