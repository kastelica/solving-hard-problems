import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { requestPlace } from "@/lib/automation/service";

export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Sign in to request coverage." }, { status: 401 });
  if (request.headers.get("origin") && request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Same-origin request required." }, { status: 403 });
  const value = await request.json().catch(() => null);
  if (!value || typeof value !== "object") return NextResponse.json({ error: "Choose a place." }, { status: 400 });
  try {
    const id = await requestPlace({ ...value, requested: true }, viewer.id);
    return NextResponse.json({ ok: true, id });
  } catch (error) {
    if (error instanceof Error && error.message.includes("10 places")) return NextResponse.json({ error: error.message }, { status: 429 });
    return NextResponse.json({ error: "Could not save that place. Include a city or state and a country." }, { status: 400 });
  }
}
