import { NextResponse } from "next/server";
import { aiError, requireAdminApi } from "@/app/api/admin/guard";
import { findImages, findTopImages, stockProviders, trackUnsplashDownload, validatePastedUrl, type BulkProblem } from "@/lib/images/search";
import { listSavedImageUrls } from "@/lib/images/used";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

function text(value: unknown) {
  return value == null ? "" : String(value);
}

function context(body: Record<string, unknown>) {
  return {
    kind: text(body.kind).slice(0, 40),
    title: text(body.title).slice(0, 200),
    question: text(body.question || body.summary).slice(0, 500),
    summary: text(body.summary).slice(0, 500),
    category: text(body.category).slice(0, 80),
    geoLevel: text(body.geoLevel || body.geo_level).slice(0, 20),
    city: text(body.city).slice(0, 120),
    state: text(body.state).slice(0, 120),
    country: text(body.country).slice(0, 120),
    keywords: text(body.keywords).slice(0, 120),
    model: typeof body.model === "string" ? body.model : undefined,
    attempt: Number(body.attempt) || 1,
    previousQueries: Array.isArray(body.previousQueries) ? body.previousQueries.map(text).map((query) => query.slice(0, 120)).filter(Boolean).slice(0, 12) : [],
    query: text(body.query).slice(0, 120),
    excludeUrls: Array.isArray(body.excludeUrls) ? body.excludeUrls.filter((url): url is string => typeof url === "string").slice(0, 200) : [],
  };
}

export async function POST(request: Request) {
  const auth = await requireAdminApi();
  if (auth.denied) return auth.denied;
  if (request.headers.get("origin") && request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Same-origin request required." }, { status: 403 });
  const payload = await request.json().catch(() => null);
  if (!payload || typeof payload !== "object") return NextResponse.json({ error: "Missing request." }, { status: 400 });
  const body = payload as Record<string, unknown>;
  const mode = text(body.mode) || "find";
  try {
    if (mode === "validate") {
      const result = await validatePastedUrl(text(body.url));
      if ("error" in result) return NextResponse.json({ error: result.error }, { status: 422 });
      return NextResponse.json({ candidate: result.candidate });
    }
    if (mode === "track") {
      if (text(body.provider) === "unsplash") await trackUnsplashDownload(text(body.photoId));
      return NextResponse.json({ ok: true });
    }
    const savedUrls = mode === "bulk" || mode === "find" ? await listSavedImageUrls() : [];
    if (mode === "bulk") {
      const rows = Array.isArray(body.problems) ? (body.problems as Record<string, unknown>[]) : [];
      const problems: BulkProblem[] = rows.slice(0, 4).map((row, index) => {
        const item = context(row);
        return {
          ...item, signal: request.signal,
          kind: "problem",
          id: text(row.id) || String(index + 1),
          excludeUrls: [...savedUrls, ...item.excludeUrls].slice(0, 200),
        };
      });
      if (!problems.length) return NextResponse.json({ error: "No problems to search." }, { status: 400 });
      const result = await findTopImages(problems, typeof body.model === "string" ? body.model : undefined);
      return NextResponse.json({ ...result, providers: stockProviders() });
    }
    const single = context(body);
    const result = await findImages({ ...single, signal: request.signal, excludeUrls: [...savedUrls, ...single.excludeUrls].slice(0, 200) });
    return NextResponse.json({ ...result, providers: stockProviders() });
  } catch (error) {
    return aiError(error);
  }
}
