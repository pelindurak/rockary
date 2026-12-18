import { afterEach, describe, expect, it } from "vitest";
import { isCron } from "../lib/agent-auth";
import { cleanup, KEEP_DAYS, STALE_UPLOAD_HOURS, type CleanupStore } from "../lib/cleanup";

const NOW = new Date("2026-12-20T12:00:00Z");
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 24 * 3600_000);

interface Rating {
  id: string;
  created_at: Date;
  claimed: boolean;
  onBoard: boolean;
}

/** Applies the same rule as delete_expired_ratings in schema.sql. */
class FakeStore implements CleanupStore {
  ratings: Rating[] = [];
  cardsDeleted: string[] = [];
  failCards = false;
  uploadCutoff: Date | null = null;
  staleUploads = 0;
  async deleteExpiredRatings(cutoff: Date, limit: number) {
    const doomed = this.ratings
      .filter((r) => r.created_at < cutoff && !r.claimed && !r.onBoard)
      .sort((a, b) => a.created_at.getTime() - b.created_at.getTime())
      .slice(0, limit);
    this.ratings = this.ratings.filter((r) => !doomed.includes(r));
    return doomed.map((r) => `${r.id}.jpg`);
  }
  async deleteCards(paths: string[]) {
    if (this.failCards) throw new Error("storage down");
    this.cardsDeleted.push(...paths);
  }
  async deleteStaleUploads(cutoff: Date) {
    this.uploadCutoff = cutoff;
    return this.staleUploads;
  }
  add(id: string, age: number, extra: Partial<Rating> = {}) {
    this.ratings.push({ id, created_at: daysAgo(age), claimed: false, onBoard: false, ...extra });
  }
}

describe("cleanup", () => {
  it("deletes old ratings that never joined the board, with their cards, and keeps the rest", async () => {
    const s = new FakeStore();
    s.add("old", KEEP_DAYS + 1);
    s.add("fresh", KEEP_DAYS - 1);
    s.add("old-claimed", 30, { claimed: true });
    s.add("old-on-board", 30, { onBoard: true });
    const result = await cleanup(s, NOW);
    expect(result).toEqual({ ratings_deleted: 1, cards_failed: 0, uploads_deleted: 0 });
    expect(s.cardsDeleted).toEqual(["old.jpg"]);
    expect(s.ratings.map((r) => r.id).sort()).toEqual(["fresh", "old-claimed", "old-on-board"]);
  });

  it("never deletes a rating on the leaderboard, however old", async () => {
    const s = new FakeStore();
    for (let i = 0; i < 5; i++) s.add(`board-${i}`, 400, { onBoard: true });
    expect((await cleanup(s, NOW)).ratings_deleted).toBe(0);
    expect(s.ratings).toHaveLength(5);
  });

  it("uses a cutoff of exactly 7 days", async () => {
    const s = new FakeStore();
    s.add("just-inside", KEEP_DAYS - 0.01);
    s.add("just-outside", KEEP_DAYS + 0.01);
    await cleanup(s, NOW);
    expect(s.ratings.map((r) => r.id)).toEqual(["just-inside"]);
  });

  it("works through a large backlog in batches, up to a limit per run", async () => {
    const s = new FakeStore();
    for (let i = 0; i < 25; i++) s.add(`r${i}`, 10 + i);
    const result = await cleanup(s, NOW, { batch: 10, maxBatches: 2 });
    expect(result.ratings_deleted).toBe(20);
    expect(s.ratings).toHaveLength(5);
    expect((await cleanup(s, NOW, { batch: 10, maxBatches: 2 })).ratings_deleted).toBe(5);
  });

  it("stops at once when there is nothing to delete", async () => {
    const s = new FakeStore();
    s.add("fresh", 1);
    expect(await cleanup(s, NOW)).toEqual({ ratings_deleted: 0, cards_failed: 0, uploads_deleted: 0 });
    expect(s.cardsDeleted).toEqual([]);
  });

  it("counts cards that could not be removed and carries on", async () => {
    const s = new FakeStore();
    s.add("a", 20);
    s.add("b", 21);
    s.failCards = true;
    expect(await cleanup(s, NOW)).toMatchObject({ ratings_deleted: 2, cards_failed: 2 });
  });

  it("clears orphaned uploads older than a day", async () => {
    const s = new FakeStore();
    s.staleUploads = 3;
    const result = await cleanup(s, NOW);
    expect(result.uploads_deleted).toBe(3);
    expect(s.uploadCutoff?.getTime()).toBe(NOW.getTime() - STALE_UPLOAD_HOURS * 3600_000);
  });

  it("still reports the ratings when the uploads step fails", async () => {
    const s = new FakeStore();
    s.add("old", 20);
    s.deleteStaleUploads = async () => {
      throw new Error("list failed");
    };
    expect(await cleanup(s, NOW)).toEqual({ ratings_deleted: 1, cards_failed: 0, uploads_deleted: 0 });
  });
});

describe("isCron", () => {
  const original = process.env.CRON_SECRET;
  afterEach(() => {
    if (original === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = original;
  });
  const req = (authorization?: string) =>
    new Request("https://x.test/api/cron/cleanup", { headers: authorization ? { authorization } : {} });

  it("accepts only the right bearer secret", () => {
    process.env.CRON_SECRET = "s3cret-value";
    expect(isCron(req("Bearer s3cret-value"))).toBe(true);
    expect(isCron(req("Bearer wrong"))).toBe(false);
    expect(isCron(req("s3cret-value"))).toBe(false);
    expect(isCron(req())).toBe(false);
  });

  it("refuses everyone when no secret is set", () => {
    delete process.env.CRON_SECRET;
    expect(isCron(req("Bearer "))).toBe(false);
    expect(isCron(req("Bearer undefined"))).toBe(false);
    expect(isCron(req())).toBe(false);
  });
});
