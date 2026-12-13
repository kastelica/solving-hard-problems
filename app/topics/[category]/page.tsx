import { notFound } from "next/navigation";
import { BrowseArticle } from "@/components/browse-article";
import { JsonLd } from "@/components/json-ld";
import { topicPageModel } from "@/lib/directory";
import { breadcrumbJsonLd, pageMetadata, queryHas } from "@/lib/seo";

export const revalidate = 60;

type Props = {
  params: Promise<{ category: string }>;
  searchParams: Promise<{ place?: string | string[]; cities?: string | string[] }>;
};

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function modelFor({ params, searchParams }: Props) {
  const { category } = await params;
  const query = await searchParams;
  return topicPageModel(category, { place: one(query.place), cities: one(query.cities) });
}

export async function generateMetadata(props: Props) {
  const model = await modelFor(props);
  const { category } = await props.params;
  const query = await props.searchParams;
  if (!model) return { title: "Topic", robots: { index: false, follow: true } };
  return pageMetadata({
    title: model.title,
    description: model.description,
    path: `/topics/${category}`,
    noindex: queryHas(query, ["place", "cities"]),
  });
}

export default async function Page(props: Props) {
  const model = await modelFor(props);
  if (!model) notFound();
  const { category } = await props.params;
  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "Topics", path: "/topics" },
          { name: model.heading, path: `/topics/${category}` },
        ])}
      />
      <BrowseArticle model={model} />
    </>
  );
}
