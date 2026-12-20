// Draws public/demo/rock-gold-card.jpg: the demo's drawn rock wearing the gold medal, placed by the real card code.
//   node --experimental-strip-types --no-warnings --import ./scripts/register-ts.mjs scripts/demo-card.mjs
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { medalImage, placeMedal } from "../lib/card.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
if (!existsSync(join(root, "assets", "medals", "disc-gold.png"))) await import("./copy-shared.mjs");

const W = 1080, H = 810, S = W / 400;
const ROCK = [
  `<path d="M70 215 C60 160 105 95 170 85 C235 72 305 100 330 160 C348 200 330 228 290 232 L110 234 C85 234 74 228 70 215Z" fill="#8c8479"/>`,
  `<path d="M120 130 C150 105 200 98 245 108 C215 118 170 125 120 130Z" fill="#a9a094"/>`,
  `<path d="M190 190 C230 175 280 178 322 195 C310 222 270 230 230 230 C205 228 190 215 190 190Z" fill="#6d665c"/>`,
  `<circle cx="150" cy="170" r="5" fill="#5e574e"/><circle cx="178" cy="150" r="4" fill="#5e574e"/><circle cx="260" cy="150" r="6" fill="#a9a094"/>`,
  `<path d="M105 190 C150 182 190 196 220 188" stroke="#b9b0a2" stroke-width="5" fill="none" stroke-linecap="round"/>`,
].join("");
const svg = (body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 400 300">${body}</svg>`);
const bg = `<rect width="400" height="300" fill="#6f6256"/><rect y="210" width="400" height="90" fill="#574c42"/><ellipse cx="205" cy="232" rx="150" ry="22" fill="rgba(0,0,0,0.3)"/>`;

const photo = await sharp(svg(bg + ROCK)).jpeg({ quality: 95 }).toBuffer();
const rgbaRock = await sharp(svg(ROCK.replace(/fill="#[0-9a-f]+"/g, 'fill="#fff"'))).ensureAlpha().raw().toBuffer();
const alpha = Buffer.alloc(W * H);
for (let i = 0; i < W * H; i++) alpha[i] = rgbaRock[i * 4 + 3];

// The rock's box, measured from its own outline.
let x0 = W, y0 = H, x1 = 0, y1 = 0;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (alpha[y * W + x] > 127) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
const box = { x: x0 / W, y: y0 / H, w: (x1 - x0) / W, h: (y1 - y0) / H };

// A segmenter that returns the true outline, cropped and scaled like the card.
const segment = async (img, _rect, crop) => {
  const data = await sharp(alpha, { raw: { width: W, height: H, channels: 1 } })
    .extract({ left: crop.left, top: crop.top, width: crop.side, height: crop.side })
    .resize(img.width, img.height).extractChannel(0).raw().toBuffer();
  return { width: img.width, height: img.height, data: new Uint8Array(data) };
};

// Placement from the real card code, but the ribbon is drawn here: steeper arms that run up to the rock's top edge and over it,
// so the medal hangs from the rock like a necklace instead of being stuck on its face.
const p = placeMedal(W, H, box);
const square = await sharp(photo).extract({ left: p.crop.left, top: p.crop.top, width: p.crop.side, height: p.crop.side }).resize(1080, 1080).removeAlpha().raw().toBuffer();
const mask = await segment({ width: 1080, height: 1080 }, null, p.crop);
const { x, y } = p.vertex;
const a = (68 * Math.PI) / 180;
const dx = Math.cos(a) * 3000, dy = Math.sin(a) * 3000;
const pts = `${x - dx},${y - dy} ${x},${y} ${x + dx},${y - dy}`;
const w = p.ribbonWidth, st = Math.round(w * 0.3);
const ribbonSvg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080">
<defs><filter id="sh" x="-10%" y="-10%" width="120%" height="120%"><feDropShadow dx="0" dy="6" stdDeviation="7" flood-color="#000" flood-opacity="0.35"/></filter></defs>
<g filter="url(#sh)" fill="none" stroke-linejoin="miter" stroke-miterlimit="10"><polyline points="${pts}" stroke="#c0392b" stroke-width="${w}"/></g>
<polyline points="${pts}" fill="none" stroke="#f6d365" stroke-width="${st}" stroke-linejoin="miter" stroke-miterlimit="10"/></svg>`);
const rgba = Buffer.alloc(1080 * 1080 * 4);
for (let i = 0; i < mask.data.length; i++) rgba[i * 4 + 3] = mask.data[i];
const soft = await sharp(rgba, { raw: { width: 1080, height: 1080, channels: 4 } }).blur(1.2).png().toBuffer();
const ribbon = await sharp(ribbonSvg).png().toBuffer().then((r) => sharp(r).composite([{ input: soft, blend: "dest-in" }]).png().toBuffer());
const disc = await sharp(await medalImage("gold")).resize({ width: p.medal.width }).png().toBuffer();
const card = await sharp(square, { raw: { width: 1080, height: 1080, channels: 3 } })
  .composite([{ input: ribbon }, { input: disc, left: p.medal.left, top: p.medal.top }]).jpeg({ quality: 92 }).toBuffer();
await sharp(card).resize(720, 720).jpeg({ quality: 88 }).toFile(join(root, "public", "demo", "rock-gold-card.jpg"));
