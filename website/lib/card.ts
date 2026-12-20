// The composite card: shared spec section 8. The rock "wears" a medal PNG.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import sharp, { type OverlayOptions } from "sharp";
import type { RockBox } from "./judge";
import { prepareSegmenter, type RockMask, type Segmenter } from "./segment";
import type { Medal } from "./scoring";

export const CARD_SIZE = 1080;
/** JPEG, not PNG: a photo card is about a tenth the size, so it encodes, uploads and loads much faster. */
export const CARD_JPEG_QUALITY = 88;

const DISC_FILES: Record<Medal, string> = {
  diamond: "disc-diamond.png",
  gold: "disc-gold.png",
  silver: "disc-silver.png",
  bronze: "disc-bronze.png",
  bad_rock: "disc-bad-rock.png",
};

/** Size of the disc PNGs (shared/medals/make_medals.py) and where the ribbon arms meet on them (the hanger loop). */
const DISC_W = 468;
const DISC_H = 490;
const ANCHOR = { x: 234, y: 41 };

/** Ribbon and stripe colors, the same as in make_medals.py. */
const RIBBON_COLORS: Record<Medal, { ribbon: string; stripe: string; medal: string }> = {
  diamond: { ribbon: "#5b4fb0", stripe: "#d9f4ff", medal: "#bfe9fa" },
  gold: { ribbon: "#c0392b", stripe: "#f6d365", medal: "#f2b824" },
  silver: { ribbon: "#2d5f9a", stripe: "#e8edf2", medal: "#c3ccd6" },
  bronze: { ribbon: "#2f7a55", stripe: "#efd9b4", medal: "#c47d43" },
  bad_rock: { ribbon: "#8d8a84", stripe: "#a9a6a0", medal: "#86878a" },
};

