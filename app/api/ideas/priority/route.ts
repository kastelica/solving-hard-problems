import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { cleanUserId, validClientKey, wholeId } from "@/lib/idea-workspace";
import { supabaseAdmin } from "@/lib/repository";
import { rateLimited } from "@/lib/subscribers";

export const dynamic = "force-dynamic";

function clientIp(request: Request) {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ persisted: false });
  const record = body as Record<string, unknown>;
  if (!validClientKey(record.clientKey)) return NextResponse.json({ error: "That pick could not be saved." }, { status: 400 });
  const issueId = wholeId(record.issueId);
  if (issueId == null) return NextResponse.json({ error: "Choose a problem first." }, { status: 400 });
  const clearing = record.postId == null || record.postId === "";
  const postId = clearing ? null : wholeId(record.postId);
  if (!clearing && postId == null) return NextResponse.json({ error: "That idea is missing." }, { status: 400 });
  const clientKey = String(record.clientKey);
  if (rateLimited(`priority:${clientKey}`, 30, 10 * 60 * 1000) || rateLimited(`priority-ip:${clientIp(request)}`, 60, 10 * 60 * 1000)) {
    return NextResponse.json({ error: "Please wait a moment and try again." }, { status: 429 });
  }

  const client = supabaseAdmin();
  if (!client) return NextResponse.json({ persisted: false, postId });
  const shp = client.schema("shp");
  if (postId != null) {
    const { data: post, error } = await shp.from("posts").select("id,issue_id,kind").eq("id", postId).maybeSingle();
    if (error || !post || Number(post.kind) !== 3) return NextResponse.json({ error: "That idea is missing." }, { status: 404 });
    let allowed = Number(post.issue_id) === issueId;
    if (!allowed) {
      const plan = await shp.from("plans").select("targets").eq("post_id", postId).maybeSingle();
      const targets = Array.isArray(plan.data?.targets) ? plan.data.targets.map(Number) : [];
      allowed = targets.includes(issueId);
    }
    if (!allowed) return NextResponse.json({ error: "That idea is for a different problem." }, { status: 400 });
  }

  const table = shp.from("idea_priority");
  if (postId == null) {
    const deleted = await table.delete().eq("issue_id", issueId).eq("client_key", clientKey);
    if (deleted.error) return NextResponse.json({ persisted: false, error: "Could not update that pick." }, { status: deleted.error.message.includes("idea_priority") ? 200 : 500 });
    return NextResponse.json({ persisted: true, postId: null });
  }

  const viewer = await getViewer();
  const saved = await table.upsert(
    { issue_id: issueId, post_id: postId, client_key: clientKey, user_id: cleanUserId(viewer?.id) },
    { onConflict: "issue_id,client_key" },
  );
  if (saved.error) {
    if (saved.error.message.toLowerCase().includes("idea_priority")) return NextResponse.json({ persisted: false, postId });
    return NextResponse.json({ error: "Could not save that pick." }, { status: 500 });
  }
  return NextResponse.json({ persisted: true, postId });
}
