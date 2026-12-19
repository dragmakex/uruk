import { describe, expect, it } from "vitest";
import { CREW, OPTIONAL_WORKERS, SPECIALISTS, SUPERVISOR, crewFor } from "./crew";

describe("the lab roster", () => {
  it("runs the Supervisor with exactly six specialists", () => {
    expect(CREW).toHaveLength(7);
    expect(CREW[0]).toBe(SUPERVISOR);
    expect(SPECIALISTS).toHaveLength(6);
    expect(CREW.slice(1)).toEqual([...SPECIALISTS]);
  });

  it("numbers the roster 00–06 in lab order", () => {
    expect(CREW.map((member) => member.code)).toEqual([
      "00", "01", "02", "03", "04", "05", "06",
    ]);
    expect(SUPERVISOR.role).toBe("supervisor");
    expect(SPECIALISTS.map((member) => member.role)).toEqual([
      "generation",
      "reflection",
      "ranking",
      "proximity",
      "evolution",
      "meta_review",
    ]);
  });

  it("describes every role in a recorded-fact sentence", () => {
    for (const member of CREW) {
      expect(member.description.length).toBeGreaterThan(20);
      expect(member.description).not.toMatch(/\b(will|going to|soon)\b/i);
    }
  });

  it("keeps the optional workers apart from the standing crew", () => {
    expect(OPTIONAL_WORKERS.map((member) => member.code)).toEqual(["07", "08"]);
    expect(OPTIONAL_WORKERS.map((member) => member.role)).toEqual(["search", "tool"]);
    for (const optional of OPTIONAL_WORKERS) {
      expect(CREW).not.toContain(optional);
    }
  });

  it("resolves any role — standing or optional — to its researcher", () => {
    expect(crewFor("ranking")?.name).toBe("Atlas");
    expect(crewFor("tool")?.name).toBe("Forge");
    expect(crewFor("nonexistent")).toBeUndefined();
  });

  it("points every sprite at an existing crew drawing", () => {
    for (const member of [...CREW, ...OPTIONAL_WORKERS]) {
      expect(member.sprite).toMatch(/^\/images\/crew\/[a-z]+\.svg$/);
      expect(member.visor).toMatch(/^rotate\(/);
    }
  });
});
