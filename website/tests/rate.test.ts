import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";
import { CARD_SIZE, makeCompositeCard, placeMedal } from "../lib/card";
import { JudgeTimeout, type Verdict } from "../lib/judge";
import { PHOTO_MAX_BYTES, rate, shrinkPhoto, type Deps, type RatingRow, type Store } from "../lib/rate";

async function photo(width = 800, height = 600, format: "jpeg" | "png" | "webp" = "jpeg"): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: { r: 120, g: 110, b: 100 } } })
    .toFormat(format)
    .toBuffer();
}

const ROCK: Verdict = {
  kind: "rock",
  shape: 9.1,
  color: 8.0,
  pattern: 7.6,
  sizeCm: 6.5,
  rockBox: { x: 0.3, y: 0.3, w: 0.4, h: 0.4 },
  commentHint: "Rock from beach. Me find.",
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
  async insertRating(row: RatingRow) {
    this.rows.set(row.image_hash, row);
    return row;
  }
  async uploadCard(path: string, png: Buffer) {
    this.cards.set(path, png);
  }
  cardUrl(path: string) {
    return `https://cdn.test/cards/${path}`;
  }
  async logRejection(code: string) {
    this.rejections.push(code);
  }
}

let store: FakeStore;
let judgeCalls: number;
function deps(verdict: Verdict | Error = ROCK, extra: Partial<Deps> = {}): Deps {
  return {
    store,
    siteUrl: "https://rockary.test",
    hasJingle: () => false,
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
      overall: 8.7,
      medal: "gold",
      scores: { shape: 9.1, color: 8, size: 10, pattern: 7.6 },
      size_cm: 6.5,
      comment_hint: "Rock from beach. Me find.",
      qualifies: false,
      claim_token: null,
      audio_url: null,
    });
    if (r.status !== "ok") throw new Error();
    expect(r.card_url).toBe(`https://cdn.test/cards/${r.rating_id}.png`);
    const card = await sharp(store.cards.get(`${r.rating_id}.png`)!).metadata();
    expect([card.width, card.height, card.format]).toEqual([CARD_SIZE, CARD_SIZE, "png"]);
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
    expect(second).toEqual(first);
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

  it("limits the web to 10 per hour per client, separately from the agent", async () => {
    const b = await body();
    for (let i = 0; i < 10; i++) await rate({ body: b, source: "web", clientKey: "ip" }, deps());
    expect(await rate({ body: b, source: "web", clientKey: "ip" }, deps())).toMatchObject({ error_code: "rate_limited" });
    expect((await rate({ body: b, source: "web", clientKey: "other" }, deps())).status).toBe("ok");
    expect((await rate({ body: b, source: "asi1", clientKey: "ip" }, deps())).status).toBe("ok");
  });

  it("links the medal jingle when there is one, never for a bad rock", async () => {
    const gold = await rate({ body: await body(), source: "web", clientKey: "ip" }, deps(ROCK, { hasJingle: () => true }));
    expect(gold).toMatchObject({ audio_url: "https://rockary.test/jingles/jingle-gold.mp3" });
    const bad = await rate(
      { body: await body("png"), source: "web", clientKey: "ip" },
      deps({ ...ROCK, shape: 1, color: 1, pattern: 1 }, { hasJingle: () => true }),
    );
    expect(bad).toMatchObject({ medal: "bad_rock", audio_url: null });
  });
});

describe("card", () => {
  it("centres the square crop on the rock and hangs the medal on it", () => {
    const { crop, medal } = placeMedal(1600, 1000, { x: 0.6, y: 0.2, w: 0.3, h: 0.5 });
    expect(crop).toEqual({ left: 600, top: 0, side: 1000 });
    // Rock in card space: x 389..907 (w ~518), y 216..756.
    expect(medal.width).toBe(Math.round(1.1 * 0.3 * 1600 * 1.08));
    expect(Math.abs(medal.left + medal.width / 2 - (0.75 * 1600 - 600) * 1.08)).toBeLessThan(2);
  });

  it("uses the fallback spot for a missing or tiny rock box", () => {
    expect(placeMedal(800, 800, null).medal.width).toBe(486);
    expect(placeMedal(800, 800, { x: 0.5, y: 0.5, w: 0.1, h: 0.1 }).medal.width).toBe(486);
  });

  it("handles medals that hang off the edge of the card", async () => {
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
