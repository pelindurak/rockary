import { createHash } from "node:crypto";
import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";
import { CARD_SIZE, makeCompositeCard, maskLooksRight, placeMedal } from "../lib/card";
import type { RockMask } from "../lib/segment";
import { JudgeTimeout, type Verdict } from "../lib/judge";
import { AI_LONGEST_SIDE, PHOTO_MAX_BYTES, rate, requestUpload, shrinkPhoto, type BoardResult, type Deps, type RatingRow, type Store } from "../lib/rate";

async function photo(width = 800, height = 600, format: "jpeg" | "png" | "webp" = "jpeg"): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: { r: 120, g: 110, b: 100 } } })
    .toFormat(format)
    .toBuffer();
}

const ROCK: Verdict = {
  kind: "rock",
  color: 8.0,
  shape: 9.1,
  texture: 8.4,
  pattern: 7.6,
  damage: "none",
  rockBox: { x: 0.3, y: 0.3, w: 0.4, h: 0.4 },
  commentHint: "Rock from beach. Me find.",
  reason: "Rich colors and a smooth shape.",
};

class FakeStore implements Store {
  rows = new Map<string, RatingRow>();
  cards = new Map<string, Buffer>();
  rejections: string[] = [];
  hits = new Map<string, number>();
  async allow(bucket: string, max: number) {
    const n = this.hits.get(bucket) ?? 0;
    if (n >= max) return false;
    this.hits.set(bucket, n + 1);
    return true;
  }
  async findRating(hash: string) {
    return this.rows.get(hash) ?? null;
  }
  async listHashes() {
    return [...this.rows.keys()];
  }
  async insertRating(row: RatingRow) {
    this.rows.set(row.image_hash, row);
    return row;
  }
  failCardUpload = false;
  async uploadCard(path: string, png: Buffer) {
    if (this.failCardUpload) throw new Error("storage down");
    this.cards.set(path, png);
  }
  async deleteRating(id: string) {
    for (const [hash, row] of this.rows) if (row.id === id) this.rows.delete(hash);
  }
  cardUrl(path: string) {
    return `https://cdn.test/cards/${path}`;
  }
  async logRejection(code: string) {
    this.rejections.push(code);
  }
  /** What the board says for the next rating; a real board decides in SQL (board_offer in schema.sql). */
  board: BoardResult = { onBoard: true, entryId: "e1", rank: 12, tokenIssued: true };
  offers: Array<{ id: string; hash: string }> = [];
  async boardOffer(id: string, hash: string) {
    this.offers.push({ id, hash });
    return this.board;
  }
  uploads = new Map<string, Buffer>();
  async createUpload(id: string) {
    return { url: `https://upload.test/${id}` };
  }
  async readUpload(id: string) {
    return this.uploads.get(id) ?? null;
  }
  async deleteUpload(id: string) {
    this.uploads.delete(id);
  }
}

let store: FakeStore;
let judgeCalls: number;
function deps(verdict: Verdict | Error = ROCK, extra: Partial<Deps> = {}): Deps {
  return {
    store,
    judge: async () => {
      judgeCalls++;
      if (verdict instanceof Error) throw verdict;
      return verdict;
    },
    ...extra,
  };
}
async function body(format: "jpeg" | "png" | "webp" = "jpeg") {
  return { image_base64: (await photo(800, 600, format)).toString("base64"), mime_type: `image/${format}` };
}

beforeEach(() => {
  store = new FakeStore();
  judgeCalls = 0;
});

