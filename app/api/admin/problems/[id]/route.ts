import { NextResponse } from "next/server";
import { saveManualProblem } from "@/lib/desk";
import { discardDraftProblem } from "@/lib/draft-problems";
import type { ProblemDraftInput } from "@/lib/sourcing-payload";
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
  const result = await saveManualProblem(body as ProblemDraftInput, id);
  return NextResponse.json(result, { status: result.saved ? 200 : 400 });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminApi();
  if (auth.denied) return auth.denied;
  const id = Number((await context.params).id);
  const result = await discardDraftProblem(id);
  return NextResponse.json(result, { status: result.saved ? 200 : 400 });
}