/** A plain round medal, used until the real PNGs are in shared/medals/. */
function placeholderDisc(medal: Medal): Buffer {
  const c = RIBBON_COLORS[medal];
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${DISC_W}" height="${DISC_H}">
  <rect x="${ANCHOR.x - 40}" y="10" width="80" height="60" rx="20" fill="#7a5a20"/>
  <circle cx="${DISC_W / 2}" cy="240" r="230" fill="${c.medal}" stroke="#00000033" stroke-width="12"/>
</svg>`);
}

const medalCache = new Map<Medal, Buffer>();

/** The medal on its own (no ribbon), at its full size. */
export async function medalImage(medal: Medal): Promise<Buffer> {
  const cached = medalCache.get(medal);
  if (cached) return cached;
  const file = join(process.cwd(), "assets", "medals", DISC_FILES[medal]);
  const image = existsSync(file) ? readFileSync(file) : await sharp(placeholderDisc(medal)).png().toBuffer();
  medalCache.set(medal, image);
  return image;
}

// The disc is resized per card, so keep the last few sizes. Capped so it can't grow without bound.
const scaledCache = new Map<string, Buffer>();
const SCALED_CACHE_MAX = 64;

async function scaledMedal(medal: Medal, width: number): Promise<Buffer> {
  const key = `${medal}:${width}`;
  const hit = scaledCache.get(key);
  if (hit) return hit;
  // Width only: the height follows, so the medal is never stretched.
  const data = await sharp(await medalImage(medal)).resize({ width }).png().toBuffer();
  if (scaledCache.size >= SCALED_CACHE_MAX) scaledCache.delete(scaledCache.keys().next().value!);
  scaledCache.set(key, data);
  return data;
}

/** The ribbon arms leave the join at this angle above the horizontal, one to each side. */
const ARM_ANGLE_DEG = 50;

/** The ribbon is cut at this fraction of the rock's box ellipse. Under 1, so a rounded or irregular rock never has ribbon ends sticking out past its edge. */
const ROCK_CLIP = 0.72;

export interface Placement {
  crop: { left: number; top: number; side: number };
  /** The rock on the card, in card pixels. The ribbon arms end at its edge, as if they went around the back. */
  rock: { x: number; y: number; w: number; h: number };
  /** Where the two ribbon arms meet, in card pixels. */
  vertex: { x: number; y: number };
  /** The medal disc (uniformly scaled), top left corner and width, in card pixels. */
  medal: { left: number; top: number; width: number };
  /** Ribbon thickness. */
  ribbonWidth: number;
}

/**
 * Where the ribbon and medal go on the 1080 card, given the rock's box in the original image.
 * The ribbon arms meet near the middle of the rock and run out to the sides; the medal hangs from the join.
 */
export function placeMedal(width: number, height: number, box: RockBox | null): Placement {
  const side = Math.min(width, height);
  const cx = box ? (box.x + box.w / 2) * width : width / 2;
  const cy = box ? (box.y + box.h / 2) * height : height / 2;
  const left = Math.round(Math.min(Math.max(cx - side / 2, 0), width - side));
  const top = Math.round(Math.min(Math.max(cy - side / 2, 0), height - side));
  const crop = { left, top, side };
  const scale = CARD_SIZE / side;

  // The rock on the card. With no usable box, assume a rock in the middle of the picture.
  let rock = { x: 0.275 * CARD_SIZE, y: 0.4 * CARD_SIZE, w: 0.45 * CARD_SIZE, h: 0.35 * CARD_SIZE };
  if (box && box.w >= 0.05) {
    rock = { x: (box.x * width - left) * scale, y: (box.y * height - top) * scale, w: box.w * width * scale, h: box.h * height * scale };
  }

  // The medal keeps its shape; only its overall size follows the rock, within limits.
  const mw = Math.round(Math.min(Math.max(0.32 * rock.w, 0.13 * CARD_SIZE), 0.22 * CARD_SIZE));
  const s = mw / DISC_W;
  const mh = Math.round(DISC_H * s);
  const mleft = Math.round(Math.min(Math.max(rock.x + rock.w / 2 - ANCHOR.x * s, 0), CARD_SIZE - mw));
  // The join sits a little above the rock's middle, so the medal hangs on the rock's front.
  const wantedTop = rock.y + 0.4 * rock.h - ANCHOR.y * s;
  const mtop = Math.round(Math.min(Math.max(wantedTop, 0), CARD_SIZE - mh));

  return {
    crop,
    rock,
    vertex: { x: mleft + ANCHOR.x * s, y: mtop + ANCHOR.y * s },
    medal: { left: mleft, top: mtop, width: mw },
    ribbonWidth: Math.round(0.34 * mw),
  };
}

/** The two ribbon arms, from the join up and out. Clipped to the rock, so they end at its edge. */
function ribbonSvg(medal: Medal, p: Placement, clipToEllipse: boolean): Buffer {
  const c = RIBBON_COLORS[medal];
  const { x, y } = p.vertex;
  const a = (ARM_ANGLE_DEG * Math.PI) / 180;
  const reach = 3 * CARD_SIZE;
  const dx = Math.cos(a) * reach;
  const dy = Math.sin(a) * reach;
  const v = (sign: number) => `${(x + sign * dx).toFixed(1)},${(y - dy).toFixed(1)}`;
  const f = (n: number) => n.toFixed(1);
  const both = `${v(-1)} ${f(x)},${f(y)} ${v(1)}`;
  const right = `${f(x)},${f(y)} ${v(1)}`;
  const shade = darken(c.ribbon, 0.8);
  const w = p.ribbonWidth;
  const stripe = Math.round(w * 0.3);
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_SIZE}" height="${CARD_SIZE}">
  <defs><filter id="sh" x="-10%" y="-10%" width="120%" height="120%"><feDropShadow dx="0" dy="6" stdDeviation="7" flood-color="#000" flood-opacity="0.35"/></filter></defs>
  <clipPath id="rock"><ellipse cx="${f(p.rock.x + p.rock.w / 2)}" cy="${f(p.rock.y + p.rock.h / 2)}" rx="${f((p.rock.w / 2) * ROCK_CLIP)}" ry="${f((p.rock.h / 2) * ROCK_CLIP)}"/></clipPath>
  <g${clipToEllipse ? ' clip-path="url(#rock)"' : ""}>
  <g filter="url(#sh)" fill="none" stroke-linejoin="miter" stroke-miterlimit="10">
    <polyline points="${both}" stroke="${c.ribbon}" stroke-width="${w}"/>
    <polyline points="${right}" stroke="${shade}" stroke-width="${w}"/>
  </g>
  <g fill="none" stroke-linejoin="miter" stroke-miterlimit="10">
    <polyline points="${both}" stroke="${c.stripe}" stroke-width="${stripe}"/>
  </g>
  </g>
</svg>`);
}

