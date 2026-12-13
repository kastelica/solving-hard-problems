import { Suspense } from "react";
import { MapView } from "@/components/map-view";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "SHP Map",
  description: "Connections between problems on SHP Map.",
  path: "/map",
  noindex: true,
});

export default function Page() {
  return (
    <Suspense fallback={<p className="wrap">Loading map…</p>}>
      <MapView />
    </Suspense>
  );
}
