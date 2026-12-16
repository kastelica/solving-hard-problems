import { NextResponse } from "next/server";
import { persist } from "@/lib/repository";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = await request.json();
  if (!process.env.SUPABASE_URL) return NextResponse.json({ persisted: false });
  const post = body.post;
  if(Number(post?.kind)===3)return NextResponse.json({error:"Add ideas inside an approved goal."},{status:409});
  await persist("posts", { id: post.id, issue_id: post.issueId, kind: post.kind, author: post.author, body: post.body, example: false });
  await persist("chat_meta", {
    post_id: post.id,
    type: body.type,
    resolved: false,
    example: false,
    parent_post_id: body.parentId,
    place_id: body.placeId,
    place_label: body.placeLabel,
  });
  return NextResponse.json({ persisted: true });
}

export async function PATCH(request: Request) {
  if (!process.env.SUPABASE_URL) return NextResponse.json({ persisted: false });
  const body = await request.json();
  if (body.body) await persist("posts", { id: body.id, body: body.body }, "upsert");
  return NextResponse.json({ persisted: true });
}
