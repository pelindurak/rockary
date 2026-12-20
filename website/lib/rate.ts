// POST /api/rate logic: shared spec section 6. All I/O comes in through `deps`, so it can be tested.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import sharp from "sharp";
import { makeCompositeCard } from "./card";
import { EDIT_MINUTES, hashToken } from "./entry";
import { fetchPhoto } from "./fetch-photo";
import { findMatch, fingerprint } from "./fingerprint";
import { JudgeTimeout, type RockBox, type Verdict } from "./judge";
import { ERROR_MESSAGES, REJECT_MESSAGES, type ErrorCode, type RejectCode } from "./messages";
import { score, type Medal, type Scores } from "./scoring";
import { prepareSegmenter, type Segmenter } from "./segment";

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
/** The card, the duplicate check and the stored copy use this size. */
export const PHOTO_LONGEST_SIDE = 1600;
/** The AI sees a smaller copy: fewer image tokens means a faster, cheaper call, and 1024 px is plenty for a rock. */
export const AI_LONGEST_SIDE = 1024;
/** Default 1024. Set AI_IMAGE_SIDE (512 to 1600) in Vercel to try another size without a code change. */
function aiSide(): number {
  const n = Number(process.env.AI_IMAGE_SIDE);
  return Number.isFinite(n) && n >= 512 && n <= PHOTO_LONGEST_SIDE ? Math.round(n) : AI_LONGEST_SIDE;
}
export const AI_JPEG_QUALITY = 80;
/** Every photo is shrunk to about this size before anything else touches it. */
export const PHOTO_MAX_BYTES = 800 * 1024;
export const JUDGE_TIMEOUT_MS = 10_000;
export const WEB_LIMIT_PER_MINUTE = 10;
export const AGENT_LIMIT_PER_MINUTE = 300;

export type Source = "web" | "asi1";

/**
 * Upright (EXIF-rotated) JPEG of at most `maxBytes`: lower quality first, then smaller dimensions.
 * Keeps the aspect ratio, so a rock box measured in fractions still fits.
 */
export async function shrinkPhoto(original: Buffer, maxBytes = PHOTO_MAX_BYTES): Promise<Buffer> {
  let side = PHOTO_LONGEST_SIDE;
  let out: Buffer = Buffer.alloc(0);
  while (side >= 200) {
    for (const quality of [85, 75, 65, 55]) {
      out = await sharp(original)
        .rotate()
        .resize({ width: side, height: side, fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality })
        .toBuffer();
      if (out.length <= maxBytes) return out;
    }
    side = Math.round(side * 0.8);
  }
  return out;
}

/** The smaller copy the AI judges. Same aspect ratio, so the rock box (fractions) still fits. */
export async function aiCopy(upright: Buffer): Promise<Buffer> {
  return sharp(upright)
    .resize({ width: aiSide(), height: aiSide(), fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: AI_JPEG_QUALITY })
    .toBuffer();
}

/** Milliseconds spent in each step of one rating, for the logs. Never holds photos or IDs. */
function stepTimer() {
  const start = Date.now();
  let last = start;
  const steps: Record<string, number> = {};
  return {
    mark(name: string) {
      const now = Date.now();
      steps[name] = now - last;
      last = now;
    },
    summary: () => ({ ...steps, total: Date.now() - start }),
  };
}
type Timer = ReturnType<typeof stepTimer>;

export interface RatingRow {
  id: string;
  image_hash: string;
  source: Source;
  color: number;
  shape: number;
  /** Null on ratings made before texture existed (they had a size score instead). */
  texture: number | null;
  pattern: number;
  overall: number;
  medal: Medal;
  rock_box: RockBox | null;
  comment_hint: string;
  /** The judge's one-sentence reason. Null on ratings made before it existed. */
  reason: string | null;
  card_path: string;
  card_kind: "ai" | "composite";
}

