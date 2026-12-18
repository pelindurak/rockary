import { describe, expect, it } from "vitest";
import { shrinkWith } from "../lib/shrink-client";

// Fake encoder: file size grows with the side and the quality.
const fake = (calls: Array<[number, number]> = []) => async (side: number, quality: number) => {
  calls.push([side, quality]);
  return new Blob([new Uint8Array(Math.round(side * side * quality * 0.6))]);
};

describe("shrinkWith", () => {
  it("keeps the first try when it already fits", async () => {
    const calls: Array<[number, number]> = [];
    const blob = await shrinkWith(fake(calls), 10_000_000, 1600);
    expect(calls).toEqual([[1600, 0.85]]);
    expect(blob.size).toBeLessThanOrEqual(10_000_000);
  });

  it("lowers quality first, then size, until it fits", async () => {
    const calls: Array<[number, number]> = [];
    const blob = await shrinkWith(fake(calls), 800 * 1024, 1600);
    expect(blob.size).toBeLessThanOrEqual(800 * 1024);
    expect(calls[1]).toEqual([1600, 0.75]);
    expect(calls.some(([side]) => side < 1600)).toBe(true);
  });

  it("returns the smallest try when nothing fits", async () => {
    const blob = await shrinkWith(fake(), 1, 1600);
    expect(blob.size).toBeGreaterThan(1);
  });

  it("throws when the encoder fails", async () => {
    await expect(shrinkWith(async () => null)).rejects.toThrow();
  });
});
