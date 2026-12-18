// The composite card: shared spec section 8b. The rock "wears" a medal PNG.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import sharp, { type OverlayOptions } from "sharp";
import type { RockBox } from "./judge";
import type { Medal } from "./scoring";

export const CARD_SIZE = 1080;
/** JPEG, not PNG: a photo card is about a tenth the size, so it encodes, uploads and loads much faster. */
export const CARD_JPEG_QUALITY = 88;

const MEDAL_FILES: Record<Medal, string> = {
  diamond: "medal-diamond.png",
  gold: "medal-gold.png",
  silver: "medal-silver.png",
  bronze: "medal-bronze.png",
  bad_rock: "medal-bad-rock.png",
};

const PLACEHOLDER_COLORS: Record<Medal, { ribbon: string; medal: string }> = {
  diamond: { ribbon: "#3b6fd1", medal: "#bfe6ff" },
  gold: { ribbon: "#c0392b", medal: "#f2c230" },
  silver: { ribbon: "#2c5aa0", medal: "#c9ced6" },
  bronze: { ribbon: "#1f7a4d", medal: "#c27c3e" },
  bad_rock: { ribbon: "#9a9a9a", medal: "#6e6e6e" },
};

/** A simple V-ribbon medal, used until the real PNGs are in shared/medals/. */
function placeholderSvg(medal: Medal): Buffer {
  const c = PLACEHOLDER_COLORS[medal];
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">
  <polyline points="40,0 512,700 984,0" fill="none" stroke="${c.ribbon}" stroke-width="90" stroke-linejoin="round"/>
  <circle cx="512" cy="820" r="170" fill="${c.medal}" stroke="#00000033" stroke-width="12"/>
  <circle cx="512" cy="820" r="120" fill="none" stroke="#ffffff66" stroke-width="10"/>
</svg>`);
}

const medalCache = new Map<Medal, Buffer>();

export async function medalImage(medal: Medal): Promise<Buffer> {
  const cached = medalCache.get(medal);
  if (cached) return cached;
  const file = join(process.cwd(), "assets", "medals", MEDAL_FILES[medal]);
  const image = existsSync(file) ? readFileSync(file) : await sharp(placeholderSvg(medal)).png().toBuffer();
  medalCache.set(medal, image);
  return image;
}

// Medals are resized per card, so keep the last few sizes. Capped so it can't grow without bound.
const scaledCache = new Map<string, { data: Buffer; height: number }>();
const SCALED_CACHE_MAX = 64;

async function scaledMedal(medal: Medal, width: number): Promise<{ data: Buffer; height: number }> {
  const key = `${medal}:${width}`;
  const hit = scaledCache.get(key);
  if (hit) return hit;
  const { data, info } = await sharp(await medalImage(medal))
    .resize({ width })
    .png()
    .toBuffer({ resolveWithObject: true });
  if (scaledCache.size >= SCALED_CACHE_MAX) scaledCache.delete(scaledCache.keys().next().value!);
  const entry = { data, height: info.height };
  scaledCache.set(key, entry);
  return entry;
}

interface Placement {
  left: number;
  top: number;
  width: number;
}

/** Where the medal goes on the 1080 card, given the rock's box in the original image. */
export function placeMedal(width: number, height: number, box: RockBox | null): { crop: { left: number; top: number; side: number }; medal: Placement } {
  const side = Math.min(width, height);
  const cx = box ? (box.x + box.w / 2) * width : width / 2;
  const cy = box ? (box.y + box.h / 2) * height : height / 2;
  const left = Math.round(Math.min(Math.max(cx - side / 2, 0), width - side));
  const top = Math.round(Math.min(Math.max(cy - side / 2, 0), height - side));
  const crop = { left, top, side };
  const scale = CARD_SIZE / side;

  if (!box || box.w < 0.05) {
    const w = Math.round(0.45 * CARD_SIZE);
    return { crop, medal: { width: w, left: Math.round((CARD_SIZE - w) / 2), top: Math.round(0.62 * CARD_SIZE - w / 2) } };
  }

  const bx = (box.x * width - left) * scale;
  const by = (box.y * height - top) * scale;
  const bw = box.w * width * scale;
  const bh = box.h * height * scale;
  // The medal disc is about 0.375 of the graphic's width, centered 0.79 of the way down it.
  // Size it so the disc is about a third of the rock's width (not too big on a small rock, not
  // huge on a big one), and put the disc on the lower front of the rock so the ribbon drapes over the top.
  const w = Math.round(Math.min(Math.max(0.9 * bw, 0.13 * CARD_SIZE), 0.7 * CARD_SIZE));
  const discY = by + 0.68 * bh;
  const medalTop = Math.min(Math.round(discY - 0.79 * w), CARD_SIZE - w);
  return { crop, medal: { width: w, left: Math.round(bx + bw / 2 - w / 2), top: medalTop } };
}

/**
 * Make the 1080x1080 JPEG card. `photo` must already be upright (EXIF rotation applied),
 * because the rock box was measured on the upright image.
 */
export async function makeCompositeCard(photo: Buffer, box: RockBox | null, medal: Medal): Promise<Buffer> {
  const meta = await sharp(photo).metadata();
  const width = meta.width!;
  const height = meta.height!;
  const { crop, medal: m } = placeMedal(width, height, box);

  const base = sharp(photo)
    .extract({ left: crop.left, top: crop.top, width: crop.side, height: crop.side })
    .resize(CARD_SIZE, CARD_SIZE);

  // sharp can't place an overlay that hangs off the edge, so cut the medal to the visible part.
  const { data: scaled, height: mh } = await scaledMedal(medal, m.width);
  const visLeft = Math.max(m.left, 0);
  const visTop = Math.max(m.top, 0);
  const visRight = Math.min(m.left + m.width, CARD_SIZE);
  const visBottom = Math.min(m.top + mh, CARD_SIZE);

  const layers: OverlayOptions[] = [];
  if (visRight > visLeft && visBottom > visTop) {
    const fullyVisible = visLeft === m.left && visTop === m.top && visRight === m.left + m.width && visBottom === m.top + mh;
    const piece = fullyVisible
      ? scaled
      : await sharp(scaled)
          .extract({ left: visLeft - m.left, top: visTop - m.top, width: visRight - visLeft, height: visBottom - visTop })
          .png()
          .toBuffer();
    layers.push({ input: piece, left: visLeft, top: visTop });
  }
  return base.composite(layers).jpeg({ quality: CARD_JPEG_QUALITY }).toBuffer();
}
