import { NextResponse } from "next/server";
import { saveSourcedDiscussion, saveSourcedEvent, saveSourcedIdea, saveSourcedLocation, saveSourcedProblem } from "@/lib/desk";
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
      scope: body.scope ? String(body.scope) : undefined,
      geoLevel: body.geoLevel ? String(body.geoLevel) : problem.geoLevel ? String(problem.geoLevel) : undefined,
      city: body.city == null ? null : String(body.city),
      state: body.state == null ? null : String(body.state),
      country: body.country == null ? null : String(body.country),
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
  if (body.kind === "meeting") {
    const meeting = body.meeting ?? {};
    const result = await saveSourcedEvent({
      issueId: Number(body.issueId),
      title: String(meeting.title || ""),
      agenda: String(meeting.agenda || ""),
      format: Number(meeting.format),
      startsAt: String(meeting.startsAt || ""),
      venue: String(meeting.venue || ""),
      city: String(meeting.city || ""),
      online: Boolean(meeting.online),
      joinUrl: String(meeting.joinUrl || ""),
      latitude: numberOrNull(meeting.latitude),
      longitude: numberOrNull(meeting.longitude),
    });
    return NextResponse.json(result, { status: result.saved ? 200 : 400 });
  }
  if (body.kind === "post") {
    const post = body.post ?? {};
    const result = await saveSourcedDiscussion({
      issueId: Number(body.issueId),
      body: String(post.body || ""),
      type: String(post.type || "Message"),
      placeLabel: String(post.placeLabel || ""),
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
