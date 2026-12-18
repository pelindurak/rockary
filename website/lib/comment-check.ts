// Rude-comment check for the leaderboard (shared spec section 6, /api/entry). Asks the same ASI:One model, text only.
export const COMMENT_CHECK_TIMEOUT_MS = 3_000;

const PROMPT =
  "You moderate short comments (5 words max) that players write about where they found a rock. " +
  "Answer with exactly one word: YES if the comment is rude, sexual, hateful, a slur, a threat, or contains personal details; otherwise NO.";

export async function isRudeComment(comment: string): Promise<boolean> {
  const key = process.env.ASI_ONE_API_KEY;
  if (!key) throw new Error("ASI_ONE_API_KEY is not set");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), COMMENT_CHECK_TIMEOUT_MS);
  try {
    const response = await fetch("https://api.asi1.ai/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: process.env.ASI_ONE_MODEL || "asi1-mini",
        temperature: 0,
        max_tokens: 5,
        messages: [
          { role: "system", content: PROMPT },
          { role: "user", content: JSON.stringify(comment) },
        ],
      }),
    });
    if (!response.ok) throw new Error(`ASI:One replied ${response.status}`);
    const body = await response.json();
    const content = body?.choices?.[0]?.message?.content;
    return typeof content === "string" && /^\s*yes/i.test(content);
  } finally {
    clearTimeout(timer);
  }
}
