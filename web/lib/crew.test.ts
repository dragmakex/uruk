import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HEAD_SCIENTIST, ROSTER } from "./crew";

describe("the research team roster", () => {
  it("leads with Dr. Vega as Head Scientist and keeps the original names in lab order", () => {
    expect(HEAD_SCIENTIST).toMatchObject({
      code: "00",
      name: "Dr. Vega",
      label: "Head Scientist",
    });
    expect(ROSTER.map((member) => member.name)).toEqual([
      "Dr. Vega",
      "Edison",
      "Lilith",
      "Atlas",
      "Pythagoras",
      "York",
      "Shaka",
      "Iris",
      "Forge",
    ]);
  });

  it("carries stable two-digit codes and a unique optimized portrait per member", () => {
    expect(ROSTER.map((member) => member.code)).toEqual([
      "00",
      "01",
      "02",
      "03",
      "04",
      "05",
      "06",
      "07",
      "08",
    ]);
    const images = new Set(ROSTER.map((member) => member.image));
    expect(images.size).toBe(ROSTER.length);
    for (const member of ROSTER) {
      expect(existsSync(`public${member.image}`)).toBe(true);
      expect(member.image).toMatch(/^\/scientists\/[a-z]+\.webp$/);
    }
  });

  it("lists Forge as the tools specialist, never as an executable", () => {
    const forge = ROSTER.find((member) => member.name === "Forge");
    expect(forge?.label).toBe("Tools");
    expect(forge?.role).toBe("tool");
  });
});