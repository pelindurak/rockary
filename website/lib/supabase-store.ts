// Store backed by Supabase (Postgres + Storage). Server only: uses the service role key.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { CleanupStore } from "./cleanup";
import type { BoardRow, ClaimOutcome, ClaimStore } from "./claim";
import type { RejectCode } from "./messages";
import { BOARD_SIZE, type RatingRow, type Source, type Store } from "./rate";

const CARDS_BUCKET = "cards";
const UPLOADS_BUCKET = "uploads";

let client: SupabaseClient | null = null;

function db(): SupabaseClient {
  if (client) return client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set");
  client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

const RATING_COLUMNS =
  "id, image_hash, source, shape, color, size, pattern, size_cm, overall, medal, rock_box, comment_hint, card_path, card_kind, claimed";

export const supabaseStore: Store = {
  async allow(bucket, max) {
    // One database call: counts the last hour, records the hit if allowed (see rate_allow in schema.sql).
    const { data, error } = await db().rpc("rate_allow", { p_bucket: bucket, p_max: max });
    if (error) throw error;
    return data === true;
  },

  async findRating(imageHash) {
    const { data, error } = await db().from("ratings").select(RATING_COLUMNS).eq("image_hash", imageHash).maybeSingle();
    if (error) throw error;
    return (data as RatingRow | null) ?? null;
  },

  async insertRating(row) {
    const { data, error } = await db().from("ratings").insert(row).select(RATING_COLUMNS).single();
    if (!error) return data as RatingRow;
    if (error.code === "23505") {
      // Same photo rated twice at once: keep the first one.
      const existing = await supabaseStore.findRating(row.image_hash);
      if (existing) return existing;
    }
    throw error;
  },

  async uploadCard(path, png) {
    const { error } = await db().storage.from(CARDS_BUCKET).upload(path, png, {
      contentType: "image/jpeg",
      upsert: true,
      cacheControl: "31536000",
    });
    if (error) throw error;
  },

  async deleteRating(id) {
    const { error } = await db().from("ratings").delete().eq("id", id);
    if (error) throw error;
  },

  cardUrl(path) {
    return db().storage.from(CARDS_BUCKET).getPublicUrl(path).data.publicUrl;
  },

  async createUpload(id) {
    const { data, error } = await db().storage.from(UPLOADS_BUCKET).createSignedUploadUrl(id);
    if (error) throw error;
    return { url: data.signedUrl };
  },

  async readUpload(id) {
    const { data, error } = await db().storage.from(UPLOADS_BUCKET).download(id);
    if (error || !data) return null;
    return Buffer.from(await data.arrayBuffer());
  },

  async deleteUpload(id) {
    const { error } = await db().storage.from(UPLOADS_BUCKET).remove([id]);
    if (error) throw error;
  },

  async boardCutoff() {
    const { data, error } = await db()
      .from("leaderboard_entries")
      .select("overall")
      .eq("hidden", false)
      .order("overall", { ascending: false })
      .order("created_at", { ascending: true })
      .limit(BOARD_SIZE);
    if (error) throw error;
    const rows = (data ?? []) as Array<{ overall: number }>;
    return { count: rows.length, hundredth: rows.length >= BOARD_SIZE ? Number(rows[BOARD_SIZE - 1].overall) : null };
  },

  async issueClaim(ratingId, tokenHash, expiresAt) {
    const { error } = await db()
      .from("ratings")
      .update({ claim_token_hash: tokenHash, claim_expires_at: expiresAt.toISOString() })
      .eq("id", ratingId)
      .eq("claimed", false);
    if (error) throw error;
  },

  async logRejection(code: RejectCode, source: Source) {
    const { error } = await db().from("rejections").insert({ reject_code: code, source });
    if (error) throw error;
  },
};

export const supabaseCleanupStore: CleanupStore = {
  async deleteExpiredRatings(cutoff, limit) {
    // One SQL function (schema.sql), so the "never on the leaderboard" rule lives in the database.
    const { data, error } = await db().rpc("delete_expired_ratings", { p_cutoff: cutoff.toISOString(), p_limit: limit });
    if (error) throw error;
    return ((data ?? []) as Array<{ card_path: string }>).map((row) => row.card_path);
  },

  async deleteCards(paths) {
    const { error } = await db().storage.from(CARDS_BUCKET).remove(paths);
    if (error) throw error;
  },

  async deleteStaleUploads(cutoff) {
    const { data, error } = await db().storage.from(UPLOADS_BUCKET).list("", { limit: 1000 });
    if (error) throw error;
    const stale = (data ?? [])
      .filter((file) => file.created_at && new Date(file.created_at) < cutoff)
      .map((file) => file.name);
    if (stale.length === 0) return 0;
    const removed = await db().storage.from(UPLOADS_BUCKET).remove(stale);
    if (removed.error) throw removed.error;
    return stale.length;
  },
};

export const supabaseClaimStore: ClaimStore = {
  allow: supabaseStore.allow,

  async claimRating({ ratingId, tokenHash, initials, comment }) {
    // One SQL function (schema.sql): checks the token and the top-100 rule and saves the entry, one claim at a time.
    const { data, error } = await db().rpc("claim_rating", {
      p_rating_id: ratingId,
      p_token_hash: tokenHash,
      p_initials: initials,
      p_comment: comment,
    });
    if (error) throw error;
    const row = (Array.isArray(data) ? data[0] : data) as { result: string; entry_id: string | null; rank: number | null } | undefined;
    if (!row) throw new Error("claim_rating returned nothing");
    if (row.result === "ok" && row.entry_id && row.rank) return { result: "ok", entryId: row.entry_id, rank: row.rank } satisfies ClaimOutcome;
    if (row.result === "missed") return { result: "missed" } satisfies ClaimOutcome;
    return { result: "bad_token" } satisfies ClaimOutcome;
  },
};

/** The visible entries, best first (older first on a tie), at most 100. */
export async function listBoard(limit = BOARD_SIZE): Promise<BoardRow[]> {
  const { data, error } = await db()
    .from("leaderboard_entries")
    .select("id, initials, comment, overall, medal, created_at, ratings(card_path)")
    .eq("hidden", false)
    .order("overall", { ascending: false })
    .order("created_at", { ascending: true })
    .limit(Math.min(limit, BOARD_SIZE));
  if (error) throw error;
  type Raw = Omit<BoardRow, "card_path"> & { ratings: { card_path: string } | Array<{ card_path: string }> | null };
  return ((data ?? []) as unknown as Raw[]).flatMap((r) => {
    const rating = Array.isArray(r.ratings) ? r.ratings[0] : r.ratings;
    if (!rating) return [];
    const { ratings: _ratings, ...rest } = r;
    return [{ ...rest, overall: Number(r.overall), card_path: rating.card_path }];
  });
}
