import { describe, expect, it } from "vitest";
import { DEFAULT_HINT, cleanHint, parseVerdict } from "../lib/judge";

describe("parseVerdict", () => {
  it("reads a good rock, even inside a code fence", () => {
    const v = parseVerdict(
      '```json\n{"reject_code": null, "shape": 9.1, "color": "8", "pattern": 7.6, "size_cm": 6.5, "rock_box": {"x": 0.2, "y": 0.3, "w": 0.4, "h": 0.3}, "comment_hint": "Rock from beach. Me find."}\n```',
    );
    expect(v).toEqual({
      kind: "rock",
      shape: 9.1,
      color: 8,
      pattern: 7.6,
      sizeCm: 6.5,
      rockBox: { x: 0.2, y: 0.3, w: 0.4, h: 0.3 },
      commentHint: "Rock from beach. Me find.",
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

  it("drops a bad rock box and a non-positive size", () => {
    const v = parseVerdict('{"reject_code": null, "shape": 5, "color": 5, "pattern": 5, "size_cm": 0, "rock_box": {"x": 2, "y": 0, "w": 1, "h": 1}}');
    expect(v).toMatchObject({ kind: "rock", sizeCm: null, rockBox: null, commentHint: DEFAULT_HINT });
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
