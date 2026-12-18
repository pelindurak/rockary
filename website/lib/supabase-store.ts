// Store backed by Supabase (Postgres + Storage). Server only: uses the service role key.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { RejectCode } from "./messages";
import type { RatingRow, Source, Store } from "./rate";

const CARDS_BUCKET = "cards";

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
    const since = new Date(Date.now() - 3600_000).toISOString();
    const { count, error } = await db()
      .from("rate_hits")
      .select("id", { count: "exact", head: true })
      .eq("bucket", bucket)
      .gte("created_at", since);
    if (error) throw error;
    if ((count ?? 0) >= max) return false;
    const insert = await db().from("rate_hits").insert({ bucket });
    if (insert.error) throw insert.error;
    return true;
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
      contentType: "image/png",
      upsert: true,
      cacheControl: "31536000",
    });
    if (error) throw error;
  },

  cardUrl(path) {
    return db().storage.from(CARDS_BUCKET).getPublicUrl(path).data.publicUrl;
  },

  async logRejection(code: RejectCode, source: Source) {
    const { error } = await db().from("rejections").insert({ reject_code: code, source });
    if (error) throw error;
  },
};