function darken(hex: string, k: number): string {
  const n = (i: number) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k);
  return `rgb(${n(1)},${n(3)},${n(5)})`;
}

/** True if the mask looks like the rock: it covers the join and a sensible part of the box. Otherwise it is ignored. */
export function maskLooksRight(mask: RockMask, p: Placement): boolean {
  const vx = Math.round(p.vertex.x);
  const vy = Math.round(p.vertex.y);
  if (vx < 0 || vy < 0 || vx >= mask.width || vy >= mask.height || !mask.data[vy * mask.width + vx]) return false;
  let on = 0;
  for (let i = 0; i < mask.data.length; i++) if (mask.data[i]) on++;
  const share = on / Math.max(1, p.rock.w * p.rock.h);
  return share > 0.2 && share < 1.3;
}

/** The ribbon with everything outside the rock's outline removed, so it ends at the rock's edge. */
async function ribbonCutAtMask(medal: Medal, p: Placement, mask: RockMask): Promise<Buffer> {
  const rgba = Buffer.alloc(mask.width * mask.height * 4);
  for (let i = 0; i < mask.data.length; i++) rgba[i * 4 + 3] = mask.data[i];
  // A little blur so the cut edge is not jagged.
  const soft = await sharp(rgba, { raw: { width: mask.width, height: mask.height, channels: 4 } }).blur(1.2).png().toBuffer();
  const ribbon = await sharp(ribbonSvg(medal, p, false)).png().toBuffer();
  return sharp(ribbon).composite([{ input: soft, blend: "dest-in" }]).png().toBuffer();
}

/**
 * Make the 1080x1080 JPEG card. `photo` must already be upright (EXIF rotation applied),
 * because the rock box was measured on the upright image.
 * The ribbon is cut at the rock's real outline when `segment` finds it, and at an ellipse around the box otherwise.
 */
export async function makeCompositeCard(photo: Buffer, box: RockBox | null, medal: Medal, segment?: Segmenter): Promise<Buffer> {
  const meta = await sharp(photo).metadata();
  const p = placeMedal(meta.width!, meta.height!, box);

  const square = await sharp(photo)
    .extract({ left: p.crop.left, top: p.crop.top, width: p.crop.side, height: p.crop.side })
    .resize(CARD_SIZE, CARD_SIZE)
    .removeAlpha()
    .raw()
    .toBuffer();

  // Only a real box from the AI is worth segmenting; an assumed rock in the middle is not.
  let ribbon: Buffer | null = null;
  if (box && box.w >= 0.05) {
    const x = Math.max(0, Math.floor(p.rock.x));
    const y = Math.max(0, Math.floor(p.rock.y));
    const rect = { x, y, w: Math.min(CARD_SIZE, Math.ceil(p.rock.x + p.rock.w)) - x, h: Math.min(CARD_SIZE, Math.ceil(p.rock.y + p.rock.h)) - y };
    const cut = segment ?? prepareSegmenter(photo);
    const mask = await cut({ data: square, width: CARD_SIZE, height: CARD_SIZE }, rect, p.crop);
    if (mask && maskLooksRight(mask, p)) ribbon = await ribbonCutAtMask(medal, p, mask);
  }

  const layers: OverlayOptions[] = [
    { input: ribbon ?? ribbonSvg(medal, p, true), left: 0, top: 0 },
    { input: await scaledMedal(medal, p.medal.width), left: p.medal.left, top: p.medal.top },
  ];
  return sharp(square, { raw: { width: CARD_SIZE, height: CARD_SIZE, channels: 3 } })
    .composite(layers)
    .jpeg({ quality: CARD_JPEG_QUALITY })
    .toBuffer();
}
