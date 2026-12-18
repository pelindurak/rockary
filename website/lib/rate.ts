// POST /api/rate logic: shared spec section 6. All I/O comes in through `deps`, so it can be tested.
import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { makeCompositeCard } from "./card";
import { JudgeTimeout, type RockBox, type Verdict } from "./judge";
import { ERROR_MESSAGES, REJECT_MESSAGES, type ErrorCode, type RejectCode } from "./messages";
import { score, type Medal, type Scores } from "./scoring";

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const AI_LONGEST_SIDE = 1600;
/** Every photo is shrunk to about this size before the AI sees it and before it goes on a card. */
export const PHOTO_MAX_BYTES = 800 * 1024;
export const JUDGE_TIMEOUT_MS = 10_000;
export const WEB_LIMIT_PER_HOUR = 10;
export const AGENT_LIMIT_PER_HOUR = 300;

export type Source = "web" | "asi1";

/**
 * Upright (EXIF-rotated) JPEG of at most `maxBytes`: lower quality first, then smaller dimensions.
 * Keeps the aspect ratio, so a rock box measured in fractions still fits.
 */
export async function shrinkPhoto(original: Buffer, maxBytes = PHOTO_MAX_BYTES): Promise<Buffer> {
  let side = AI_LONGEST_SIDE;
  let out: Buffer = Buffer.alloc(0);
  while (side >= 200) {
    for (const quality of [85, 75, 65, 55]) {
      out = await sharp(original)
        .rotate()
        .resize({ width: side, height: side, fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality, mozjpeg: true })
        .toBuffer();
      if (out.length <= maxBytes) return out;
    }
    side = Math.round(side * 0.8);
  }
  return out;
}

export interface RatingRow {
  id: string;
  image_hash: string;
  source: Source;
  shape: number;
  color: number;
  size: number;
  pattern: number;
  size_cm: number | null;
  overall: number;
  medal: Medal;
  rock_box: RockBox | null;
  comment_hint: string;
  card_path: string;
  card_kind: "ai" | "composite";
}

export interface Store {
  /** Records a hit and returns false if the bucket already had `max` hits in the last hour. */
  allow(bucket: string, max: number): Promise<boolean>;
  findRating(imageHash: string): Promise<RatingRow | null>;
  /** Inserts the row. If the hash already exists (a race), returns the existing row instead. */
  insertRating(row: RatingRow): Promise<RatingRow>;
  uploadCard(path: string, png: Buffer): Promise<void>;
  cardUrl(path: string): string;
  logRejection(code: RejectCode, source: Source): Promise<void>;
}

export interface Deps {
  store: Store;
  judge: (jpeg: Buffer, timeoutMs: number) => Promise<Verdict>;
  /** Public base URL of the site, for jingle links. */
  siteUrl: string;
  hasJingle?: (medal: Medal) => boolean;
}

export interface RateRequest {
  body: unknown;
  source: Source;
  /** Rate-limit bucket, e.g. a hash of the caller's IP. Ignored for the agent. */
  clientKey: string;
}

export type RateResponse =
  | {
      status: "ok";
      rating_id: string;
      overall: number;
      medal: Medal;
      scores: Scores;
      size_cm: number | null;
      card_url: string;
      audio_url: string | null;
      comment_hint: string;
      qualifies: boolean;
      claim_token: string | null;
      claim_expires_at: string | null;
    }
  | { status: "rejected"; reject_code: RejectCode; message: string }
  | { status: "error"; error_code: ErrorCode; message: string };

export function errorReply(code: ErrorCode): RateResponse {
  return { status: "error", error_code: code, message: ERROR_MESSAGES[code] };
}

export function sniffMime(data: Buffer): string | null {
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "image/jpeg";
  if (data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (data.length >= 12 && data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

/** Decode the request body into image bytes, or null if it isn't an accepted image. */
export function readImage(body: unknown): Buffer | null {
  if (!body || typeof body !== "object") return null;
  const b64 = (body as Record<string, unknown>).image_base64;
  if (typeof b64 !== "string" || !b64) return null;
  if (b64.length > Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 4) return null;
  const data = Buffer.from(b64.replace(/^data:[^,]*,/, ""), "base64");
  if (data.length === 0 || data.length > MAX_IMAGE_BYTES) return null;
  return sniffMime(data) ? data : null;
}

function defaultHasJingle(medal: Medal): boolean {
  return existsSync(join(process.cwd(), "assets", "jingles", `jingle-${medal.replace("_", "-")}.mp3`));
}

function okReply(row: RatingRow, deps: Deps): RateResponse {
  const hasJingle = deps.hasJingle ?? defaultHasJingle;
  const jingle =
    row.medal !== "bad_rock" && hasJingle(row.medal) ? `${deps.siteUrl}/jingles/jingle-${row.medal}.mp3` : null;
  return {
    status: "ok",
    rating_id: row.id,
    overall: row.overall,
    medal: row.medal,
    scores: { shape: row.shape, color: row.color, size: row.size, pattern: row.pattern },
    size_cm: row.size_cm,
    card_url: deps.store.cardUrl(row.card_path),
    audio_url: jingle,
    comment_hint: row.comment_hint,
    // The leaderboard isn't open yet (claim endpoint comes next), so nothing qualifies.
    qualifies: false,
    claim_token: null,
    claim_expires_at: null,
  };
}

export async function rate(req: RateRequest, deps: Deps): Promise<RateResponse> {
  const original = readImage(req.body);
  if (!original) return errorReply("bad_image");

  const bucket = req.source === "asi1" ? "agent" : `web:${req.clientKey}`;
  const limit = req.source === "asi1" ? AGENT_LIMIT_PER_HOUR : WEB_LIMIT_PER_HOUR;
  if (!(await deps.store.allow(bucket, limit))) return errorReply("rate_limited");

  // 1. Same photo, same result.
  const imageHash = createHash("sha256").update(original).digest("hex");
  const existing = await deps.store.findRating(imageHash);
  if (existing) return okReply(existing, deps);

  // Shrink once, upright; the AI and the card both use this copy.
  let upright: Buffer;
  let forAi: Buffer;
  try {
    upright = await shrinkPhoto(original);
    forAi = upright;
  } catch {
    return errorReply("bad_image");
  }

  // 2. Ask the AI.
  let verdict: Verdict;
  try {
    verdict = await deps.judge(forAi, JUDGE_TIMEOUT_MS);
  } catch (error) {
    if (error instanceof JudgeTimeout) return errorReply("timeout");
    throw error;
  }
  if (verdict.kind === "rejected") {
    await deps.store.logRejection(verdict.code, req.source);
    return { status: "rejected", reject_code: verdict.code, message: REJECT_MESSAGES[verdict.code] };
  }

  // 3. Score it.
  const { scores, overall, medal } = score(verdict);

  // 4. Make and store the card.
  const id = randomUUID();
  const cardPath = `${id}.png`;
  const card = await makeCompositeCard(upright, verdict.rockBox, medal);
  await deps.store.uploadCard(cardPath, card);

  // 5-6. Save and reply.
  const row = await deps.store.insertRating({
    id,
    image_hash: imageHash,
    source: req.source,
    ...scores,
    size_cm: verdict.sizeCm === null ? null : Math.round(verdict.sizeCm * 10) / 10,
    overall,
    medal,
    rock_box: verdict.rockBox,
    comment_hint: verdict.commentHint,
    card_path: cardPath,
    card_kind: "composite",
  });
  return okReply(row, deps);
}
