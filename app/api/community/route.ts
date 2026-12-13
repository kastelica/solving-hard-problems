import { NextRequest, NextResponse } from "next/server";
import { loadCommunity } from "@/lib/repository";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const client = request.nextUrl.searchParams.get("client") ?? undefined;
  return NextResponse.json(await loadCommunity(client));
}
