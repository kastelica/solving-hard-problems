import { NextResponse } from "next/server";
import { persist } from "@/lib/repository";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = await request.json();
  if (!process.env.SUPABASE_URL) return NextResponse.json({ persisted: false });
  const { post, plan } = body;
  await persist("posts", {
    id: post.id,
    issue_id: post.issueId,
    kind: 3,
    author: post.author,
    body: post.body,
    example: false,
    ...(post.shortTitle ? { short_title: String(post.shortTitle).slice(0, 80) } : {}),
  });
  await persist("plans", {
    post_id: plan.postId,
    stage: plan.stage,
    metric: plan.metric,
    risk: plan.risk,
    sample: false,
    parent_post_id: plan.parentId,
    source_post_id: plan.sourcePostId,
    targets: plan.targets,
    sources: plan.sources,
    notes: plan.notes,
    unmapped: plan.unmapped,
  });
  return NextResponse.json({ persisted: true });
}

export async function PATCH(request: Request) {
  if (!process.env.SUPABASE_URL) return NextResponse.json({ persisted: false });
  const body = await request.json();
  await persist("plans", { post_id: body.postId, stage: body.stage }, "upsert");
  return NextResponse.json({ persisted: true });
}
