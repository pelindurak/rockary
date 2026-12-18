// POST /api/upload-url: agent only. Returns a one-time URL for a photo too big to send inside /api/rate.
import { isAgent } from "@/lib/agent-auth";
import { ERROR_STATUS } from "@/lib/messages";
import { errorReply, requestUpload } from "@/lib/rate";
import { supabaseStore } from "@/lib/supabase-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  if (!isAgent(request)) {
    return Response.json({ status: "error", error_code: "unauthorized", message: "Not allowed." }, { status: 401 });
  }
  try {
    const result = await requestUpload(supabaseStore);
    return Response.json(result, { status: result.status === "error" ? ERROR_STATUS[result.error_code] : 200 });
  } catch (error) {
    console.error("upload-url failed:", error instanceof Error ? error.message : error);
    const body = errorReply("server");
    return Response.json(body, { status: ERROR_STATUS.server });
  }
}
