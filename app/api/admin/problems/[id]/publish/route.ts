import { NextResponse } from "next/server";
import { publishDraftProblem } from "@/lib/draft-problems";
import { requireAdminApi } from "../../../guard";

export const dynamic = "force-dynamic";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminApi();
  if (auth.denied) return auth.denied;
  const id = Number((await context.params).id);
  const result = await publishDraftProblem(id);
  return NextResponse.json(result, { status: result.saved ? 200 : 400 });
}
