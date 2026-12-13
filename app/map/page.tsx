import { Suspense } from "react";
import { MapView } from "@/components/map-view";
import { pageMetadata, queryHas } from "@/lib/seo";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props) {
  const params = await searchParams;
  return pageMetadata({
    title: "SHP Map",
    description: "A map of problems, meetings, and ideas, including country and worldwide views.",
    path: "/map",
    noindex: queryHas(params, ["view", "geo", "place", "q", "kind", "at", "focus", "from", "drop"]),
  });
}

export default function Page() {
  return (
    <Suspense fallback={<p className="wrap">Loading map…</p>}>
      <MapView />
    </Suspense>
  );
}
