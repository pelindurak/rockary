// POST /api/claim: shared spec section 6. Adds a rated rock to the leaderboard.
import { createHash } from "node:crypto";
import blocked from "@/assets/blocked-initials.json";
import { claim, type ClaimResponse } from "@/lib/claim";
import { isRudeComment } from "@/lib/comment-check";
import { supabaseClaimStore } from "@/lib/supabase-store";

export const runtime = "nodejs";
export const maxDuration = 15;
export const dynamic = "force-dynamic";

const blockedSet = new Set((blocked as string[]).map((name) => name.toUpperCase()));

function clientKey(request: Request): string {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  return createHash("sha256").update(`rockary:${ip}`).digest("hex").slice(0, 32);
}

function siteUrl(request: Request): string {
  return (process.env.SITE_URL || new URL(request.url).origin).replace(/\/$/, "");
}

function reply(body: ClaimResponse): Response {
  const status = body.status === "error" ? (body.error_code === "rate_limited" ? 429 : 500) : 200;
  return Response.json(body, { status });
}

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  try {
    return reply(
      await claim(
        { body, clientKey: clientKey(request) },
        { store: supabaseClaimStore, blocked: blockedSet, siteUrl: siteUrl(request), isRude: isRudeComment, log: console.log },
      ),
    );
  } catch (error) {
    console.error("claim failed:", error instanceof Error ? error.message : error);
    return reply({ status: "error", error_code: "server", message: "Something went wrong. Please try again." });
  }
}
