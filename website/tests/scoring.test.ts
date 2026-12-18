import { describe, expect, it } from "vitest";
import { medalFor, score, sizeScore } from "../lib/scoring";

describe("sizeScore", () => {
  it("follows the size table", () => {
    expect(sizeScore(null)).toBe(6.0);
    expect(sizeScore(1)).toBe(2.0);
    expect(sizeScore(2.5)).toBe(6.0);
    expect(sizeScore(4)).toBe(10);
    expect(sizeScore(7)).toBe(10);
    expect(sizeScore(10)).toBe(10);
    expect(sizeScore(25)).toBe(6.0);
    expect(sizeScore(40)).toBe(2.0);
    expect(sizeScore(100)).toBe(0);
    expect(sizeScore(0.1)).toBe(0);
  });
});

describe("medalFor", () => {
  it("uses the medal levels", () => {
    expect(medalFor(10)).toBe("diamond");
    expect(medalFor(9.6)).toBe("diamond");
    expect(medalFor(9.5)).toBe("gold");
    expect(medalFor(8.0)).toBe("gold");
    expect(medalFor(7.9)).toBe("silver");
    expect(medalFor(6.5)).toBe("silver");
    expect(medalFor(6.4)).toBe("bronze");
    expect(medalFor(5.0)).toBe("bronze");
    expect(medalFor(4.9)).toBe("bad_rock");
  });
});

describe("score", () => {
  it("averages the four rounded scores", () => {
    const r = score({ shape: 9.1, color: 8.0, pattern: 7.6, sizeCm: 6.5 });
    expect(r.scores).toEqual({ shape: 9.1, color: 8.0, size: 10, pattern: 7.6 });
    expect(r.overall).toBe(8.7);
    expect(r.medal).toBe("gold");
  });

  it("clamps out-of-range AI values", () => {
    const r = score({ shape: 14, color: -2, pattern: 5.55, sizeCm: null });
    expect(r.scores).toEqual({ shape: 10, color: 0, size: 6, pattern: 5.6 });
  });
});