describe("rate", () => {
  it("scores a rock, stores a 1080 card and replies with the spec fields", async () => {
    const r = await rate({ body: await body(), source: "web", clientKey: "ip1" }, deps());
    expect(r).toMatchObject({
      status: "ok",
      overall: 8.3,
      medal: "gold",
      scores: { color: 8, shape: 9.1, texture: 8.4, pattern: 7.6 },
      comment_hint: "Rock from beach. Me find.",
      reason: "Rich colors and a smooth shape.",
      on_board: true,
      rank: 12,
      entry_id: "e1",
    });
    if (r.status !== "ok") throw new Error();
    // The server stores only the hash of the edit token, never the token.
    expect(r.edit_token).toBeTruthy();
    expect(store.offers).toEqual([{ id: r.rating_id, hash: createHash("sha256").update(r.edit_token!).digest("hex") }]);
    expect(JSON.stringify([...store.rows.values()])).not.toContain(r.edit_token!);
    expect(r.card_url).toBe(`https://cdn.test/cards/${r.rating_id}.jpg`);
    const card = await sharp(store.cards.get(`${r.rating_id}.jpg`)!).metadata();
    expect([card.width, card.height, card.format]).toEqual([CARD_SIZE, CARD_SIZE, "jpeg"]);
  });

  it("never puts a bad rock on the board", async () => {
    const r = await rate({ body: await body(), source: "web", clientKey: "ip" }, deps({ ...ROCK, color: 1, shape: 1, texture: 1, pattern: 1 }));
    expect(r).toMatchObject({ status: "ok", medal: "bad_rock", on_board: false, rank: null, edit_token: null });
    expect(store.offers).toHaveLength(0);
  });

  it("reports a rock the board turned down as not on the board", async () => {
    store.board = { onBoard: false, entryId: null, rank: null, tokenIssued: false };
    const r = await rate({ body: await body(), source: "web", clientKey: "ip" }, deps());
    expect(r).toMatchObject({ status: "ok", on_board: false, rank: null, entry_id: null, edit_token: null });
  });

  it("does not call a rock past 100th place listed", async () => {
    store.board = { onBoard: true, entryId: "e1", rank: 101, tokenIssued: true };
    const r = await rate({ body: await body(), source: "web", clientKey: "ip" }, deps());
    expect(r).toMatchObject({ on_board: false, rank: null, edit_token: null });
  });
  it("sends no edit token once the entry has a real name", async () => {
    store.board = { onBoard: true, entryId: "e1", rank: 3, tokenIssued: false };
    const r = await rate({ body: await body(), source: "web", clientKey: "ip" }, deps());
    expect(r).toMatchObject({ on_board: true, rank: 3, edit_token: null, edit_expires_at: null });
  });

  it("checks the board again for a repeat photo, with a fresh edit token", async () => {
    const first = await rate({ body: await body(), source: "web", clientKey: "ip" }, deps());
    const again = await rate({ body: await body(), source: "web", clientKey: "ip" }, deps());
    if (first.status !== "ok" || again.status !== "ok") throw new Error();
    expect(judgeCalls).toBe(1);
    expect(again.edit_token).toBeTruthy();
    expect(again.edit_token).not.toBe(first.edit_token);
    expect(store.offers).toHaveLength(2);
  });

  it("still rates when the board is down", async () => {
    store.boardOffer = async () => {
      throw new Error("db down");
    };
    const r = await rate({ body: await body(), source: "web", clientKey: "ip" }, deps());
    expect(r).toMatchObject({ status: "ok", on_board: false, edit_token: null });
  });

  it("shows the AI a smaller copy than the card uses", async () => {
    let seen = 0;
    const big = { image_base64: (await photo(3000, 2000)).toString("base64") };
    const judge = async (jpeg: Buffer) => {
      const m = await sharp(jpeg).metadata();
      seen = Math.max(m.width!, m.height!);
      return ROCK;
    };
    const r = await rate({ body: big, source: "web", clientKey: "ip" }, deps(ROCK, { judge }));
    expect(r.status).toBe("ok");
    expect(seen).toBe(AI_LONGEST_SIDE);
  });

  it("logs one timing line per rating with no photo data", async () => {
    const lines: string[] = [];
    await rate({ body: await body(), source: "web", clientKey: "ip" }, deps(ROCK, { log: (l) => lines.push(l) }));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^rate timing ms \{.*"ai":\d+.*"total":\d+/);
  });

  it("accepts PNG and WebP", async () => {
    for (const f of ["png", "webp"] as const) {
      const r = await rate({ body: await body(f), source: "web", clientKey: "ip" }, deps());
      expect(r.status).toBe("ok");
    }
  });

  it("returns the same result for the same photo without asking the AI again", async () => {
    const b = await body();
    const first = await rate({ body: b, source: "web", clientKey: "ip" }, deps());
    const second = await rate({ body: b, source: "asi1", clientKey: "ip" }, deps());
    // Same result, except a repeat gets a fresh edit token (shared spec section 6).
    expect({ ...second, edit_token: null, edit_expires_at: null }).toEqual({ ...first, edit_token: null, edit_expires_at: null });
    expect(judgeCalls).toBe(1);
  });

  it("removes the saved rating when the card can't be stored, so a repeat is rated afresh", async () => {
    store.failCardUpload = true;
    const b = await body();
    await expect(rate({ body: b, source: "web", clientKey: "ip" }, deps())).rejects.toThrow("storage down");
    expect(store.rows.size).toBe(0);
    store.failCardUpload = false;
    expect((await rate({ body: b, source: "web", clientKey: "ip" }, deps())).status).toBe("ok");
  });

  it("matches the same photo even when its metadata differs", async () => {
    const plain = await photo();
    const tagged = await sharp(plain).withMetadata({ exif: { IFD0: { Copyright: "me" } } }).jpeg().toBuffer();
    expect(tagged.equals(plain)).toBe(false);
    const first = await rate({ body: { image_base64: plain.toString("base64") }, source: "web", clientKey: "ip" }, deps());
    const second = await rate({ body: { image_base64: tagged.toString("base64") }, source: "web", clientKey: "ip" }, deps());
    // Same result, except a repeat gets a fresh edit token (shared spec section 6).
    expect({ ...second, edit_token: null, edit_expires_at: null }).toEqual({ ...first, edit_token: null, edit_expires_at: null });
    expect(judgeCalls).toBe(1);
  });

  it("passes rejections through with the fixed text and logs them", async () => {
    const r = await rate({ body: await body(), source: "asi1", clientKey: "x" }, deps({ kind: "rejected", code: "face_visible" }));
    expect(r).toEqual({ status: "rejected", reject_code: "face_visible", message: "Face visible." });
    expect(store.rejections).toEqual(["face_visible"]);
  });

  it("rejects bad images", async () => {
    for (const b of [null, {}, { image_base64: "aGVsbG8=" }, { image_base64: 5 }]) {
      const r = await rate({ body: b, source: "web", clientKey: "ip" }, deps());
      expect(r).toMatchObject({ status: "error", error_code: "bad_image", message: "Use a JPG, PNG or WebP photo under 8 MB." });
    }
  });

  it("maps an AI timeout to the timeout error", async () => {
    const r = await rate({ body: await body(), source: "web", clientKey: "ip" }, deps(new JudgeTimeout("slow")));
    expect(r).toMatchObject({ status: "error", error_code: "timeout" });
  });

  it("limits the web to 10 per minute per client, separately from the agent", async () => {
    const b = await body();
    for (let i = 0; i < 10; i++) await rate({ body: b, source: "web", clientKey: "ip" }, deps());
    expect(await rate({ body: b, source: "web", clientKey: "ip" }, deps())).toMatchObject({ error_code: "rate_limited" });
    expect((await rate({ body: b, source: "web", clientKey: "other" }, deps())).status).toBe("ok");
    expect((await rate({ body: b, source: "asi1", clientKey: "ip" }, deps())).status).toBe("ok");
  });
});

