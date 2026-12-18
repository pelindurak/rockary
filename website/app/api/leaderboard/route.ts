// GET /api/leaderboard: shared spec section 6. Visible entries only, best first.
import { toBoard } from "@/lib/entry";
import { listBoard, supabaseStore } from "@/lib/supabase-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    const entries = toBoard(await listBoard(), (path) => supabaseStore.cardUrl(path));
    return Response.json({ entries }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("leaderboard failed:", error instanceof Error ? error.message : error);
    return Response.json({ status: "error", error_code: "server", message: "Something went wrong. Please try again." }, { status: 500 });
  }
}
