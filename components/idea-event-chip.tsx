"use client";

import { ideaHeadline } from "@/lib/idea-title";
import { useCommunity } from "@/lib/store";

export function IdeaEventChip({ postId }: { postId?: number | null }) {
  const { data } = useCommunity();
  if (postId == null) return null;
  const post = data.posts.find((item) => item.id === postId && item.kind === 3);
  if (!post) return null;
  return (
    <a className="ideaEventChip" href={`/ideas?idea=${post.id}`}>
      About idea: {ideaHeadline(post)}
    </a>
  );
}
