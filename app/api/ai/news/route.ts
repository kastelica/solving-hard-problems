import { after, NextResponse } from "next/server";
import { authorizedAutomation } from "@/lib/automation/auth";
import { runContentPipeline } from "@/lib/automation/service";
import { wakePendingSignals } from "@/lib/automation/wake";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
export async function POST(request: Request) {
  if (!authorizedAutomation(request.headers.get("authorization"), process.env.SHP_REACTION_SECRET)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") return NextResponse.json({ skipped: true, reason: "Scheduled news research is production-only." });
  after(async () => {
    try { await runContentPipeline({ mode: "news" }); }
    catch { console.error("[SHP AI] News check failed. Queued leads remain durable."); }
    await wakePendingSignals();
  });
  return NextResponse.json({ accepted: true }, { status: 202 });
}
