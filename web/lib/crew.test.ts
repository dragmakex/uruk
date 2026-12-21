import { expect, it } from "vitest";
import { specialists } from "./crew";
it("has a distinct position for every specialist on both layouts", () => {
  expect(new Set(specialists.map((s) => `${s.x},${s.y}`)).size).toBe(8);
  expect(new Set(specialists.map((s) => `${s.mx},${s.my}`)).size).toBe(8);
});
