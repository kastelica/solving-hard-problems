import { Suspense } from "react";
import { IdeasView } from "@/components/ideas-view";

export default function Page() {
  return (
    <Suspense fallback={<p className="wrap">Loading ideas…</p>}>
      <IdeasView />
    </Suspense>
  );
}
