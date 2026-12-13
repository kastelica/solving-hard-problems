import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";

export async function requireAdminApi() {
  const viewer = await getViewer();
  if (!viewer) return { viewer: null, denied: NextResponse.json({ error: "Sign in required." }, { status: 401 }) };
  if (viewer.role !== "admin") return { viewer: null, denied: NextResponse.json({ error: "Admins only." }, { status: 403 }) };
  return { viewer, denied: null };
}

export function aiError(error: unknown) {
  const message = error instanceof Error ? error.message : "The model request failed.";
  const unconfigured = /AI Gateway is not connected|AI_GATEWAY_API_KEY|No authentication/i.test(message);
  return NextResponse.json({ error: unconfigured ? message : "The model request failed. Check the gateway credentials and try again." }, { status: unconfigured ? 503 : 502 });
}
