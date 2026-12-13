import { NextResponse } from "next/server";
import { saveSourcedIdea, saveSourcedLocation, saveSourcedProblem } from "@/lib/desk";
import { requireAdminApi } from "../guard";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await requireAdminApi();
  if (auth.denied) return auth.denied;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Missing request." }, { status: 400 });
  if (body.kind === "problem") {
    const problem = body.problem ?? {};
    const result = await saveSourcedProblem({
      scope: String(body.scope || problem.scope || "National"),
      title: String(problem.title || "").trim(),
      summary: String(problem.summary || ""),
      question: String(problem.question || ""),
      category: String(problem.category || "Community"),
      stakes: String(problem.stakes || ""),
      rootCauses: String(problem.rootCauses || ""),
      placeLabel: String(problem.placeLabel || ""),
      latitude: numberOrNull(problem.latitude),
      longitude: numberOrNull(problem.longitude),
      relatedSlugs: Array.isArray(problem.relatedSlugs) ? problem.relatedSlugs.map(String) : [],
    });
    return NextResponse.json(result, { status: result.saved ? 200 : 400 });
  }
  if (body.kind === "idea") {
    const idea = body.idea ?? {};
    const result = await saveSourcedIdea({
      issueId: Number(body.issueId),
      body: String(idea.body || "").trim(),
      metric: String(idea.metric || ""),
      risk: String(idea.risk || ""),
    });
    return NextResponse.json(result, { status: result.saved ? 200 : 400 });
  }
  if (body.kind === "location") {
    const location = body.location ?? {};
    const result = await saveSourcedLocation({
      label: String(location.label || "").trim(),
      latitude: Number(location.latitude),
      longitude: Number(location.longitude),
      issueId: body.issueId ? Number(body.issueId) : null,
    });
    return NextResponse.json(result, { status: result.saved ? 200 : 400 });
  }
  return NextResponse.json({ error: "Unknown save." }, { status: 400 });
}

function numberOrNull(value: unknown) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
