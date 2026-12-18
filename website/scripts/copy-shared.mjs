// Copies what the website needs from ../shared before dev and build:
// - medal PNGs into assets/ (read by the API routes)
// - the name blocklist into assets/
// - ../ROCK-SCORING-RULES.md into assets/ (the judge prompt is built from it)
// Missing files are fine: the API draws placeholder medals.
import { cpSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const shared = join(root, "..", "shared");

function copyDir(from, to, ext) {
  mkdirSync(to, { recursive: true });
  if (!existsSync(from)) return 0;
  let n = 0;
  for (const name of readdirSync(from)) {
    if (!name.toLowerCase().endsWith(ext)) continue;
    cpSync(join(from, name), join(to, name));
    n++;
  }
  return n;
}

const medals = copyDir(join(shared, "medals"), join(root, "assets", "medals"), ".png");

const blocklist = join(shared, "blocked-initials.json");
if (existsSync(blocklist)) cpSync(blocklist, join(root, "assets", "blocked-initials.json"));

// The judge builds its prompt from the scoring rules at the repo root.
const rules = join(root, "..", "ROCK-SCORING-RULES.md");
if (existsSync(rules)) cpSync(rules, join(root, "assets", "ROCK-SCORING-RULES.md"));
else console.warn("copy-shared: ROCK-SCORING-RULES.md not found");

console.log(`copy-shared: ${medals} medal PNGs`);
