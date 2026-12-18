// The AI judge: shared spec sections 2 and 3.
import { REJECT_CODES, type RejectCode } from "./messages";

export const JUDGE_PROMPT = `You are the judge for Rockary, a rock rating game.
Look at the photo and return ONLY a JSON object with these keys:

{
  "reject_code": null | "not_rock" | "unsafe" | "face_visible" | "too_blurry" | "too_dark" | "many_rocks",
  "shape": number,        // 0-10, one decimal. 10 = very round and smooth, like a river pebble. Lumpy or jagged = low.
  "color": number,        // 0-10, one decimal. Plain grey or brown = 3-4. Several colors, rich or unusual colors = high.
  "pattern": number,      // 0-10, one decimal. No marks = 2-3. Bands, veins, speckles, crystals, fossils, rings = high.
  "size_cm": number | null, // best guess of the rock's longest side in cm, using hands, coins, shoes, grass, tiles etc. for scale. null if there is no clue.
  "rock_box": { "x": number, "y": number, "w": number, "h": number } | null,
                          // the rock's position in the photo as fractions of the image (0-1), x,y = top-left corner
  "comment_hint": string  // max 5 words, max 50 characters, caveman style, about WHERE the rock was found,
                          // guessed from the background. Example: "Rock from beach. Me find."
}

Reject rules (set reject_code, other fields may be 0 or null):
- not_rock: the main subject is not a natural rock, stone, pebble or mineral. Jewelry, cut gems in settings, toys, food, rock-shaped objects, buildings and drawings are not rocks.
- unsafe: nudity, gore, hate symbols, rude gestures, or rude or hateful text.
- face_visible: a human face is clearly visible.
- too_blurry: the rock can't be judged because the photo is blurry.
- too_dark: the rock can't be judged because the photo is too dark.
- many_rocks: there is no single main rock.

Judge only the main rock. Ignore the background when scoring.
Be consistent: the same photo must always get the same scores.`;

export const DEFAULT_HINT = "Me find rock.";

export interface RockBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Verdict =
  | { kind: "rejected"; code: RejectCode }
  | {
      kind: "rock";
      shape: number;
      color: number;
      pattern: number;
      sizeCm: number | null;
      rockBox: RockBox | null;
      commentHint: string;
    };

export class JudgeTimeout extends Error {}

function num(value: unknown): number | null {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

function parseBox(value: unknown): RockBox | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const [x, y, w, h] = [num(v.x), num(v.y), num(v.w), num(v.h)];
  if (x === null || y === null || w === null || h === null) return null;
  if (w <= 0 || h <= 0 || x < 0 || y < 0 || x + w > 1.01 || y + h > 1.01) return null;
  return { x, y, w: Math.min(w, 1 - x), h: Math.min(h, 1 - y) };
}

// Keep the hint within the comment rules (shared spec section 6, /api/claim),
// so the website and agent can submit it unchanged.
export function cleanHint(value: unknown): string {
  if (typeof value !== "string") return DEFAULT_HINT;
  const text = value.replace(/[^A-Za-z0-9 .,!?'-]/g, "").replace(/\s+/g, " ").trim();
  const words = text.split(" ").filter(Boolean).slice(0, 5).join(" ");
  if (!words || words.length > 50) return DEFAULT_HINT;
  return words;
}

/** Parse the model's reply. Anything unusable counts as rejected with code "other". */
export function parseVerdict(content: string): Verdict {
  const start = content.indexOf("{");
  const end = content.lastIndexOf("}");
  if (start < 0 || end <= start) return { kind: "rejected", code: "other" };
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(content.slice(start, end + 1));
  } catch {
    return { kind: "rejected", code: "other" };
  }
  if (!data || typeof data !== "object") return { kind: "rejected", code: "other" };

  const code = data.reject_code;
  if (code !== null && code !== undefined && code !== "") {
    const known = (REJECT_CODES as readonly string[]).includes(String(code));
    return { kind: "rejected", code: known ? (code as RejectCode) : "other" };
  }

  const [shape, color, pattern] = [num(data.shape), num(data.color), num(data.pattern)];
  if (shape === null || color === null || pattern === null) return { kind: "rejected", code: "other" };
  const size = num(data.size_cm);

  return {
    kind: "rock",
    shape,
    color,
    pattern,
    sizeCm: size !== null && size > 0 ? size : null,
    rockBox: parseBox(data.rock_box),
    commentHint: cleanHint(data.comment_hint),
  };
}

/** Ask ASI:One to judge a JPEG. Throws JudgeTimeout after timeoutMs. */
export async function judgeWithAsiOne(jpeg: Buffer, timeoutMs: number): Promise<Verdict> {
  const key = process.env.ASI_ONE_API_KEY;
  if (!key) throw new Error("ASI_ONE_API_KEY is not set");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch("https://api.asi1.ai/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: process.env.ASI_ONE_MODEL || "asi1-mini",
        temperature: 0,
        // The reply is one small JSON object; a cap stops a rambling answer from costing time and money.
        max_tokens: 250,
        messages: [
          { role: "system", content: JUDGE_PROMPT },
          {
            role: "user",
            content: [
              { type: "text", text: "Judge this rock." },
              { type: "image_url", image_url: { url: `data:image/jpeg;base64,${jpeg.toString("base64")}` } },
            ],
          },
        ],
      }),
    });
    if (!response.ok) {
      throw new Error(`ASI:One replied ${response.status}: ${(await response.text()).slice(0, 300)}`);
    }
    const body = await response.json();
    const content = body?.choices?.[0]?.message?.content;
    return parseVerdict(typeof content === "string" ? content : "");
  } catch (error) {
    if (controller.signal.aborted) throw new JudgeTimeout("ASI:One timed out");
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
