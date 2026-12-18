// GET /api/cron/cleanup: run daily by Vercel Cron (see vercel.json). Needs CRON_SECRET.
import { isCron } from "@/lib/agent-auth";
import { cleanup } from "@/lib/cleanup";
import { supabaseCleanupStore } from "@/lib/supabase-store";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  if (!isCron(request)) return Response.json({ status: "error", message: "Not allowed." }, { status: 401 });
  try {
    const result = await cleanup(supabaseCleanupStore);
    console.log(`cleanup ${JSON.stringify(result)}`);
    return Response.json({ status: "ok", ...result });
  } catch (error) {
    console.error("cleanup failed:", error instanceof Error ? error.message : error);
    return Response.json({ status: "error", message: "Cleanup failed." }, { status: 500 });
  }
}
