import { NextResponse } from "next/server";
import { persist } from "@/lib/repository";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = await request.json();
  if (!process.env.SUPABASE_URL) return NextResponse.json({ persisted: false });
  await persist("edges", { from_issue: body.from, to_issue: body.to, reason: body.reason });
  return NextResponse.json({ persisted: true });
}
