import { after, NextResponse } from "next/server";
import { automationDb, runContentPipeline } from "@/lib/automation/service";
import { wakePendingSignals } from "@/lib/automation/wake";
import { authorizedAutomation } from "@/lib/automation/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Database webhook is only a wake-up signal. Work comes from the durable DB queue. */
export async function POST(request: Request) {
  if (!authorizedAutomation(request.headers.get("authorization"), process.env.SHP_REACTION_SECRET)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") return NextResponse.json({ skipped: true, reason: "Database reactions are production-only." });
  try {
    const saved = await automationDb().from("automation_settings").update({ last_reaction_at: new Date().toISOString() }).eq("id", true);
    if (saved.error) throw new Error("Observer is not ready.");
    after(async () => {
      try { await runContentPipeline({ mode: "react" }); }
      catch { console.error("[SHP AI] Database reaction failed. Durable signals remain available for a later run."); }
      await wakePendingSignals();
    });
    return NextResponse.json({ accepted: true }, { status: 202 });
  } catch { return NextResponse.json({ error: "Observer is not configured. Apply the AI migrations." }, { status: 503 }); }
}
