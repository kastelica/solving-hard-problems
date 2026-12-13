import { NextResponse } from "next/server";
import { saveManualProblem } from "@/lib/desk";
import type { ProblemDraftInput } from "@/lib/sourcing-payload";
import { requireAdminApi } from "../guard";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await requireAdminApi();
  if (auth.denied) return auth.denied;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Missing request." }, { status: 400 });
  const result = await saveManualProblem(body as ProblemDraftInput);
  return NextResponse.json(result, { status: result.saved ? 200 : 400 });
}
