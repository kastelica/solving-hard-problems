import { NextResponse } from "next/server";
import { requireAdminApi } from "@/app/api/admin/guard";
import { backfillIdeaShortTitles } from "@/lib/idea-backfill";

export const dynamic = "force-dynamic";

export async function POST() {
  const guard = await requireAdminApi();
  if (guard.denied) return guard.denied;
  const result = await backfillIdeaShortTitles();
  const status = result.configured ? 200 : 503;
  return NextResponse.json(result, { status });
}
