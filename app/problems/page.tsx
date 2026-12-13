import { Suspense } from "react";
import { ProblemsView } from "@/components/problems-view";

export default function Page() {
  return (
    <Suspense fallback={<p className="wrap">Loading problems…</p>}>
      <ProblemsView />
    </Suspense>
  );
}
