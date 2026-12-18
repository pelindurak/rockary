// Daily cleanup: shared spec section 10. Ratings that never made the board, and their cards, are deleted after 7 days.
// A rating on the leaderboard is never deleted (the leaderboard row would go with it).

export const KEEP_DAYS = 7;
/** An upload is only needed for seconds; anything left in `uploads` this long is an orphan. */
export const STALE_UPLOAD_HOURS = 24;
export const BATCH = 200;
export const MAX_BATCHES = 10;

export interface CleanupStore {
  /**
   * Deletes up to `limit` ratings created before `cutoff` that never joined the board (not claimed,
   * no leaderboard entry) and returns their card paths.
   */
  deleteExpiredRatings(cutoff: Date, limit: number): Promise<string[]>;
  deleteCards(paths: string[]): Promise<void>;
  /** Deletes files in the private `uploads` bucket created before `cutoff`; returns how many. */
  deleteStaleUploads(cutoff: Date): Promise<number>;
}

export interface CleanupResult {
  ratings_deleted: number;
  /** Ratings deleted whose card file could not be removed (the file stays, unreferenced). */
  cards_failed: number;
  uploads_deleted: number;
}

export async function cleanup(
  store: CleanupStore,
  now = new Date(),
  { batch = BATCH, maxBatches = MAX_BATCHES } = {},
): Promise<CleanupResult> {
  const cutoff = new Date(now.getTime() - KEEP_DAYS * 24 * 3600_000);
  let ratings = 0;
  let cardsFailed = 0;
  for (let i = 0; i < maxBatches; i++) {
    // Rows go first: a rating that points at a deleted card would show a broken image on a repeat photo.
    const paths = await store.deleteExpiredRatings(cutoff, batch);
    ratings += paths.length;
    if (paths.length > 0) {
      try {
        await store.deleteCards(paths);
      } catch {
        cardsFailed += paths.length;
      }
    }
    if (paths.length < batch) break;
  }
  const uploads = await store
    .deleteStaleUploads(new Date(now.getTime() - STALE_UPLOAD_HOURS * 3600_000))
    .catch(() => 0);
  return { ratings_deleted: ratings, cards_failed: cardsFailed, uploads_deleted: uploads };
}