/** Result of putting a rating on the board (see board_offer in schema.sql). */
export interface BoardResult {
  onBoard: boolean;
  entryId: string | null;
  rank: number | null;
  /** True when the entry still has its placeholder name, so the edit token we sent was stored. */
  tokenIssued: boolean;
}

export const BOARD_SIZE = 100;

export interface Store {
  /** Records a hit and returns false if the bucket already had `max` hits in the last hour. */
  allow(bucket: string, max: number): Promise<boolean>;
  findRating(imageHash: string): Promise<RatingRow | null>;
  /** The image_hash of every rating, to look for a copy of the same photo. */
  listHashes(): Promise<string[]>;
  /** Inserts the row. If the hash already exists (a race), returns the existing row instead. */
  insertRating(row: RatingRow): Promise<RatingRow>;
  uploadCard(path: string, png: Buffer): Promise<void>;
  /** Removes a rating that was saved but whose card could not be stored. */
  deleteRating(id: string): Promise<void>;
  cardUrl(path: string): string;
  logRejection(code: RejectCode, source: Source): Promise<void>;
  /** Makes a one-time URL the agent can PUT a big photo to, for the private `uploads` bucket. */
  createUpload(id: string): Promise<{ url: string }>;
  /** The uploaded photo, or null if it isn't there. */
  readUpload(id: string): Promise<Buffer | null>;
  deleteUpload(id: string): Promise<void>;
  /**
   * Puts the rating on the board if it qualifies (shared spec section 7), or finds its entry if it is already there.
   * While the entry still has the placeholder name, `tokenHash` is stored as the edit token.
   */
  boardOffer(ratingId: string, tokenHash: string, expiresAt: Date): Promise<BoardResult>;
}

