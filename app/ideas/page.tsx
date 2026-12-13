import { Suspense } from "react";
import { IdeasView } from "@/components/ideas-view";
import { pageMetadata, queryHas } from "@/lib/seo";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props) {
  const params = await searchParams;
  return pageMetadata({
    title: "Ideas",
    description: "Short proposals for problems already listed, each with a measure and a tradeoff.",
    path: "/ideas",
    noindex: queryHas(params, ["idea", "q"]),
  });
}

export default function Page() {
  return (
    <Suspense fallback={<p className="wrap">Loading ideas…</p>}>
      <IdeasView />
    </Suspense>
  );
}
