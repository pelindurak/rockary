// Secret checks for server-to-server callers. Compares hashes so timing leaks nothing.
import { createHash, timingSafeEqual } from "node:crypto";

export function sameSecret(given: string | null, expected: string | undefined): boolean {
  if (!expected || !given) return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/** The Fetch.ai agent: X-Agent-Key must match AGENT_KEY. */
export function isAgent(request: Request): boolean {
  return sameSecret(request.headers.get("x-agent-key"), process.env.AGENT_KEY);
}

/** The Vercel cron job: Vercel sends `Authorization: Bearer <CRON_SECRET>`. With CRON_SECRET unset, nobody passes. */
export function isCron(request: Request): boolean {
  const header = request.headers.get("authorization") ?? "";
  return sameSecret(header.startsWith("Bearer ") ? header.slice(7) : null, process.env.CRON_SECRET);
}
