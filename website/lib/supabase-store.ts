// Store backed by Supabase (Postgres + Storage). Server only: uses the service role key.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { CleanupStore } from "./cleanup";
import type { RejectCode } from "./messages";
import type { RatingRow, Source, Store } from "./rate";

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
  "id, image_hash, source, shape, color, size, pattern, size_cm, overall, medal, rock_box, comment_hint, card_path, card_kind";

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
