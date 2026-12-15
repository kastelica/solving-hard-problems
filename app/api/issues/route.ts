import { categoryName } from "@/lib/categories";
import { NextResponse } from "next/server";
import { persist } from "@/lib/repository";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = await request.json();
  if (!process.env.SUPABASE_URL) return NextResponse.json({ persisted: false });
  if (body.issue) await persist("issues", { ...body.issue, category: categoryName(body.issue.category) });
  if (body.pin) await persist("locations", { id: body.pin.id, label: body.pin.label, lat: body.pin.lat, lng: body.pin.lng, kind: body.pin.kind });
  if (body.edge) await persist("edges", { from_issue: body.edge.from, to_issue: body.edge.to, reason: body.edge.reason });
  return NextResponse.json({ persisted: true });
}
