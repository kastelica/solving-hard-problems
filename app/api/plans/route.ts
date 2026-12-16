import { NextResponse } from "next/server";
import { persist } from "@/lib/repository";

export const dynamic = "force-dynamic";

export async function POST() {
  return NextResponse.json({error:"Add an idea from an approved goal so its outcome and context are preserved."},{status:409});
}

export async function PATCH(request: Request) {
  if (!process.env.SUPABASE_URL) return NextResponse.json({ persisted: false });
  const body = await request.json();
  await persist("plans", { post_id: body.postId, stage: body.stage }, "upsert");
  return NextResponse.json({ persisted: true });
}
