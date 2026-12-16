import { NextResponse } from "next/server";
import { validClientKey, wholeId } from "@/lib/idea-workspace";
import { cleanReason, normalizeVoteChoice } from "@/lib/idea-votes";
import { missingColumn, supabaseAdmin, publicIdea } from "@/lib/repository";
import { rateLimited } from "@/lib/subscribers";

export const dynamic = "force-dynamic";

function clientIp(request: Request) {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ persisted: false });
  const record = body as Record<string, unknown>;
  if (!validClientKey(record.clientKey)) return NextResponse.json({ error: "That vote could not be saved." }, { status: 400 });
  const postId = wholeId(record.postId);
  if (postId == null) return NextResponse.json({ error: "That vote could not be saved." }, { status: 400 });
  const clientKey = String(record.clientKey);
  if (rateLimited(`vote:${clientKey}`, 40, 10 * 60 * 1000) || rateLimited(`vote-ip:${clientIp(request)}`, 80, 10 * 60 * 1000)) {
    return NextResponse.json({ error: "Please wait a moment and try again." }, { status: 429 });
  }

  const clearing = record.choice == null || record.choice === "";
  const choice = clearing ? null : normalizeVoteChoice(record.choice);
  if (!clearing && !choice) return NextResponse.json({ error: "Choose support, not yet, or abstain." }, { status: 400 });
  const reasonResult = cleanReason(record.reason);
  if (!reasonResult.ok) return NextResponse.json({ error: reasonResult.error }, { status: 400 });
  const reason = choice === "Not yet" ? reasonResult.reason : null;

  const client = supabaseAdmin();
  if (!client) return NextResponse.json({ persisted: false, choice, reason });
  if(!(await publicIdea(postId)))return NextResponse.json({error:"That idea is not public."},{status:404});
  const table = client.schema("shp").from("votes");
  if (!choice) {
    const deleted = await table.delete().eq("client_key", clientKey).eq("post_id", postId);
    return NextResponse.json({ persisted: !deleted.error, choice: null, reason: null });
  }
  const row: Record<string, unknown> = {
    client_key: clientKey,
    post_id: postId,
    choice,
    reason,
    updated_at: new Date().toISOString(),
  };
  let result = await table.upsert(row, { onConflict: "client_key,post_id" });
  if (result.error && missingColumn(result.error.message, "reason")) {
    delete row.reason;
    result = await table.upsert(row, { onConflict: "client_key,post_id" });
  }
  if (result.error) return NextResponse.json({ error: "Could not save that vote." }, { status: 500 });
  return NextResponse.json({ persisted: true, choice, reason });
}
