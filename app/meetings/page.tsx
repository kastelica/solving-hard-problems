import { Suspense } from "react";
import { MeetingsView } from "@/components/meetings-view";

export default function Page() {
  return (
    <Suspense fallback={<p className="wrap">Loading meetings…</p>}>
      <MeetingsView />
    </Suspense>
  );
}
