// POST /api/entry: shared spec section 6. Sets the name and comment of a rock that is already on the leaderboard.
import { createHash } from "node:crypto";
import blocked from "@/assets/blocked-initials.json";
import { isAgent } from "@/lib/agent-auth";
import { updateEntry, type EntryResponse } from "@/lib/entry";
import { isRudeComment } from "@/lib/comment-check";
import { supabaseEntryStore } from "@/lib/supabase-store";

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

function reply(body: EntryResponse): Response {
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
      await updateEntry(
        { body, clientKey: clientKey(request), agent: isAgent(request) },
        { store: supabaseEntryStore, blocked: blockedSet, siteUrl: siteUrl(request), isRude: isRudeComment, log: console.log },
      ),
    );
  } catch (error) {
    console.error("entry failed:", error instanceof Error ? error.message : error);
    return reply({ status: "error", error_code: "server", message: "Something went wrong. Please try again." });
  }
}
