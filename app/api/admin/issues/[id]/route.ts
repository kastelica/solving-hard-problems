import { NextResponse } from "next/server";
import { updateIssueCuration } from "@/lib/desk";
import { requireAdminApi } from "../../guard";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminApi();
  if (auth.denied) return auth.denied;
  const { id: raw } = await context.params;
  const id = Number(raw);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "Unknown problem." }, { status: 400 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Missing request." }, { status: 400 });
  const result = await updateIssueCuration(id, body as Record<string, unknown>);
  return NextResponse.json(result, { status: result.saved ? 200 : 400 });
}