describe("card", () => {
  it("centres the square crop on the rock and meets the ribbon arms in the middle of it", () => {
    const { crop, vertex, medal } = placeMedal(1600, 1000, { x: 0.6, y: 0.2, w: 0.3, h: 0.5 });
    expect(crop).toEqual({ left: 600, top: 0, side: 1000 });
    // Rock in card space: x 389..907 (w ~518), y 216..756. The medal is 0.32 of the rock's width.
    expect(medal.width).toBe(Math.round(0.32 * 0.3 * 1600 * 1.08));
    expect(Math.abs(vertex.x - (0.75 * 1600 - 600) * 1.08)).toBeLessThan(2);
    expect(vertex.y).toBeGreaterThan(216);
    expect(vertex.y).toBeLessThan(756);
  });

  it("keeps the medal's shape and keeps it on the card", () => {
    for (const box of [null, { x: 0, y: 0.9, w: 1, h: 0.1 }, { x: 0.45, y: 0.45, w: 0.06, h: 0.05 }]) {
      const { medal } = placeMedal(1000, 1000, box);
      expect(medal.left).toBeGreaterThanOrEqual(0);
      expect(medal.top).toBeGreaterThanOrEqual(0);
      expect(medal.left + medal.width).toBeLessThanOrEqual(CARD_SIZE);
      expect(medal.top + Math.round((medal.width * 490) / 468)).toBeLessThanOrEqual(CARD_SIZE);
      expect(medal.width).toBeGreaterThanOrEqual(Math.round(0.13 * CARD_SIZE));
      expect(medal.width).toBeLessThanOrEqual(Math.round(0.22 * CARD_SIZE));
    }
  });

  it("uses the middle of the picture for a missing or tiny rock box", () => {
    const missing = placeMedal(800, 800, null);
    const tiny = placeMedal(800, 800, { x: 0.5, y: 0.5, w: 0.04, h: 0.04 });
    expect(tiny.vertex).toEqual(missing.vertex);
    expect(Math.abs(missing.vertex.x - CARD_SIZE / 2)).toBeLessThan(2);
  });

  it("cuts the ribbon at the rock's outline when the model finds one, and ignores a mask that misses the join", async () => {
    const box = { x: 0.2, y: 0.2, w: 0.6, h: 0.6 };
    const placement = placeMedal(1000, 1000, box);
    const maskOf = (x0: number, x1: number): RockMask => {
      const data = new Uint8Array(CARD_SIZE * CARD_SIZE);
      for (let y = Math.round(placement.rock.y); y < placement.rock.y + placement.rock.h; y++) for (let x = x0; x < x1; x++) data[y * CARD_SIZE + x] = 255;
      return { width: CARD_SIZE, height: CARD_SIZE, data };
    };
    const rockLeft = Math.round(placement.rock.x);
    const rockRight = Math.round(placement.rock.x + placement.rock.w);
    const whole = maskOf(rockLeft, rockRight); // covers the join
    const side = maskOf(rockRight - 40, rockRight); // a sliver at the edge: misses the join
    expect(maskLooksRight(whole, placement)).toBe(true);
    expect(maskLooksRight(side, placement)).toBe(false);

    const flat = await photo(1000, 1000);
    const plain = await makeCompositeCard(flat, box, "gold", () => Promise.resolve(null));
    const withMask = await makeCompositeCard(flat, box, "gold", () => Promise.resolve(whole));
    const withBadMask = await makeCompositeCard(flat, box, "gold", () => Promise.resolve(side));
    expect(withMask.equals(plain)).toBe(false);
    expect(withBadMask.equals(plain)).toBe(true);
  });

  it("keeps the card when the model returns nothing or throws away its mask", async () => {
    const png = await makeCompositeCard(await photo(800, 600), { x: 0.3, y: 0.3, w: 0.4, h: 0.4 }, "silver", () => Promise.resolve(null));
    const meta = await sharp(png).metadata();
    expect([meta.width, meta.height]).toEqual([CARD_SIZE, CARD_SIZE]);
  });

  it("makes a card of the right size, also for a rock at the edge", async () => {
    const png = await makeCompositeCard(await photo(1000, 1000), { x: 0, y: 0.9, w: 1, h: 0.1 }, "diamond");
    const meta = await sharp(png).metadata();
    expect([meta.width, meta.height]).toEqual([CARD_SIZE, CARD_SIZE]);
  });
});

