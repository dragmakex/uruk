import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function dimensions(name: string): { width: number; height: number } {
  const bytes = readFileSync(resolve(process.cwd(), "public", "guide", name));
  if (bytes.subarray(0, 4).toString("hex") === "89504e47") {
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  expect(bytes.subarray(0, 2).toString("hex")).toBe("ffd8");
  let offset = 2;
  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) break;
    const marker = bytes[offset + 1]!;
    const size = bytes.readUInt16BE(offset + 2);
    if ([0xc0, 0xc1, 0xc2].includes(marker)) {
      return { width: bytes.readUInt16BE(offset + 7), height: bytes.readUInt16BE(offset + 5) };
    }
    offset += 2 + size;
  }
  throw new Error("JPEG dimensions were not found");
}

describe("Guide source images", () => {
  it("ships the complete architecture and Elo evaluation assets at their source dimensions", () => {
    expect(dimensions("co-scientist-architecture.png")).toEqual({ width: 1415, height: 2048 });
    expect(dimensions("co-scientist-elo-evaluation.jpg")).toEqual({ width: 1322, height: 856 });
  });
});
