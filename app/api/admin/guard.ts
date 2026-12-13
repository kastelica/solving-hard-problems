import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";

export async function requireAdminApi() {
  const viewer = await getViewer();
  if (!viewer) return { viewer: null, denied: NextResponse.json({ error: "Sign in required." }, { status: 401 }) };
  if (viewer.role !== "admin") return { viewer: null, denied: NextResponse.json({ error: "Admins only." }, { status: 403 }) };
  return { viewer, denied: null };
}

function statusFrom(error: unknown, message: string) {
  if (error && typeof error === "object") {
    const record = error as { statusCode?: number; status?: number; cause?: { statusCode?: number; status?: number } };
    const code = record.statusCode || record.status || record.cause?.statusCode || record.cause?.status;
    if (typeof code === "number" && code >= 400 && code < 600) return code;
  }
  if (/timeout|timed out|deadline/i.test(message)) return 504;
  if (/credit|quota|billing|insufficient/i.test(message)) return 402;
  if (/unauthorized|authentication|forbidden|api key|oidc/i.test(message)) return 401;
  if (/AI Gateway is not connected/i.test(message)) return 503;
  if (/parse|schema|json|empty result/i.test(message)) return 422;
  return 502;
}

export function safeAiMessage(error: unknown) {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "The model request failed.";
  return raw
    .replace(/sk-[A-Za-z0-9_\-]+/g, "…")
    .replace(/Bearer\s+\S+/gi, "Bearer …")
    .replace(/\b[A-Za-z0-9_\-]{40,}\b/g, "…")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500) || "The model request failed.";
}

export function aiError(error: unknown) {
  console.error("[admin/ai]", error);
  const message = safeAiMessage(error);
  const status = statusFrom(error, message);
  return NextResponse.json({ error: message, status }, { status });
}
