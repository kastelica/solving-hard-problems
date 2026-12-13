import { Suspense } from "react";
import { ChatView } from "@/components/chat-view";

export default function Page() {
  return (
    <Suspense fallback={<p className="wrap">Loading chat…</p>}>
      <ChatView />
    </Suspense>
  );
}
