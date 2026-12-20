import { NextResponse } from "next/server";
import { authorizedAutomation } from "@/lib/automation/auth";
import { runAuto } from "@/lib/automation/auto";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!authorizedAutomation(request.headers.get("authorization"), process.env.CRON_SECRET)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") return NextResponse.json({ skipped: true, reason: "Scheduled auto mode is production-only." });
  try {
    const result = await runAuto();
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "The auto run failed." }, { status: 500 });
  }
}
