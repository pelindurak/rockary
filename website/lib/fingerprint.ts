// A visual fingerprint, so the same photo is recognised after it has been re-saved or resized
// (the website and ASI:One hand the server slightly different copies of one picture).
// A rating's image_hash is "<sha256 of the bytes>:<fingerprint>"; older rows hold the sha256 alone.
import sharp from "sharp";

/** 16 x 16 bits: each says whether a square of the shrunk grey picture is brighter than its neighbour. */
const SIDE = 16;
const BITS = SIDE * SIDE;
/** On the first 33 cards, harshly re-saved copies differed in at most 19 bits and different photos in at least 36. */
export const MAX_DIFFERENT_BITS = 20;
/** A near-blank picture has almost all bits the same, so it would "match" any other one. */
const MIN_DETAIL = 24;

export async function fingerprint(photo: Buffer): Promise<string> {
  const pixels = await sharp(photo)
    .flatten({ background: "#ffffff" })
    .greyscale()
    .resize(SIDE + 1, SIDE, { fit: "fill" })
    .raw()
    .toBuffer();
  const channels = pixels.length / ((SIDE + 1) * SIDE);
  let bits = 0n;
  for (let row = 0; row < SIDE; row++) {
    for (let col = 0; col < SIDE; col++) {
      const at = (row * (SIDE + 1) + col) * channels;
      bits = (bits << 1n) | (pixels[at] > pixels[at + channels] ? 1n : 0n);
    }
  }
  return bits.toString(16).padStart(BITS / 4, "0");
}

function ones(n: bigint): number {
  let count = 0;
  for (; n; n &= n - 1n) count++;
  return count;
}

export function differentBits(a: string, b: string): number {
  return ones(BigInt(`0x${a}`) ^ BigInt(`0x${b}`));
}

/** The stored hash of the same photo: identical bytes first, else the closest-looking one. Null if none. */
export function findMatch(hash: string, stored: string[]): string | null {
  const [sha, print] = hash.split(":");
  const exact = stored.find((other) => other.split(":")[0] === sha);
  if (exact) return exact;
  const detail = ones(BigInt(`0x${print}`));
  if (detail < MIN_DETAIL || detail > BITS - MIN_DETAIL) return null;
  let best: string | null = null;
  let bestBits = MAX_DIFFERENT_BITS + 1;
  for (const other of stored) {
    const theirs = other.split(":")[1];
    if (!theirs) continue;
    const bits = differentBits(print, theirs);
    if (bits < bestBits) [best, bestBits] = [other, bits];
  }
  return best;
}