describe("shrinkPhoto", () => {
  it("brings a big noisy photo under 800 KB, upright and in proportion", async () => {
    const noise = Buffer.alloc(3000 * 2000 * 3);
    for (let i = 0; i < noise.length; i++) noise[i] = (i * 2654435761) >>> 24;
    const big = await sharp(noise, { raw: { width: 3000, height: 2000, channels: 3 } }).jpeg({ quality: 95 }).toBuffer();
    expect(big.length).toBeGreaterThan(PHOTO_MAX_BYTES);
    const small = await shrinkPhoto(big);
    const meta = await sharp(small).metadata();
    expect(small.length).toBeLessThanOrEqual(PHOTO_MAX_BYTES);
    expect(meta.format).toBe("jpeg");
    expect(Math.abs(meta.width! / meta.height! - 1.5)).toBeLessThan(0.02);
  });
});

describe("big photos uploaded by the agent", () => {
  const ID = "123e4567-e89b-42d3-a456-426614174000";

  it("hands out an upload slot with a fresh id", async () => {
    const r = await requestUpload(store);
    if (r.status !== "ok") throw new Error();
    expect(r.image_path).toMatch(/^[0-9a-f-]{36}$/);
    expect(r.upload_url).toBe(`https://upload.test/${r.image_path}`);
  });

  it("rates a photo from image_path, then deletes it", async () => {
    store.uploads.set(ID, await photo());
    const r = await rate({ body: { image_path: ID }, source: "asi1", clientKey: "x" }, deps());
    expect(r.status).toBe("ok");
    expect(store.uploads.has(ID)).toBe(false);
  });

  it("deletes the upload as soon as it is read, before the AI is asked", async () => {
    store.uploads.set(ID, await photo());
    let present: boolean | null = null;
    await rate(
      { body: { image_path: ID }, source: "asi1", clientKey: "x" },
      deps(ROCK, { judge: async () => { present = store.uploads.has(ID); return ROCK; } }),
    );
    expect(present).toBe(false);
  });

  it("deletes the upload even when the photo is rejected or the AI times out", async () => {
    for (const verdict of [{ kind: "rejected", code: "not_rock" } as Verdict, new JudgeTimeout("slow")]) {
      store.uploads.set(ID, await photo());
      await rate({ body: { image_path: ID }, source: "asi1", clientKey: "x" }, deps(verdict));
      expect(store.uploads.has(ID)).toBe(false);
    }
  });

  it("refuses image_path from the website", async () => {
    store.uploads.set(ID, await photo());
    const r = await rate({ body: { image_path: ID }, source: "web", clientKey: "ip" }, deps());
    expect(r).toMatchObject({ status: "error", error_code: "bad_image" });
    expect(store.uploads.has(ID)).toBe(true);
  });

  it("refuses paths that are not upload ids", async () => {
    for (const image_path of ["../cards/x.png", "other.png", "", 5, null]) {
      const r = await rate({ body: { image_path }, source: "asi1", clientKey: "x" }, deps());
      expect(r).toMatchObject({ status: "error", error_code: "bad_image" });
    }
  });

  it("refuses a missing or non-image upload", async () => {
    expect(await rate({ body: { image_path: ID }, source: "asi1", clientKey: "x" }, deps())).toMatchObject({ error_code: "bad_image" });
    store.uploads.set(ID, Buffer.from("not an image"));
    expect(await rate({ body: { image_path: ID }, source: "asi1", clientKey: "x" }, deps())).toMatchObject({ error_code: "bad_image" });
  });
});

