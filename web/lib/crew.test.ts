import { expect, it } from "vitest";
import { specialists } from "./crew";
it("presents only the six core roles with distinct captions", () => {
  expect(specialists.map((s) => s.name)).toEqual([
    "Generation",
    "Reflection",
    "Ranking",
    "Proximity",
    "Evolution",
    "Meta-review",
  ]);
  expect(new Set(specialists.map((s) => s.line)).size).toBe(6);
});
