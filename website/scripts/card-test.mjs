// Draws the rock card from your own photo, with no API keys. For checking medal placement.
//
//   node --experimental-strip-types scripts/card-test.mjs <photo> <medal> [x,y,w,h] [out.jpg]
//
// medal: diamond | gold | silver | bronze | bad_rock
// x,y,w,h: the rock's box as fractions of the photo (0 to 1), top left corner and size, like the AI
//          returns. Leave it out to assume a rock in the middle of the photo.
// out: where to write the card. Default: <photo name>-<medal>-card.jpg next to the photo.
import { copyFileSync, existsSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { makeCompositeCard } from "../lib/card.ts";

const MEDALS = ["diamond", "gold", "silver", "bronze", "bad_rock"];
const [photoPath, medal, boxArg, outArg] = process.argv.slice(2);

if (!photoPath || !MEDALS.includes(medal)) {
  console.error("Usage: node --experimental-strip-types scripts/card-test.mjs <photo> <medal> [x,y,w,h] [out.jpg]");
  console.error(`medal is one of: ${MEDALS.join(", ")}`);
  process.exit(1);
}
if (!existsSync(photoPath)) {
  console.error(`No such file: ${photoPath}`);
  process.exit(1);
}

// The card code reads medals from assets/, which the build copies from ../shared.
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
if (!existsSync(join(root, "assets", "medals", "disc-gold.png"))) {
  await import("./copy-shared.mjs");
}

let box = null;
if (boxArg && boxArg !== "-") {
  const n = boxArg.split(",").map(Number);
  if (n.length !== 4 || n.some((v) => !Number.isFinite(v) || v < 0 || v > 1)) {
    console.error("The box must be four numbers from 0 to 1: x,y,w,h");
    process.exit(1);
  }
  box = { x: n[0], y: n[1], w: n[2], h: n[3] };
}

// The server makes the photo upright first, because the rock box is measured on the upright photo.
const upright = await sharp(photoPath).rotate().jpeg({ quality: 92 }).toBuffer();
const card = await makeCompositeCard(upright, box, medal);
const out = outArg ?? join(dirname(photoPath), `${basename(photoPath, extname(photoPath))}-${medal}-card.jpg`);
await sharp(card).toFile(out);
console.log(`Wrote ${out}${box ? "" : " (no rock box: assumed the rock is in the middle)"}`);
