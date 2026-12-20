// Draws public/demo/rock-gold-card.jpg: the demo's drawn rock wearing the gold medal, placed by the real card code.
//   node --experimental-strip-types --no-warnings --import ./scripts/register-ts.mjs scripts/demo-card.mjs
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { makeCompositeCard } from "../lib/card.ts";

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
const alpha = await sharp(svg(ROCK.replace(/fill="#[0-9a-f]+"/g, 'fill="#fff"'))).ensureAlpha().extractChannel(3).raw().toBuffer();

// The rock's box, measured from its own outline.
let x0 = W, y0 = H, x1 = 0, y1 = 0;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (alpha[y * W + x] > 127) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
const box = { x: x0 / W, y: y0 / H, w: (x1 - x0) / W, h: (y1 - y0) / H };

// A segmenter that returns the true outline, cropped and scaled like the card.
const segment = async (img, _rect, crop) => {
  const data = await sharp(alpha, { raw: { width: W, height: H, channels: 1 } })
    .extract({ left: crop.left, top: crop.top, width: crop.side, height: crop.side })
    .resize(img.width, img.height).raw().toBuffer();
  return { width: img.width, height: img.height, data: new Uint8Array(data) };
};

const card = await makeCompositeCard(photo, box, "gold", segment);
await sharp(card).resize(720, 720).jpeg({ quality: 88 }).toFile(join(root, "public", "demo", "rock-gold-card.jpg"));
console.log("box", box);
