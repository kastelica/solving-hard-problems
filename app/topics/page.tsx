import { BrowseArticle } from "@/components/browse-article";
import { JsonLd } from "@/components/json-ld";
import { topicsIndexModel } from "@/lib/directory";
import { breadcrumbJsonLd, pageMetadata } from "@/lib/seo";

export const revalidate = 60;

export async function generateMetadata() {
  const model = await topicsIndexModel();
  return pageMetadata({ title: model.title, description: model.description, path: "/topics" });
}

export default async function Page() {
  const model = await topicsIndexModel();
  return (
    <>
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "Topics", path: "/topics" }])} />
      <BrowseArticle model={model} />
    </>
  );
}
