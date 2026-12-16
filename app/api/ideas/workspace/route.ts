import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { STARTER_STEPS, cleanStepLabel, cleanUserId, missingRelation, starterSteps, supportRole, validClientKey, wholeId, type IdeaStep, type MindNote, type SupportRole } from "@/lib/idea-workspace";
import { normalizeVoteChoice } from "@/lib/idea-votes";
import { supabaseAdmin, publicIdea } from "@/lib/repository";
import { rateLimited } from "@/lib/subscribers";

export const dynamic = "force-dynamic";

function clientIp(request: Request) {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

function mapStep(row: Record<string, unknown>): IdeaStep {
  return {
    id: Number(row.id),
    postId: Number(row.post_id),
    label: String(row.label ?? ""),
    done: row.done === true,
    position: Number(row.position ?? 0),
    suggested: row.suggested === true,
  };
}

async function ideaExists(postId: number) {
  const client = supabaseAdmin();
  if (!client) return { configured: false as const, ok: true };
  const { data, error } = await client.schema("shp").from("posts").select("id,kind").eq("id", postId).maybeSingle();
  if (error && missingRelation(error.message, "posts")) return { configured: false as const, ok: true };
  if (error || !data || Number(data.kind) !== 3) return { configured: true as const, ok: false };
  return { configured: true as const, ok: true };
}

async function supportSnapshot(postId: number, clientKey: string) {
  const client = supabaseAdmin();
  if (!client) return { count: 0, role: null as SupportRole | null };
  const shp = client.schema("shp");
  const [count, mine] = await Promise.all([
    shp.from("idea_supporters").select("id", { count: "exact", head: true }).eq("post_id", postId),
    shp.from("idea_supporters").select("role").eq("post_id", postId).eq("client_key", clientKey).maybeSingle(),
  ]);
  if (count.error && missingRelation(count.error.message, "idea_supporters")) return { count: 0, role: null };
  return { count: count.count ?? 0, role: supportRole(mine.data?.role) };
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const postId = wholeId(url.searchParams.get("postId"));
  const clientKey = url.searchParams.get("client") ?? "";
  if (postId == null) return NextResponse.json({ steps: [], supportCount: 0, role: null, reasons: [] });
  const client = supabaseAdmin();
  if (!client) return NextResponse.json({ steps: [], supportCount: 0, role: null, reasons: [], configured: false });
  if(!(await publicIdea(postId)))return NextResponse.json({error:"That idea is not public."},{status:404});
  const shp = client.schema("shp");
  const stepsQuery = await shp.from("idea_steps").select("id,post_id,label,done,position,suggested").eq("post_id", postId).order("position").order("id");
  const steps = stepsQuery.error ? [] : ((stepsQuery.data ?? []) as Record<string, unknown>[]).map(mapStep);
  const support = validClientKey(clientKey) ? await supportSnapshot(postId, clientKey) : { count: 0, role: null as SupportRole | null };
  const reasonRows = await shp.from("votes").select("choice,reason,updated_at").eq("post_id", postId).order("updated_at", { ascending: false }).limit(40);
  const reasonData = reasonRows.error ? [] : (reasonRows.data ?? []);
  const reasons: MindNote[] = [];
  for (const row of reasonData) {
    if (normalizeVoteChoice(row.choice) !== "Not yet") continue;
    const text = typeof row.reason === "string" ? row.reason.trim() : "";
    if (!text) continue;
    reasons.push({ text, at: String(row.updated_at ?? "") });
    if (reasons.length >= 12) break;
  }
  return NextResponse.json({ steps, supportCount: support.count, role: support.role, reasons });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "That could not be saved." }, { status: 400 });
  const record = body as Record<string, unknown>;
  if (!validClientKey(record.clientKey)) return NextResponse.json({ error: "That could not be saved." }, { status: 400 });
  const postId = wholeId(record.postId);
  if (postId == null) return NextResponse.json({ error: "That idea is missing." }, { status: 400 });
  const clientKey = String(record.clientKey);
  const action = String(record.action ?? "");
  const ip = clientIp(request);
  if (rateLimited(`idea:${clientKey}`, 40, 10 * 60 * 1000) || rateLimited(`idea-ip:${ip}`, 80, 10 * 60 * 1000)) {
    return NextResponse.json({ error: "Please wait a moment and try again." }, { status: 429 });
  }

  if(!(await publicIdea(postId)))return NextResponse.json({error:"That idea is not public."},{status:404});
  const idea = await ideaExists(postId);
  if (!idea.ok) return NextResponse.json({ error: "That idea is missing." }, { status: 404 });
  const client = supabaseAdmin();
  if (!client || !idea.configured) return NextResponse.json({ persisted: false, steps: action === "seed-steps" ? starterSteps(typeof record.doneLabel === "string" ? record.doneLabel : undefined) : undefined });
  const shp = client.schema("shp");
  const viewer = await getViewer();
  const userId = cleanUserId(viewer?.id);

  if (action === "add-step") {
    const label = cleanStepLabel(record.label);
    if (!label.ok) return NextResponse.json({ error: label.error }, { status: 400 });
    const existing = await shp.from("idea_steps").select("id", { count: "exact", head: true }).eq("post_id", postId);
    if (existing.error && missingRelation(existing.error.message, "idea_steps")) return NextResponse.json({ persisted: false });
    if ((existing.count ?? 0) >= 40) return NextResponse.json({ error: "This list is full enough for now." }, { status: 400 });
    const top = await shp.from("idea_steps").select("position").eq("post_id", postId).order("position", { ascending: false }).limit(1);
    const position = top.data?.[0] ? Number(top.data[0].position) + 1 : 0;
    const inserted = await shp
      .from("idea_steps")
      .insert({ post_id: postId, label: label.label, done: false, position, client_key: clientKey, user_id: userId, suggested: false })
      .select("id,post_id,label,done,position,suggested")
      .single();
    if (inserted.error || !inserted.data) return NextResponse.json({ error: "Could not add that step." }, { status: 500 });
    return NextResponse.json({ persisted: true, step: mapStep(inserted.data as Record<string, unknown>) });
  }

  if (action === "toggle-step") {
    const stepId = wholeId(record.stepId, Number.MAX_SAFE_INTEGER);
    if (stepId == null) return NextResponse.json({ error: "That step is missing." }, { status: 400 });
    const done = record.done === true;
    const updated = await shp
      .from("idea_steps")
      .update({ done, updated_at: new Date().toISOString() })
      .eq("id", stepId)
      .eq("post_id", postId)
      .select("id,post_id,label,done,position,suggested")
      .maybeSingle();
    if (updated.error && missingRelation(updated.error.message, "idea_steps")) return NextResponse.json({ persisted: false });
    if (updated.error || !updated.data) return NextResponse.json({ error: "That step is not on this idea." }, { status: 404 });
    return NextResponse.json({ persisted: true, step: mapStep(updated.data as Record<string, unknown>) });
  }

  if (action === "seed-steps") {
    const current = await shp.from("idea_steps").select("id,post_id,label,done,position,suggested").eq("post_id", postId).order("position").order("id");
    if (current.error && missingRelation(current.error.message, "idea_steps")) return NextResponse.json({ persisted: false, steps: starterSteps(typeof record.doneLabel === "string" ? record.doneLabel : undefined) });
    if (current.error) return NextResponse.json({ error: "Could not save those steps." }, { status: 500 });
    if ((current.data ?? []).length) return NextResponse.json({ persisted: true, steps: (current.data as Record<string, unknown>[]).map(mapStep) });
    const doneLabel = typeof record.doneLabel === "string" ? record.doneLabel : "";
    const rows = STARTER_STEPS.map((label, index) => ({
      post_id: postId,
      label,
      done: label === doneLabel,
      position: index,
      suggested: true,
      client_key: clientKey,
      user_id: userId,
    }));
    const inserted = await shp.from("idea_steps").insert(rows).select("id,post_id,label,done,position,suggested");
    if (inserted.error || !inserted.data) return NextResponse.json({ error: "Could not save those steps." }, { status: 500 });
    return NextResponse.json({ persisted: true, steps: (inserted.data as Record<string, unknown>[]).map(mapStep) });
  }

  if (action === "support") {
    const role = record.role == null || record.role === "" ? null : supportRole(record.role);
    if (record.role != null && record.role !== "" && !role) return NextResponse.json({ error: "Choose how you'd help." }, { status: 400 });
    const table = shp.from("idea_supporters");
    const result = role
      ? await table.upsert({ post_id: postId, client_key: clientKey, user_id: userId, role }, { onConflict: "post_id,client_key" })
      : await table.delete().eq("post_id", postId).eq("client_key", clientKey);
    if (result.error && missingRelation(result.error.message, "idea_supporters")) return NextResponse.json({ persisted: false, role, supportCount: role ? 1 : 0 });
    if (result.error) return NextResponse.json({ error: "Could not save that." }, { status: 500 });
    const snapshot = await supportSnapshot(postId, clientKey);
    return NextResponse.json({ persisted: true, role: snapshot.role, supportCount: snapshot.count });
  }

  return NextResponse.json({ error: "That could not be saved." }, { status: 400 });
}
