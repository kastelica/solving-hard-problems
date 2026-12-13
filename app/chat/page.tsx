import { Suspense } from "react";
import { ChatView } from "@/components/chat-view";
import { pageMetadata, queryHas } from "@/lib/seo";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props) {
  const params = await searchParams;
  return pageMetadata({
    title: "Chat",
    description: "Rooms for the problems on the desk.",
    path: "/chat",
    noindex: queryHas(params, ["room", "jump"]),
  });
}

export default function Page() {
  return (
    <Suspense fallback={<p className="wrap">Loading chat…</p>}>
      <ChatView />
    </Suspense>
  );
}
