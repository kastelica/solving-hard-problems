import { after, NextResponse } from "next/server";
import { runContentPipeline } from "@/lib/automation/service";
import { wakePendingSignals } from "@/lib/automation/wake";
import { authorizedAutomation } from "@/lib/automation/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!authorizedAutomation(request.headers.get("authorization"), process.env.CRON_SECRET)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") return NextResponse.json({ skipped: true, reason: "Scheduled publishing is production-only." });
  try { const result = await runContentPipeline(); after(wakePendingSignals); return NextResponse.json(result); }
  catch { return NextResponse.json({ error: "Content run failed. Check the automation desk and database migration." }, { status: 500 }); }
}
