import { NextResponse, after } from "next/server";
import { z } from "zod";
import { requireAdminApi } from "../guard";
import { brainDashboard, fetchNewsNow, saveNewsSource } from "@/lib/automation/brain-admin";
import { automationDb, runContentPipeline } from "@/lib/automation/service";
import { wakePendingSignals } from "@/lib/automation/wake";
import { newsReviewReadiness } from "@/lib/automation/news-review";
import { activityFilters, reviewFailure } from "@/lib/automation/console";
import { saveAdminArticleChoice } from "@/lib/automation/article-draft";
import { autoStatus, runAuto, setAutoEnabled } from "@/lib/automation/auto";
import { approveQueueItem, discardQueueItem, editQueueItem } from "@/lib/automation/review-queue";
import { previewNewsArticle } from "@/lib/automation/preview";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;
export async function GET(request: Request) {
  const auth = await requireAdminApi(); if (auth.denied) return auth.denied;
  try { const status = z.enum(activityFilters).parse(new URL(request.url).searchParams.get("status") || "all"); return NextResponse.json(await brainDashboard({ status })); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "SHP AI is unavailable." }, { status: 503 }); }
}
export async function POST(request: Request) {
  const auth = await requireAdminApi(); if (auth.denied) return auth.denied;
  if (request.headers.get("origin") && request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Same-origin request required." }, { status: 403 });
  const body = await request.json().catch(() => null);
  try {
    const db = automationDb();
    if (body?.action === "apply") {
      const value = z.object({
        articleId: z.string().uuid(),
        outcome: z.enum(["new", "attach", "skip"]),
        issueId: z.number().int().positive().nullable().optional(),
        reason: z.string().max(500).optional(),
        proposal: z.object({
          title: z.string().max(180), question: z.string().max(400), summary: z.string().max(1600), category: z.string().max(60),
          whyNow: z.string().max(700), rootCauses: z.string().max(700), geoLevel: z.enum(["city", "state", "country", "global"]),
          city: z.string().max(120).nullable(), state: z.string().max(120).nullable(), country: z.string().max(120).nullable(),
          sourceUrl: z.string().max(500), sourceTitle: z.string().max(200),
        }).nullable().optional(),
      }).parse(body);
      const saved = await saveAdminArticleChoice(db, { articleId: value.articleId, outcome: value.outcome, issueId: value.issueId ?? null, proposal: value.proposal ?? null, reason: value.reason || "" });
      return NextResponse.json({ ok: true, ...saved });
    } else if (body?.action === "preview") {
      const id = z.string().uuid().parse(body.articleId);
      try { return NextResponse.json({ preview: await previewNewsArticle(id) }); }
      catch (error) { return NextResponse.json({ error: reviewFailure(error) }, { status: 502 }); }
    } else if (body?.action === "reviewApprove" || body?.action === "reviewDiscard" || body?.action === "reviewEdit") {
      const value = z.object({ type: z.enum(["problem", "goal", "idea", "comment", "meeting"]), id: z.string().min(1), title: z.string().optional(), body: z.string().optional() }).parse(body);
      const result = body.action === "reviewApprove" ? await approveQueueItem(db, value.type, value.id)
        : body.action === "reviewDiscard" ? await discardQueueItem(db, value.type, value.id)
        : await editQueueItem(db, value.type, value.id, value.title || "", value.body || "");
      if ("saved" in result && result.saved === false) return NextResponse.json({ error: "error" in result ? result.error : "Could not update that draft." }, { status: 400 });
    } else if (body?.action === "auto") {
      await setAutoEnabled(z.boolean().parse(body.enabled));
    } else if (body?.action === "autoRun") {
      const status = await autoStatus();
      if (!status.ready) throw new Error("Apply migration shp_013_auto_mode.sql before running Auto.");
      if (!status.enabled) return NextResponse.json({ skipped: true, reason: "Turn Auto on before running it." });
      after(async () => { try { await runAuto(); } catch (error) { console.error("[SHP AI] Auto run failed.", error instanceof Error ? error.message : ""); } });
      return NextResponse.json({ accepted: true }, { status: 202 });
    } else if (body?.action === "publishing") {
      const enabled = z.boolean().parse(body.enabled);
      const saved = await db.from("automation_settings").update({ enabled, updated_at: new Date().toISOString() }).eq("id", true);
      if (saved.error) throw new Error("Could not change publishing. Try again.");
    } else if (body?.action === "source") await saveNewsSource(body.value);
    else if (body?.action === "sourceToggle") {
      const value = z.object({ id: z.string().uuid(), enabled: z.boolean() }).parse(body.value);
      const saved = await db.from("news_sources").update({ enabled: value.enabled }).eq("id", value.id);
      if (saved.error) throw new Error("Could not update the source.");
    } else if (body?.action === "settings") {
      const value = z.object({ reactive: z.boolean(), news: z.boolean() }).parse(body.value);
      const saved = await db.from("automation_settings").update({ reactive_enabled: value.reactive, news_enabled: value.news }).eq("id", true);
      if (saved.error) throw new Error("Could not update the observer.");
    } else if (body?.action === "fetch") {
      const notes = await fetchNewsNow();
      after(wakePendingSignals);
      return NextResponse.json({ ok: true, notes });
    } else if (body?.action === "react") {
      const state = await brainDashboard();
      const reason = newsReviewReadiness({ enabled: state.settings.enabled,
        locked: Boolean(state.settings.lock_until && Date.parse(state.settings.lock_until) > Date.now()),
        remaining: state.settings.daily_limit - state.counts.today, pending: state.counts.pending });
      if (reason) return NextResponse.json({ skipped: true, reason });
      if (state.counts.inspectedToday >= 40) return NextResponse.json({ skipped: true, reason: "The daily queue review limit of 40 checks is used. Pending work is saved until the next UTC day; private previews remain available." });
      if (!state.counts.eligiblePending) return NextResponse.json({ skipped: true, reason: "The waiting items belong to a paused news or community input. Enable it under Publishing & setup." });
      const eligible = await db.rpc("brain_should_wake");
      if (eligible.error) throw new Error("Could not check the review queue.");
      if (!eligible.data) return NextResponse.json({ skipped: true, reason: "No work is eligible right now. Check the news/community switches under Automation; the daily inspection limit may also have been reached." });
      after(async () => { try { await runContentPipeline({ mode: "react" }); } catch { console.error("[SHP AI] Manual reaction failed."); } await wakePendingSignals(); });
      return NextResponse.json({ accepted: true }, { status: 202 });
    } else if (body?.action === "retry") {
      const id = z.number().int().positive().parse(body.id);
      const saved = await db.from("brain_events").update({ status: "pending", attempts: 0, claim_run: null, error: null }).eq("id", id).eq("status", "failed");
      if (saved.error) throw new Error("Could not requeue the signal.");
    } else return NextResponse.json({ error: "Unknown SHP AI action." }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error ? error.message : "Could not complete the action." }, { status: 400 });
  }
}
