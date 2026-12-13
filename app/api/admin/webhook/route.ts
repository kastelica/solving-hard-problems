import { NextResponse } from "next/server";
import { dispatchWebhook, listPromo } from "@/lib/desk";
import { requireAdminApi } from "../guard";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await requireAdminApi();
  if (auth.denied) return auth.denied;
  const body = await request.json().catch(() => ({}));
  const posts = await listPromo();
  const post = body?.id ? posts.find((item) => item.id === Number(body.id)) : null;
  const result = await dispatchWebhook({
    source: "solving-hard-problems",
    kind: post ? "promo" : "test",
    sentAt: new Date().toISOString(),
    site: "https://solvinghardproblems.online",
    post: post
      ? { id: post.id, platform: post.platform, status: post.status, body: post.body, url: post.linkUrl }
      : { note: "Test dispatch from the Solving Hard Problems admin desk." },
  });
  return NextResponse.json(result, { status: result.sent ? 200 : 400 });
}
