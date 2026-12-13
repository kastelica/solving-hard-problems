import { NextResponse } from "next/server";
import { savePromo, type PromoPlatform, type PromoStatus } from "@/lib/desk";
import { requireAdminApi } from "../guard";

export const dynamic = "force-dynamic";

const PLATFORMS: PromoPlatform[] = ["x", "reddit", "linkedin", "instagram", "nextdoor"];
const STATUSES: PromoStatus[] = ["draft", "scheduled", "published"];

export async function POST(request: Request) {
  const auth = await requireAdminApi();
  if (auth.denied) return auth.denied;
  const body = await request.json().catch(() => null);
  const platform = PLATFORMS.includes(body?.platform) ? body.platform : "x";
  const status = STATUSES.includes(body?.status) ? body.status : "draft";
  const result = await savePromo({
    id: body?.id ? Number(body.id) : undefined,
    platform,
    body: String(body?.body || ""),
    linkUrl: body?.linkUrl ? String(body.linkUrl) : null,
    status,
    issueId: body?.issueId ? Number(body.issueId) : null,
  });
  return NextResponse.json(result, { status: result.saved ? 200 : 400 });
}
