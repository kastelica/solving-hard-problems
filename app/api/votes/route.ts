import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/repository";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = await request.json();
  const client = supabaseAdmin();
  if (!client || !body.clientKey) return NextResponse.json({ persisted: false });
  const { error } = await client.schema("shp").from("votes").upsert({ client_key: body.clientKey, post_id: body.postId, choice: body.choice }, { onConflict: "client_key,post_id" });
  return NextResponse.json({ persisted: !error });
}
