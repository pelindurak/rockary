// POST /api/rate: shared spec section 6.
import { createHash } from "node:crypto";
import { isAgent } from "@/lib/agent-auth";
import { parseHosts } from "@/lib/fetch-photo";
import { judgeWithAsiOne } from "@/lib/judge";
import { ERROR_STATUS } from "@/lib/messages";
import { errorReply, rate, type RateResponse } from "@/lib/rate";
import { supabaseStore } from "@/lib/supabase-store";

export const runtime = "nodejs";
export const maxDuration = 30;
export const dynamic = "force-dynamic";

function clientKey(request: Request): string {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  // Store a hash, never the raw IP.
  return createHash("sha256").update(`rockary:${ip}`).digest("hex").slice(0, 32);
}

function siteUrl(request: Request): string {
  return (process.env.SITE_URL || new URL(request.url).origin).replace(/\/$/, "");
}

function reply(body: RateResponse): Response {
  const status = body.status === "error" ? ERROR_STATUS[body.error_code] : 200;
  return Response.json(body, { status });
}

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return reply(errorReply("bad_image"));
  }
  try {
    const result = await rate(
      { body, source: isAgent(request) ? "asi1" : "web", clientKey: clientKey(request) },
      { store: supabaseStore, judge: judgeWithAsiOne, siteUrl: siteUrl(request), log: console.log, photoHosts: parseHosts(process.env.PHOTO_HOSTS) },
    );
    return reply(result);
  } catch (error) {
    console.error("rate failed:", error instanceof Error ? error.message : error);
    return reply(errorReply("server"));
  }
}
