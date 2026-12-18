// Scoring rules: ROCK-SCORING-RULES.md (weights and damage cap). Pure functions, no I/O.

export type Medal = "diamond" | "gold" | "silver" | "bronze" | "bad_rock";
export type Damage = "none" | "minor" | "major";

export interface Scores {
  color: number;
  shape: number;
  texture: number;
  pattern: number;
}

/** Category weights from ROCK-SCORING-RULES.md. They add up to 1. */
export const WEIGHTS = { color: 0.3, shape: 0.25, texture: 0.25, pattern: 0.2 } as const;

/** Highest final score for a broken rock (rule G1). */
export const DAMAGE_CAP: Record<Damage, number> = { none: 10, minor: 6, major: 4 };

export function round1(value: number): number {
  // Small epsilon so 8.25 rounds to 8.3 despite binary floating point.
  return Math.round(value * 10 + 1e-9) / 10;
}

export function clamp10(value: number): number {
  return Math.min(10, Math.max(0, value));
}

export function medalFor(overall: number): Medal {
  if (overall >= 9.6) return "diamond";
  if (overall >= 8.0) return "gold";
  if (overall >= 6.5) return "silver";
  if (overall >= 5.0) return "bronze";
  return "bad_rock";
}

export function score(input: { color: number; shape: number; texture: number; pattern: number; damage: Damage }): {
  scores: Scores;
  overall: number;
  medal: Medal;
} {
  const scores: Scores = {
    color: round1(clamp10(input.color)),
    shape: round1(clamp10(input.shape)),
    texture: round1(clamp10(input.texture)),
    pattern: round1(clamp10(input.pattern)),
  };
  const weighted =
    WEIGHTS.color * scores.color + WEIGHTS.shape * scores.shape + WEIGHTS.texture * scores.texture + WEIGHTS.pattern * scores.pattern;
  // The cap is applied after the weighted average and can only lower the score.
  const overall = round1(Math.min(weighted, DAMAGE_CAP[input.damage]));
  return { scores, overall, medal: medalFor(overall) };
}
