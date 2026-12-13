import { NextResponse } from "next/server";
import { persist } from "@/lib/repository";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = await request.json();
  if (!process.env.SUPABASE_URL) return NextResponse.json({ persisted: false });
  const event = body.event;
  await persist("events", {
    id: event.id,
    title: event.title,
    format: event.format,
    starts_at: event.startsAt,
    day_offset: event.dayOffset,
    hour: event.hour,
    minute: event.minute,
    issue_id: event.issueId,
    agenda: event.agenda,
    online: event.online,
    join_url: event.joinUrl,
    illustrative: false,
  });
  if (body.pin) await persist("locations", { id: body.pin.id, label: body.pin.label, lat: body.pin.lat, lng: body.pin.lng, kind: "meeting" });
  return NextResponse.json({ persisted: true });
}
