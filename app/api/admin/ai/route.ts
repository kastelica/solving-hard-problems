import { NextResponse } from "next/server";
import { sourceDiscussions, sourceIdeas, sourceLocations, sourceMeetings, sourceProblems, writeOutreach, writeSocial } from "@/lib/ai/source";
import { listIssues } from "@/lib/desk";
import { aiError, requireAdminApi } from "../guard";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const auth = await requireAdminApi();
  if (auth.denied) return auth.denied;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Missing request." }, { status: 400 });
  const model = typeof body.model === "string" ? body.model : undefined;
  try {
    const issues = await listIssues();
    if (body.kind === "problems") {
      const problems = await sourceProblems({
        scope: body.scope == null ? undefined : String(body.scope),
        geoLevel: body.geoLevel == null ? undefined : String(body.geoLevel),
        city: body.city == null ? null : String(body.city),
        state: body.state == null ? null : String(body.state),
        country: body.country == null ? null : String(body.country),
        prompt: String(body.prompt || ""),
        count: Number(body.count || 3),
        knownSlugs: issues.map((issue) => issue.slug).filter((slug): slug is string => Boolean(slug)),
        model,
      });
      return NextResponse.json({ problems });
    }
    if (body.kind === "ideas") {
      const issue = issues.find((item) => item.id === Number(body.issueId));
      if (!issue) return NextResponse.json({ error: "Pick a problem first." }, { status: 400 });
      const ideas = await sourceIdeas({ title: issue.title, summary: issue.summary || issue.question, scope: issue.scope, focus: String(body.focus || ""), model });
      return NextResponse.json({ ideas });
    }
    if (body.kind === "locations") {
      const issue = issues.find((item) => item.id === Number(body.issueId));
      const topic = String(body.topic || issue?.title || "").trim();
      if (!topic) return NextResponse.json({ error: "Name a topic or pick a problem." }, { status: 400 });
      const locations = await sourceLocations({ topic, scope: String(body.scope || issue?.scope || ""), model });
      return NextResponse.json({ locations });
    }
    if (body.kind === "meetings") {
      const issue = issues.find((item) => item.id === Number(body.issueId));
      if (!issue) return NextResponse.json({ error: "Pick a problem first." }, { status: 400 });
      const meetings = await sourceMeetings({
        title: issue.title,
        summary: issue.summary || issue.question,
        scope: issue.scope,
        hint: String(body.hint || ""),
        model,
      });
      return NextResponse.json({ meetings });
    }
    if (body.kind === "posts") {
      const issue = issues.find((item) => item.id === Number(body.issueId));
      if (!issue) return NextResponse.json({ error: "Pick a problem first." }, { status: 400 });
      const posts = await sourceDiscussions({
        title: issue.title,
        summary: issue.summary || issue.question,
        scope: issue.scope,
        angle: String(body.angle || ""),
        model,
      });
      return NextResponse.json({ posts });
    }
    if (body.kind === "outreach") {
      const issue = issues.find((item) => item.id === Number(body.issueId));
      const letter = await writeOutreach({
        target: String(body.target || "a neighbor"),
        category: String(body.category || "local community"),
        contact: String(body.contact || ""),
        problem: issue ? `${issue.title} — ${issue.summary || issue.question}` : undefined,
        url: issue ? `https://solvinghardproblems.online/problems/${issue.id}` : "https://solvinghardproblems.online",
        model,
      });
      return NextResponse.json({ letter });
    }
    if (body.kind === "social") {
      const issue = issues.find((item) => item.id === Number(body.issueId));
      const post = await writeSocial({
        platform: String(body.platform || "X"),
        problem: issue ? `${issue.title}. ${issue.summary || issue.question}` : undefined,
        url: issue ? `https://solvinghardproblems.online/problems/${issue.id}` : "https://solvinghardproblems.online",
        model,
      });
      return NextResponse.json({ post });
    }
    return NextResponse.json({ error: "Unknown sourcing task." }, { status: 400 });
  } catch (error) {
    return aiError(error);
  }
}
