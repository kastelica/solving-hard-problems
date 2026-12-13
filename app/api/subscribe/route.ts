import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { normalizeEmail, rateLimited, saveSubscriber, subscriberPath, subscriberPlace, subscriberSource, subscriberUserId } from "@/lib/subscribers";

export const dynamic = "force-dynamic";

function clientIp(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip") || "unknown";
}

export async function POST(request: Request) {
  if (rateLimited(`ip:${clientIp(request)}`, 8, 15 * 60 * 1000)) {
    return NextResponse.json({ error: "Please wait a moment and try again." }, { status: 429 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Enter a valid email." }, { status: 400 });
  }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Enter a valid email." }, { status: 400 });
  const record = body as Record<string, unknown>;
  const trap = typeof record.shp_hp === "string" ? record.shp_hp.trim() : "";
  if (trap) return NextResponse.json({ ok: true });

  const email = normalizeEmail(record.email);
  if (!email) return NextResponse.json({ error: "Enter a valid email." }, { status: 400 });
  if (rateLimited(`email:${email}`, 4, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Please wait a moment and try again." }, { status: 429 });
  }

  const viewer = await getViewer();
  const saved = await saveSubscriber({
    email,
    source: subscriberSource(record.source),
    pagePath: subscriberPath(record.pagePath),
    place: subscriberPlace(record.place),
    userId: subscriberUserId(viewer?.id),
  });
  if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: saved.status });
  return NextResponse.json({ ok: true });
}
