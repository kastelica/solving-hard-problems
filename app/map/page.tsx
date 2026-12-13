import type { Metadata } from "next";
import { Suspense } from "react";
import { MapView } from "@/components/map-view";

export const metadata: Metadata = { title: "SHP Map · Solving Hard Problems" };

export default function Page() {
  return (
    <Suspense fallback={<p className="wrap">Loading map…</p>}>
      <MapView />
    </Suspense>
  );
}
