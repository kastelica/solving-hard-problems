import { Suspense } from "react";
import { ConnectionsView } from "@/components/connections-view";

export default function Page() {
  return (
    <Suspense fallback={<p className="wrap">Loading connections…</p>}>
      <ConnectionsView />
    </Suspense>
  );
}
