// POST /api/claim logic: shared spec sections 6 and 7. All I/O comes in through `deps`, so it can be tested.
import { createHash } from "node:crypto";

export const CLAIM_LIMIT_PER_HOUR = 5;
export const CLAIM_MINUTES = 30;
export const COMMENT_MAX_WORDS = 5;
export const COMMENT_MAX_CHARS = 50;

export type ClaimField = "initials" | "comment" | "token";

export const CLAIM_MESSAGES = {
  initials_length: "Use exactly 3 letters.",
  initials_blocked: "Not a valid name.",
  comment_empty: "Say where you found it.",
  comment_long: "5 words and 50 characters max.",
  comment_chars: "Letters and numbers only.",
  comment_rude: "Pick different words.",
  token_bad: "Too late to join the board. Rate your rock again.",
  token_missed: "The board moved. Your rock just missed it.",
} as const;

export type ClaimOutcome =
  | { result: "ok"; entryId: string; rank: number }
  | { result: "bad_token" }
  | { result: "missed" };

export interface ClaimStore {
  allow(bucket: string, max: number): Promise<boolean>;
  /** Checks the token and the top-100 rule and saves the entry, all in one database step (see claim_rating in schema.sql). */
  claimRating(input: { ratingId: string; tokenHash: string; initials: string; comment: string }): Promise<ClaimOutcome>;
}

export interface ClaimDeps {
  store: ClaimStore;
  blocked: ReadonlySet<string>;
  siteUrl: string;
  /** True if the text is rude. Optional; when it throws, the comment is let through (the character rules still apply). */
  isRude?: (comment: string) => Promise<boolean>;
  log?: (line: string) => void;
}

export interface ClaimRequest {
  body: unknown;
  /** Rate-limit bucket, a hash of the caller's IP. */
  clientKey: string;
}

export type ClaimResponse =
  | { status: "ok"; entry_id: string; rank: number; leaderboard_url: string }
  | { status: "invalid"; field: ClaimField; message: string }
  | { status: "error"; error_code: "rate_limited" | "server"; message: string };

const invalid = (field: ClaimField, message: string): ClaimResponse => ({ status: "invalid", field, message });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COMMENT_CHARS = /^[A-Za-z0-9 .,!?'-]+$/;
// "rock.com", "www...", "http..." all count as a link, even though letters and dots alone would pass.
const LOOKS_LIKE_LINK = /(https?|www)|[a-z0-9]\.[a-z]{2,}/i;

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Initials: uppercased, exactly 3 letters, not on the blocklist. Returns the clean value or the failure. */
export function checkInitials(value: unknown, blocked: ReadonlySet<string>): { ok: true; value: string } | { ok: false; message: string } {
  const text = typeof value === "string" ? value.trim().toUpperCase() : "";
  if (!/^[A-Z]{3}$/.test(text)) return { ok: false, message: CLAIM_MESSAGES.initials_length };
  if (blocked.has(text)) return { ok: false, message: CLAIM_MESSAGES.initials_blocked };
  return { ok: true, value: text };
}

/** Comment: 1 to 5 words, up to 50 characters, letters, numbers and . , ! ? ' - only, no links. */
export function checkComment(value: unknown): { ok: true; value: string } | { ok: false; message: string } {
  const text = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  if (!text) return { ok: false, message: CLAIM_MESSAGES.comment_empty };
  if (text.split(" ").length > COMMENT_MAX_WORDS || text.length > COMMENT_MAX_CHARS) {
    return { ok: false, message: CLAIM_MESSAGES.comment_long };
  }
  if (!COMMENT_CHARS.test(text) || LOOKS_LIKE_LINK.test(text)) return { ok: false, message: CLAIM_MESSAGES.comment_chars };
  return { ok: true, value: text };
}

export async function claim(req: ClaimRequest, deps: ClaimDeps): Promise<ClaimResponse> {
  const b = req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : {};

  const initials = checkInitials(b.initials, deps.blocked);
  if (!initials.ok) return invalid("initials", initials.message);
  const comment = checkComment(b.comment);
  if (!comment.ok) return invalid("comment", comment.message);
  const ratingId = typeof b.rating_id === "string" ? b.rating_id : "";
  const token = typeof b.claim_token === "string" ? b.claim_token : "";
  if (!UUID.test(ratingId) || !token || token.length > 200) return invalid("token", CLAIM_MESSAGES.token_bad);

  // Only attempts that passed the checks above count toward the limit, so fixing a typo is free.
  if (!(await deps.store.allow(`claim:${req.clientKey}`, CLAIM_LIMIT_PER_HOUR))) {
    return { status: "error", error_code: "rate_limited", message: "Too many rocks for now. Try again later." };
  }

  if (deps.isRude) {
    let rude = false;
    try {
      rude = await deps.isRude(comment.value);
    } catch (error) {
      deps.log?.(`comment check failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (rude) return invalid("comment", CLAIM_MESSAGES.comment_rude);
  }

  const outcome = await deps.store.claimRating({
    ratingId: ratingId.toLowerCase(),
    tokenHash: hashToken(token),
    initials: initials.value,
    comment: comment.value,
  });
  if (outcome.result === "bad_token") return invalid("token", CLAIM_MESSAGES.token_bad);
  if (outcome.result === "missed") return invalid("token", CLAIM_MESSAGES.token_missed);
  return {
    status: "ok",
    entry_id: outcome.entryId,
    rank: outcome.rank,
    leaderboard_url: `${deps.siteUrl}/leaderboard#${outcome.entryId}`,
  };
}

export interface BoardRow {
  id: string;
  initials: string;
  comment: string;
  overall: number;
  medal: string;
  created_at: string;
  card_path: string;
}

export interface BoardEntry {
  entry_id: string;
  rank: number;
  initials: string;
  overall: number;
  medal: string;
  comment: string;
  card_url: string;
  created_at: string;
}

/** Rows come best first (see listBoard). Rank is just the position. */
export function toBoard(rows: BoardRow[], cardUrl: (path: string) => string): BoardEntry[] {
  return rows.map((r, i) => ({
    entry_id: r.id,
    rank: i + 1,
    initials: r.initials,
    overall: r.overall,
    medal: r.medal,
    comment: r.comment,
    card_url: cardUrl(r.card_path),
    created_at: r.created_at,
  }));
}
