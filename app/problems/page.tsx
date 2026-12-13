import { Suspense } from "react";
import { ProblemsView } from "@/components/problems-view";
import { loadDirectory } from "@/lib/directory";
import { clipMeta, pageMetadata, queryHas, SITE_DESCRIPTION } from "@/lib/seo";

export const revalidate = 60;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props) {
  const params = await searchParams;
  return pageMetadata({
    title: "Problems",
    description: clipMeta(`Browse published problems by place and topic. ${SITE_DESCRIPTION}`),
    path: "/problems",
    noindex: queryHas(params, ["q", "geo", "place", "scope", "saved"]),
  });
}

export default async function Page() {
  const data = await loadDirectory();
  return (
    <Suspense fallback={<p className="wrap">Loading problems…</p>}>
      <ProblemsView initialIssues={data.issues} />
    </Suspense>
  );
}
