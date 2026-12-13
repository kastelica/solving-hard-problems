import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/repository";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = await request.json();
  const client = supabaseAdmin();
  if (!client || !body.clientKey) return NextResponse.json({ persisted: false });
  const table = client.schema("shp").from("rsvps");
  const result = body.going
    ? await table.upsert({ client_key: body.clientKey, event_id: body.eventId }, { onConflict: "client_key,event_id" })
    : await table.delete().eq("client_key", body.clientKey).eq("event_id", body.eventId);
  return NextResponse.json({ persisted: !result.error });
}
