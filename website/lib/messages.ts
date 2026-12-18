// Exact user-facing texts: shared spec sections 5 and 6.

export const REJECT_CODES = ["not_rock", "unsafe", "face_visible", "too_blurry", "too_dark", "many_rocks"] as const;
export type RejectCode = (typeof REJECT_CODES)[number] | "other";

export const REJECT_MESSAGES: Record<RejectCode, string> = {
  not_rock: "Not a rock.",
  unsafe: "Unsafe image.",
  face_visible: "Face visible.",
  too_blurry: "Too blurry.",
  too_dark: "Too dark.",
  many_rocks: "One rock at a time.",
  other: "Photo not accepted.",
};

export type ErrorCode = "timeout" | "rate_limited" | "bad_image" | "server";

export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  timeout: "The rock judge took too long. Please try again.",
  rate_limited: "Too many rocks for now. Try again later.",
  bad_image: "Use a JPG, PNG or WebP photo under 8 MB.",
  server: "Something went wrong. Please try again.",
};

export const ERROR_STATUS: Record<ErrorCode, number> = {
  timeout: 504,
  rate_limited: 429,
  bad_image: 400,
  server: 500,
};
