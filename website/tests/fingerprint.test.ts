import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { differentBits, findMatch, fingerprint, MAX_DIFFERENT_BITS } from "../lib/fingerprint";

/** A picture with blocks of different greys, so it has detail to tell apart. */
async function picture(seed: number): Promise<Buffer> {
  let n = seed;
  const data = Buffer.alloc(16 * 12 * 3);
  for (let i = 0; i < 16 * 12; i++) {
    n = (n * 48271) % 2147483647;
    data.fill(n % 256, i * 3, i * 3 + 3);
  }
  return sharp(data, { raw: { width: 16, height: 12, channels: 3 } }).resize(800, 600).jpeg({ quality: 92 }).toBuffer();
}

describe("fingerprint", () => {
  it("matches a re-saved, smaller copy of a photo, and not another photo", async () => {
    const original = await picture(1);
    const copy = await sharp(original).resize(500).jpeg({ quality: 65 }).toBuffer();
    const [a, b, other] = await Promise.all([original, copy, await picture(2)].map(fingerprint));
    expect(differentBits(a, b)).toBeLessThanOrEqual(MAX_DIFFERENT_BITS);
    expect(differentBits(a, other)).toBeGreaterThan(MAX_DIFFERENT_BITS);
    expect(findMatch(`new:${b}`, [`x:${other}`, `y:${a}`])).toBe(`y:${a}`);
    expect(findMatch(`new:${other}`, [`y:${a}`])).toBeNull();
  });

  it("still matches identical bytes stored before fingerprints", () => {
    expect(findMatch(`abc:${"0".repeat(64)}`, ["abc"])).toBe("abc");
  });

  it("never matches two near-blank pictures by looks", () => {
    const blank = "0".repeat(64);
    expect(findMatch(`new:${blank}`, [`old:${blank}`])).toBeNull();
  });
});
