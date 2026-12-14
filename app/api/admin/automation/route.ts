import { after, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminApi } from "../guard";
import { automationDashboard, automationDb, requestPlace, runContentPipeline, saveAutomationSettings } from "@/lib/automation/service";
import { sourceUrl } from "@/lib/automation/web";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;
const confirmSchema = z.object({
  id: z.string().uuid(), host: z.string().trim().min(2).max(160), hostConfirmed: z.literal(true),
  startsAt: z.iso.datetime({ offset: true }), venue: z.string().trim().min(2).max(500),
  online: z.boolean(), joinUrl: z.string().nullable(), sourceUrl: z.string(),
}).superRefine((v, ctx) => {
  if (!Number.isFinite(Date.parse(v.startsAt)) || Date.parse(v.startsAt) <= Date.now() + 3_600_000) ctx.addIssue({ code: "custom", message: "Choose a time at least one hour in the future." });
  try { sourceUrl(v.sourceUrl); if (v.online) sourceUrl(v.joinUrl ?? ""); } catch { ctx.addIssue({ code: "custom", message: "Add valid public HTTPS registration and online meeting links." }); }
});
export async function GET() {
  const auth = await requireAdminApi();
  if (auth.denied) return auth.denied;
  try { return NextResponse.json(await automationDashboard()); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Automation is unavailable." }, { status: 503 }); }
}
export async function POST(request: Request) {
  const auth = await requireAdminApi();
  if (auth.denied) return auth.denied;
  if (request.headers.get("origin") && request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Same-origin request required." }, { status: 403 });
  const body = await request.json().catch(() => null);
  try {
    if (body?.action === "settings") await saveAutomationSettings(body.value);
    else if (body?.action === "target") await requestPlace(body.value);
    else if (body?.action === "run") return NextResponse.json(await runContentPipeline());
    else if (body?.action === "confirm") {
      const payload = confirmSchema.parse(body.value);
      const result = await automationDb().rpc("automation_confirm_meeting", { p_item_id: payload.id, p_payload: payload });
      if (result.error) throw new Error("Could not confirm this meeting. It may already have been processed.");
      after(async () => { try { await runContentPipeline({ mode: "react" }); } catch { console.error("[SHP AI] Meeting promotion wake-up failed."); } });
    } else if (body?.action === "reject") {
      const id = z.string().uuid().parse(body.id);
      const result = await automationDb().from("automation_items").update({ status: "rejected" }).eq("id", id).eq("status", "draft");
      if (result.error) throw new Error("Could not dismiss the proposal.");
    } else if (body?.action === "reconcile") {
      const value = z.object({ id: z.string().uuid(), verifiedNotPublished: z.literal(true) }).parse(body.value);
      const result = await automationDb().from("automation_deliveries").update({ status: "queued", error: null, attempted_at: null })
        .eq("id", value.id).in("status", ["unknown", "failed"]);
      if (result.error) throw new Error("Could not requeue that delivery.");
    } else return NextResponse.json({ error: "Unknown automation action." }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error ? error.message : "Could not update automation." }, { status: 400 });
  }
}
