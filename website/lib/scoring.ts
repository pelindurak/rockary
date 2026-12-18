// Scoring rules: shared spec section 4. Pure functions, no I/O.

export type Medal = "diamond" | "gold" | "silver" | "bronze" | "bad_rock";

export interface Scores {
  shape: number;
  color: number;
  size: number;
  pattern: number;
}

export function round1(value: number): number {
  // Small epsilon so 8.25 rounds to 8.3 despite binary floating point.
  return Math.round(value * 10 + 1e-9) / 10;
}

export function clamp10(value: number): number {
  return Math.min(10, Math.max(0, value));
}

export function sizeScore(sizeCm: number | null): number {
  if (sizeCm === null) return 6.0;
  let score: number;
  if (sizeCm < 4) score = 2 + ((sizeCm - 1) * 8) / 3;
  else if (sizeCm <= 10) score = 10;
  else score = 10 - ((sizeCm - 10) * 8) / 30;
  return round1(clamp10(score));
}

export function medalFor(overall: number): Medal {
  if (overall >= 9.6) return "diamond";
  if (overall >= 8.0) return "gold";
  if (overall >= 6.5) return "silver";
  if (overall >= 5.0) return "bronze";
  return "bad_rock";
}

export function score(input: { shape: number; color: number; pattern: number; sizeCm: number | null }): {
  scores: Scores;
  overall: number;
  medal: Medal;
} {
  const scores: Scores = {
    shape: round1(clamp10(input.shape)),
    color: round1(clamp10(input.color)),
    size: sizeScore(input.sizeCm),
    pattern: round1(clamp10(input.pattern)),
  };
  const overall = round1((scores.shape + scores.color + scores.size + scores.pattern) / 4);
  return { scores, overall, medal: medalFor(overall) };
}
