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
      scope: problem.scope ?? body.scope,
      geoLevel: problem.geoLevel ?? body.geoLevel,
      city: problem.city ?? body.city,
      state: problem.state ?? body.state,
      country: problem.country ?? body.country,
      title: problem.title,
      summary: problem.summary,
      question: problem.question,
      category: problem.category,
      stakes: problem.stakes,
      rootCauses: problem.rootCauses,
      placeLabel: problem.placeLabel,
      latitude: problem.latitude,
      longitude: problem.longitude,
      urgency: problem.urgency,
      severity: problem.severity,
      impact: problem.impact,
      relatedSlugs: problem.relatedSlugs,
      imageUrl: problem.imageUrl,
      imageAlt: problem.imageAlt,
      imageCredit: problem.imageCredit,
      imageLicense: problem.imageLicense,
      imageSourceUrl: problem.imageSourceUrl,
      imageProvider: problem.imageProvider,
    });
    return NextResponse.json(result, { status: result.saved ? 200 : 400 });
  }
  if (body.kind === "idea") {
    const idea = body.idea ?? {};
    const result = await saveSourcedIdea({
      issueId: Number(body.issueId),
      body: String(idea.body || "").trim(),
      shortTitle: String(idea.shortTitle || "").trim(),
      metric: String(idea.metric || ""),
      risk: String(idea.risk || ""),
      imageUrl: idea.imageUrl,
      imageAlt: idea.imageAlt,
      imageCredit: idea.imageCredit,
      imageLicense: idea.imageLicense,
      imageSourceUrl: idea.imageSourceUrl,
      imageProvider: idea.imageProvider,
    });
    return NextResponse.json(result, { status: result.saved ? 200 : 400 });
  }
  if (body.kind === "meeting") {
    const meeting = body.meeting ?? {};
    const result = await saveSourcedEvent({
      issueId: Number(body.issueId),
      title: String(meeting.title || ""),
      agenda: String(meeting.agenda || ""),
      format: meeting.format,
      startsAt: String(meeting.startsAt || ""),
      venue: String(meeting.venue || ""),
      city: String(meeting.city || ""),
      online: Boolean(meeting.online),
      joinUrl: String(meeting.joinUrl || ""),
      latitude: numberOrNull(meeting.latitude),
      longitude: numberOrNull(meeting.longitude),
      imageUrl: meeting.imageUrl,
      imageAlt: meeting.imageAlt,
      imageCredit: meeting.imageCredit,
      imageLicense: meeting.imageLicense,
      imageSourceUrl: meeting.imageSourceUrl,
      imageProvider: meeting.imageProvider,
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
      imageUrl: post.imageUrl,
      imageAlt: post.imageAlt,
      imageCredit: post.imageCredit,
      imageLicense: post.imageLicense,
      imageSourceUrl: post.imageSourceUrl,
      imageProvider: post.imageProvider,
    });
    return NextResponse.json(result, { status: result.saved ? 200 : 400 });
  }
  if (body.kind === "location") {
    const location = body.location ?? {};
    const result = await saveSourcedLocation({
      label: String(location.label || "").trim(),
      latitude: location.latitude,
      longitude: location.longitude,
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