/** Upload ids are UUIDs we made, so a caller can never name any other file in storage. */
export const UPLOAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface Deps {
  store: Store;
  judge: (jpeg: Buffer, timeoutMs: number) => Promise<Verdict>;
  /** Receives one line of step timings per rating. */
  log?: (line: string) => void;
  /** Hosts the server may download `image_url` photos from (agent only). Empty means none. */
  photoHosts?: string[];
  /** Downloads a photo from a link. Defaults to the real, restricted download; tests swap it. */
  fetchPhoto?: (
    url: unknown,
    hosts: string[],
    maxBytes: number,
    onRefuse?: (reason: string) => void,
  ) => Promise<Buffer | null>;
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
      card_url: string;
      comment_hint: string;
      /** Why the rock scored as it did, in the judge's words. Null for older ratings. */
      reason: string | null;
      /** True when the rock is on the leaderboard (it is added at once if it makes the top 100). */
      on_board: boolean;
      rank: number | null;
      entry_id: string | null;
      /** Lets the owner set the name and comment (POST /api/entry). Null once the entry has a real name. */
      edit_token: string | null;
      edit_expires_at: string | null;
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

interface EditOffer {
  token: string;
  hash: string;
  expiresAt: Date;
}

function newEditOffer(): EditOffer {
  const token = randomBytes(24).toString("base64url");
  return { token, hash: hashToken(token), expiresAt: new Date(Date.now() + EDIT_MINUTES * 60_000) };
}

interface BoardStanding {
  board: BoardResult | null;
  edit: EditOffer | null;
}

/**
 * Puts the rating on the board, or finds it there (shared spec section 7). A failure here never blocks the rating itself.
 * Returns the edit token only when the entry still has its placeholder name.
 */
async function boardFor(row: RatingRow, deps: Deps): Promise<BoardStanding> {
  if (row.medal === "bad_rock") return { board: null, edit: null };
  const offer = newEditOffer();
  try {
    const board = await deps.store.boardOffer(row.id, offer.hash, offer.expiresAt);
    // An entry pushed past the last place stays in the database, but it is no longer on the board anyone sees.
    const listed = board.onBoard && (board.rank === null || board.rank <= BOARD_SIZE);
    return { board: listed ? board : null, edit: listed && board.tokenIssued ? offer : null };
  } catch (error) {
    deps.log?.(`board offer failed: ${error instanceof Error ? error.message : String(error)}`);
    return { board: null, edit: null };
  }
}

function okReply(row: RatingRow, deps: Deps, standing: BoardStanding): RateResponse {
  return {
    status: "ok",
    rating_id: row.id,
    overall: row.overall,
    medal: row.medal,
    // Old ratings have no texture score; show their overall so the numbers stay sensible.
    scores: { color: row.color, shape: row.shape, texture: row.texture ?? row.overall, pattern: row.pattern },
    card_url: deps.store.cardUrl(row.card_path),
    comment_hint: row.comment_hint,
    reason: row.reason ?? null,
    on_board: standing.board !== null,
    rank: standing.board?.rank ?? null,
    entry_id: standing.board?.entryId ?? null,
    edit_token: standing.edit?.token ?? null,
    edit_expires_at: standing.edit?.expiresAt.toISOString() ?? null,
  };
}

export type UploadReply =
  | { status: "ok"; image_path: string; upload_url: string }
  | { status: "error"; error_code: ErrorCode; message: string };

/** Agent only: hands out a URL to upload a photo that is too big to send inside the request. */
export async function requestUpload(store: Store): Promise<UploadReply> {
  const id = randomUUID();
  // Two network calls that don't need each other, so run them together. If the limit says no, the link is just dropped.
  const [allowed, slot] = await Promise.all([store.allow("agent-upload", AGENT_LIMIT_PER_MINUTE), store.createUpload(id)]);
  if (!allowed) return errorReply("rate_limited") as UploadReply;
  return { status: "ok", image_path: id, upload_url: slot.url };
}

/**
 * The photo named by `image_path` (agent only), or null if it is missing, too big or not an image.
 * The upload starts being deleted as soon as it is read: the bytes are in memory, so nothing needs the file after.
 */
async function readUploadedImage(
  body: unknown,
  source: Source,
  store: Store,
  cleanup: Promise<unknown>[],
): Promise<Buffer | null> {
  const id = (body as Record<string, unknown>).image_path;
  if (source !== "asi1" || typeof id !== "string" || !UPLOAD_ID.test(id)) return null;
  let data: Buffer | null;
  try {
    data = await store.readUpload(id);
  } finally {
    // Starts now but isn't waited for here; rate() waits for it before replying, so it can't be cut off.
    cleanup.push(store.deleteUpload(id).catch(() => undefined));
  }
  if (!data || data.length === 0 || data.length > MAX_IMAGE_BYTES) return null;
  return sniffMime(data) ? data : null;
}

/** The photo at `image_url` (agent only, hosts on the allowlist only), or null. */
async function readLinkedImage(body: unknown, source: Source, deps: Deps): Promise<Buffer | null> {
  if (source !== "asi1") return null;
  const download = deps.fetchPhoto ?? ((url, hosts, max, onRefuse) => fetchPhoto(url, hosts, max, { onRefuse }));
  // Reason codes only (see fetch-photo.ts), so a refused link can be diagnosed without logging the link.
  const why = (reason: string) => deps.log?.(`photo link refused: ${reason}`);
  const data = await download((body as Record<string, unknown>).image_url, deps.photoHosts ?? [], MAX_IMAGE_BYTES, why);
  if (!data) return null;
  if (data.length === 0 || data.length > MAX_IMAGE_BYTES || !sniffMime(data)) {
    why("not_a_jpeg_png_or_webp");
    return null;
  }
  return data;
}

export async function rate(req: RateRequest, deps: Deps): Promise<RateResponse> {
  const timer = stepTimer();
  const cleanup: Promise<unknown>[] = [];
  try {
    return await rateTimed(req, deps, timer, cleanup);
  } finally {
    await Promise.all(cleanup);
    deps.log?.(`rate timing ms ${JSON.stringify(timer.summary())}`);
  }
}

async function rateTimed(
  req: RateRequest,
  deps: Deps,
  t: Timer,
  cleanup: Promise<unknown>[],
): Promise<RateResponse> {
  const has = (key: string) => !!req.body && typeof req.body === "object" && key in (req.body as object);
  let original: Buffer | null;
  if (has("image_url")) original = await readLinkedImage(req.body, req.source, deps);
  else if (has("image_path")) original = await readUploadedImage(req.body, req.source, deps.store, cleanup);
  else original = readImage(req.body);
  t.mark("read");
  if (!original) return errorReply("bad_image");

  // The rate-limit check is a network call and the shrink is CPU work, so run them together.
  const bucket = req.source === "asi1" ? "agent" : `web:${req.clientKey}`;
  const limit = req.source === "asi1" ? AGENT_LIMIT_PER_MINUTE : WEB_LIMIT_PER_MINUTE;
  const [allowed, upright] = await Promise.all([
    deps.store.allow(bucket, limit),
    // Shrink once, upright; the hash and the card use this copy, the AI a smaller one.
    shrinkPhoto(original).catch(() => null),
  ]);
  t.mark("limit+shrink");
  if (!allowed) return errorReply("rate_limited");
  if (!upright) return errorReply("bad_image");

  // 1. Same photo, same result. Hashing the shrunk copy also matches a photo that was
  // re-saved or had its metadata stripped, since shrinking drops all metadata.
  // The visual fingerprint also matches a copy whose bytes differ (website and ASI:One each send their own).
  const sha = createHash("sha256").update(upright).digest("hex");
  const [print, hashes] = await Promise.all([fingerprint(upright), deps.store.listHashes()]);
  const imageHash = `${sha}:${print}`;
  const match = findMatch(imageHash, hashes);
  const existing = match ? await deps.store.findRating(match) : null;
  t.mark("lookup");
  if (existing) return okReply(existing, deps, await boardFor(existing, deps));

  // 2. Ask the AI, with the smaller copy.
  let verdict: Verdict;
  let cut: Segmenter;
  try {
    const forAi = await aiCopy(upright);
    // Cutting out the rock starts now, while the AI is looking: its slow half needs only the photo.
    cut = prepareSegmenter(upright);
    verdict = await deps.judge(forAi, JUDGE_TIMEOUT_MS);
  } catch (error) {
    if (error instanceof JudgeTimeout) return errorReply("timeout");
    throw error;
  }
  t.mark("ai");
  if (verdict.kind === "rejected") {
    await deps.store.logRejection(verdict.code, req.source);
    return { status: "rejected", reject_code: verdict.code, message: REJECT_MESSAGES[verdict.code] };
  }

  // 3. Score it.
  const { scores, overall, medal } = score(verdict);

  // 4. Make and store the card.
  const id = randomUUID();
  const cardPath = `${id}.jpg`;
  const card = await makeCompositeCard(upright, verdict.rockBox, medal, cut);
  t.mark("card");
  // 5-6. Store the card and save the row at the same time (two independent network calls), then reply.
  const candidate: RatingRow = {
    id,
    image_hash: imageHash,
    source: req.source,
    ...scores,
    overall,
    medal,
    rock_box: verdict.rockBox,
    comment_hint: verdict.commentHint,
    reason: verdict.reason,
    card_path: cardPath,
    card_kind: "composite",
  };
  const [stored, saved] = await Promise.allSettled([deps.store.uploadCard(cardPath, card), deps.store.insertRating(candidate)]);
  t.mark("upload+save");
  if (stored.status === "rejected") {
    // Never leave a rating that points at a missing card: a repeat of this photo would show it forever.
    if (saved.status === "fulfilled") await deps.store.deleteRating(id).catch(() => undefined);
    throw stored.reason;
  }
  if (saved.status === "rejected") throw saved.reason;
  // 7. A rock that makes the top 100 goes on the board right away (the rating row must exist first).
  return okReply(saved.value, deps, await boardFor(saved.value, deps));
}

