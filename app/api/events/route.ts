import { NextResponse } from "next/server";
import { missingRelation, validateIdeaMeeting, wholeId } from "@/lib/idea-workspace";
import { missingColumn, persist, supabaseAdmin } from "@/lib/repository";
import { rateLimited } from "@/lib/subscribers";

export const dynamic = "force-dynamic";

function clientIp(request: Request) {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const event = body && typeof body === "object" ? (body as { event?: Record<string, unknown>; pin?: Record<string, unknown> }).event : null;
  if (!event) return NextResponse.json({ error: "That meeting is incomplete." }, { status: 400 });

  const ideaPostId = event.ideaPostId == null || event.ideaPostId === "" ? null : wholeId(event.ideaPostId);
  if (event.ideaPostId != null && event.ideaPostId !== "" && ideaPostId == null) {
    return NextResponse.json({ error: "That idea is missing." }, { status: 400 });
  }

  let title = typeof event.title === "string" ? event.title : "";
  let startsAt = typeof event.startsAt === "string" ? event.startsAt : null;
  let online = event.online === true || event.online === "true" || event.online === 1;
  let joinUrl = typeof event.joinUrl === "string" ? event.joinUrl : null;
  let agenda = typeof event.agenda === "string" ? event.agenda : null;
  let issueId = wholeId(event.issueId);

  if (ideaPostId != null) {
    if (rateLimited(`meet-ip:${clientIp(request)}`, 8, 60 * 60 * 1000)) {
      return NextResponse.json({ error: "Please wait a moment and try again." }, { status: 429 });
    }
    const checked = validateIdeaMeeting({ title, startsAt, online, joinUrl, agenda });
    if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });
    title = checked.meeting.title;
    startsAt = checked.meeting.startsAt;
    online = checked.meeting.online;
    joinUrl = checked.meeting.joinUrl;
    agenda = checked.meeting.agenda;
  }

  if (!process.env.SUPABASE_URL) return NextResponse.json({ persisted: false });

  const client = supabaseAdmin();
  if (ideaPostId != null && client) {
    const { data: post, error } = await client.schema("shp").from("posts").select("id,issue_id,kind").eq("id", ideaPostId).maybeSingle();
    if (error && missingRelation(error.message, "posts")) return NextResponse.json({ persisted: false });
    if (error || !post || Number(post.kind) !== 3) return NextResponse.json({ error: "That idea is missing." }, { status: 404 });
    issueId = Number(post.issue_id);
  }

  if (issueId == null) return NextResponse.json({ error: "Choose a problem for this meeting." }, { status: 400 });
  const format = Number(event.format);
  const safeFormat = Number.isInteger(format) && format >= 0 && format <= 3 ? format : ideaPostId != null ? 1 : 0;
  const row: Record<string, unknown> = {
    id: event.id,
    title,
    format: safeFormat,
    starts_at: startsAt,
    day_offset: Number(event.dayOffset ?? 0),
    hour: Number(event.hour ?? 12),
    minute: Number(event.minute ?? 0),
    issue_id: issueId,
    agenda,
    online,
    join_url: joinUrl,
    illustrative: false,
  };
  if (ideaPostId != null) row.idea_post_id = ideaPostId;

  let saved = await persist("events", row);
  if (!saved.persisted && ideaPostId != null && missingColumn(saved.error, "idea_post_id")) {
    delete row.idea_post_id;
    saved = await persist("events", row);
  }
  if (!saved.persisted) return NextResponse.json({ error: "Could not schedule that meeting." }, { status: 500 });

  const pin = body && typeof body === "object" ? (body as { pin?: Record<string, unknown> }).pin : null;
  if (pin) await persist("locations", { id: pin.id, label: pin.label, lat: pin.lat, lng: pin.lng, kind: "meeting" });
  return NextResponse.json({ persisted: true });
}
