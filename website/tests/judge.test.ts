import { describe, expect, it } from "vitest";
import { DEFAULT_HINT, JUDGE_PROMPT, RULES_TEXT, cleanHint, parseVerdict } from "../lib/judge";

describe("parseVerdict", () => {
  it("reads a good rock, even inside a code fence", () => {
    const v = parseVerdict(
      '```json\n{"reject_code": null, "color": "8", "shape": 9.1, "texture": 8.4, "pattern": 7.6, "damage": "none", "rock_box": {"x": 0.2, "y": 0.3, "w": 0.4, "h": 0.3}, "reason": "Rich colors, but a chipped edge.", "comment_hint": "Rock from beach. Me find."}\n```',
    );
    expect(v).toEqual({
      kind: "rock",
      color: 8,
      shape: 9.1,
      texture: 8.4,
      pattern: 7.6,
      damage: "none",
      rockBox: { x: 0.2, y: 0.3, w: 0.4, h: 0.3 },
      commentHint: "Rock from beach. Me find.",
      reason: "Rich colors, but a chipped edge.",
    });
  });

  it("passes known reject codes and maps unknown ones to other", () => {
    expect(parseVerdict('{"reject_code": "not_rock"}')).toEqual({ kind: "rejected", code: "not_rock" });
    expect(parseVerdict('{"reject_code": "too_shiny"}')).toEqual({ kind: "rejected", code: "other" });
  });

  it("rejects junk as other", () => {
    expect(parseVerdict("I cannot help with that.")).toEqual({ kind: "rejected", code: "other" });
    expect(parseVerdict('{"shape": 5}')).toEqual({ kind: "rejected", code: "other" });
  });

  it("drops a bad rock box", () => {
    const v = parseVerdict('{"reject_code": null, "color": 5, "shape": 5, "texture": 5, "pattern": 5, "rock_box": {"x": 2, "y": 0, "w": 1, "h": 1}}');
    expect(v).toMatchObject({ kind: "rock", rockBox: null, commentHint: DEFAULT_HINT });
  });

  it("needs all four category scores", () => {
    expect(parseVerdict('{"reject_code": null, "color": 5, "shape": 5, "pattern": 5}')).toEqual({ kind: "rejected", code: "other" });
  });

  it("reads the damage level and treats anything unclear as none", () => {
    const base = '"reject_code": null, "color": 5, "shape": 5, "texture": 5, "pattern": 5';
    expect(parseVerdict(`{${base}, "damage": "Minor"}`)).toMatchObject({ damage: "minor" });
    expect(parseVerdict(`{${base}, "damage": "major"}`)).toMatchObject({ damage: "major" });
    expect(parseVerdict(`{${base}, "damage": "severe"}`)).toMatchObject({ damage: "none" });
    expect(parseVerdict(`{${base}}`)).toMatchObject({ damage: "none" });
  });
});

describe("cleanHint", () => {
  it("keeps hints within the comment rules", () => {
    expect(cleanHint("Rock from beach. Me find.")).toBe("Rock from beach. Me find.");
    expect(cleanHint("Me find rock near big blue river today")).toBe("Me find rock near big");
    expect(cleanHint("Visit http://x.y @me")).toBe("Visit httpx.y me");
    expect(cleanHint("")).toBe(DEFAULT_HINT);
    expect(cleanHint(42)).toBe(DEFAULT_HINT);
  });
});

describe("JUDGE_PROMPT", () => {
  it("contains the full scoring rules file", () => {
    expect(RULES_TEXT).toContain("# Rock Scoring Rules");
    expect(JUDGE_PROMPT).toContain(RULES_TEXT);
  });

  it("asks for the four categories and damage, not size", () => {
    for (const key of ['"color"', '"shape"', '"texture"', '"pattern"', '"damage"']) expect(JUDGE_PROMPT).toContain(key);
    expect(JUDGE_PROMPT).not.toContain("size_cm");
  });

  it("names the weights and the damage caps that the code applies", () => {
    expect(JUDGE_PROMPT).toContain("0.30 × Colour");
    expect(JUDGE_PROMPT).toContain("Maximum final score");
  });
});
