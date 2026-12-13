import { Suspense } from "react";
import { MapView } from "@/components/map-view";

export default function Page() {
  return (
    <Suspense fallback={<p className="wrap">Loading map…</p>}>
      <MapView />
    </Suspense>
  );
}
