import { notFound } from "next/navigation";
import { BrowseArticle } from "@/components/browse-article";
import { JsonLd } from "@/components/json-ld";
import { placePageModel } from "@/lib/directory";
import { breadcrumbJsonLd, pageMetadata, queryHas } from "@/lib/seo";

export const revalidate = 60;

type Props = {
  params: Promise<{ slug?: string[] }>;
  searchParams: Promise<{ topic?: string | string[]; cities?: string | string[] }>;
};

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function modelFor({ params, searchParams }: Props) {
  const { slug = [] } = await params;
  const query = await searchParams;
  return placePageModel(slug, { topic: one(query.topic), cities: one(query.cities) });
}

export async function generateMetadata(props: Props) {
  const model = await modelFor(props);
  const { slug = [] } = await props.params;
  const query = await props.searchParams;
  if (!model) return { title: "Place", robots: { index: false, follow: true } };
  return pageMetadata({
    title: model.title,
    description: model.description,
    path: slug.length ? `/places/${slug.join("/")}` : "/places",
    noindex: queryHas(query, ["topic", "cities"]),
  });
}

export default async function Page(props: Props) {
  const model = await modelFor(props);
  if (!model) notFound();
  const { slug = [] } = await props.params;
  const path = slug.length ? `/places/${slug.join("/")}` : "/places";
  const crumbs = model.crumbs.length
    ? [{ name: "Home", path: "/" }, ...model.crumbs.map((crumb) => ({ name: crumb.label, path: crumb.href || path }))]
    : [
        { name: "Home", path: "/" },
        { name: "Places", path: "/places" },
      ];
  return (
    <>
      <JsonLd data={breadcrumbJsonLd(crumbs)} />
      <BrowseArticle model={model} />
    </>
  );
}
