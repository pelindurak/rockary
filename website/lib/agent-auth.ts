// Checks the X-Agent-Key header against AGENT_KEY. Compares hashes so timing leaks nothing.
import { createHash, timingSafeEqual } from "node:crypto";

export function isAgent(request: Request): boolean {
  const expected = process.env.AGENT_KEY;
  const given = request.headers.get("x-agent-key");
  if (!expected || !given) return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}
