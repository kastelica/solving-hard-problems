import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/repository";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = await request.json();
  const client = supabaseAdmin();
  if (!client || !body.clientKey) return NextResponse.json({ persisted: false });
  await client.schema("shp").from("pledges").delete().eq("client_key", body.clientKey);
  const { error } = await client.schema("shp").from("pledges").insert({ client_key: body.clientKey, amount: body.amount, monthly: body.monthly });
  return NextResponse.json({ persisted: !error });
}

export async function DELETE(request: Request) {
  const body = await request.json();
  const client = supabaseAdmin();
  if (!client || !body.clientKey) return NextResponse.json({ persisted: false });
  const { error } = await client.schema("shp").from("pledges").delete().eq("client_key", body.clientKey);
  return NextResponse.json({ persisted: !error });
}
