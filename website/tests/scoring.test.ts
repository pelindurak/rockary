import { describe, expect, it } from "vitest";
import { DAMAGE_CAP, WEIGHTS, medalFor, score } from "../lib/scoring";

describe("medalFor", () => {
  it("follows the medal thresholds", () => {
    expect(medalFor(9.6)).toBe("diamond");
    expect(medalFor(9.5)).toBe("gold");
    expect(medalFor(8.0)).toBe("gold");
    expect(medalFor(7.9)).toBe("silver");
    expect(medalFor(6.5)).toBe("silver");
    expect(medalFor(6.4)).toBe("bronze");
    expect(medalFor(5.0)).toBe("bronze");
    expect(medalFor(4.9)).toBe("bad_rock");
    expect(medalFor(0)).toBe("bad_rock");
  });
});

describe("score", () => {
  it("weights the four categories 30/25/25/20", () => {
    expect(Object.values(WEIGHTS).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    // The worked example in ROCK-SCORING-RULES.md: 2.4 + 1.5 + 1.75 + 1.0 = 6.65 -> 6.7
    const r = score({ color: 8, shape: 6, texture: 7, pattern: 5, damage: "none" });
    expect(r.scores).toEqual({ color: 8, shape: 6, texture: 7, pattern: 5 });
    expect(r.overall).toBe(6.7);
    expect(r.medal).toBe("silver");
  });

  it("clamps out-of-range AI values", () => {
    const r = score({ color: -2, shape: 14, texture: 5.55, pattern: 5.55, damage: "none" });
    expect(r.scores).toEqual({ color: 0, shape: 10, texture: 5.6, pattern: 5.6 });
  });

  it("caps a minor-damage rock at 6 and a major-damage rock at 4", () => {
    const great = { color: 9, shape: 9, texture: 9, pattern: 9 };
    expect(score({ ...great, damage: "none" }).overall).toBe(9);
    expect(score({ ...great, damage: "minor" }).overall).toBe(DAMAGE_CAP.minor);
    expect(score({ ...great, damage: "major" })).toMatchObject({ overall: 4, medal: "bad_rock" });
  });

  it("never lets a cap raise a low score", () => {
    expect(score({ color: 2, shape: 2, texture: 2, pattern: 2, damage: "minor" }).overall).toBe(2);
  });
});

// Calibration anchors from ROCK-SCORING-RULES.md. The category scores are what a judge should plausibly give
// for each example; the test checks the weights and cap put the final score in the documented range.
describe("calibration examples", () => {
  const cases: [string, Parameters<typeof score>[0], number, number][] = [
    ["polished round vivid agate, banded", { color: 9.5, shape: 9.5, texture: 10, pattern: 9.5, damage: "none" }, 9, 10],
    ["glossy blue stone with sparkle, smooth, round", { color: 9, shape: 8.5, texture: 9, pattern: 6, damage: "none" }, 8, 9],
    ["smooth grey pebble with clear pattern", { color: 4, shape: 8, texture: 8, pattern: 8, damage: "none" }, 6, 8],
    ["plain smooth tan river pebble", { color: 3.5, shape: 7, texture: 6, pattern: 3, damage: "none" }, 4, 5],
    ["round pitted brown ball", { color: 3, shape: 6, texture: 3, pattern: 3, damage: "none" }, 3, 4],
    ["raw jagged chunk with rust streaks", { color: 5, shape: 2, texture: 2, pattern: 3, damage: "none" }, 2, 4],
    ["grey angular gravel-like lump", { color: 2, shape: 1.5, texture: 1.5, pattern: 2, damage: "none" }, 1, 2],
    ["crumbly cracked moss-covered rock", { color: 1.5, shape: 1.5, texture: 1, pattern: 1.5, damage: "major" }, 0, 2],
  ];
  for (const [name, input, low, high] of cases) {
    it(name, () => {
      const { overall } = score(input);
      expect(overall).toBeGreaterThanOrEqual(low);
      expect(overall).toBeLessThanOrEqual(high);
    });
  }
});