describe("photos fetched from a link by the agent", () => {
  const LINK = "https://photos.example.com/a.jpg";

  it("rates a photo downloaded from image_url, passing the allowed hosts along", async () => {
    const seen: { hosts?: string[]; url?: unknown } = {};
    const bytes = await photo();
    const fetchPhoto = async (url: unknown, hosts: string[]) => {
      seen.url = url;
      seen.hosts = hosts;
      return bytes;
    };
    const r = await rate(
      { body: { image_url: LINK }, source: "asi1", clientKey: "x" },
      deps(ROCK, { fetchPhoto, photoHosts: ["photos.example.com"] }),
    );
    expect(r.status).toBe("ok");
    expect(seen).toEqual({ url: LINK, hosts: ["photos.example.com"] });
  });

  it("refuses image_url from the website without fetching anything", async () => {
    let calls = 0;
    const fetchPhoto = async () => {
      calls++;
      return await photo();
    };
    const r = await rate({ body: { image_url: LINK }, source: "web", clientKey: "ip" }, deps(ROCK, { fetchPhoto, photoHosts: ["photos.example.com"] }));
    expect(r).toMatchObject({ status: "error", error_code: "bad_image" });
    expect(calls).toBe(0);
  });

  it("says bad_image when the link can't be fetched or isn't an image", async () => {
    for (const result of [null, Buffer.from("not an image")]) {
      const r = await rate(
        { body: { image_url: LINK }, source: "asi1", clientKey: "x" },
        deps(ROCK, { fetchPhoto: async () => result, photoHosts: ["photos.example.com"] }),
      );
      expect(r).toMatchObject({ status: "error", error_code: "bad_image" });
    }
    expect(judgeCalls).toBe(0);
  });

  it("logs why a link was refused, with no link in it", async () => {
    const lines: string[] = [];
    const fetchPhoto = async (_u: unknown, _h: string[], _m: number, onRefuse?: (r: string) => void) => {
      onRefuse?.("http_403");
      return null;
    };
    await rate(
      { body: { image_url: LINK }, source: "asi1", clientKey: "x" },
      deps(ROCK, { fetchPhoto, photoHosts: ["photos.example.com"], log: (l) => lines.push(l) }),
    );
    expect(lines).toContain("photo link refused: http_403");
    expect(lines.join("\n")).not.toContain("photos.example.com");
  });

  it("logs when the download is not an image", async () => {
    const lines: string[] = [];
    await rate(
      { body: { image_url: LINK }, source: "asi1", clientKey: "x" },
      deps(ROCK, { fetchPhoto: async () => Buffer.from("<html>"), photoHosts: ["photos.example.com"], log: (l) => lines.push(l) }),
    );
    expect(lines).toContain("photo link refused: not_a_jpeg_png_or_webp");
  });

  it("does not use up the rate limit when the link is refused", async () => {
    await rate({ body: { image_url: LINK }, source: "asi1", clientKey: "x" }, deps(ROCK, { fetchPhoto: async () => null }));
    expect(store.hits.get("agent") ?? 0).toBe(0);
  });
});
