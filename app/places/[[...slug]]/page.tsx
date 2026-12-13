import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BrowseArticle } from "@/components/browse-article";
import { placePageModel } from "@/lib/directory";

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

export async function generateMetadata(props: Props): Promise<Metadata> {
  const model = await modelFor(props);
  if (!model) return { title: "Place · Solving Hard Problems" };
  return { title: model.title, description: model.description };
}

export default async function Page(props: Props) {
  const model = await modelFor(props);
  if (!model) notFound();
  return <BrowseArticle model={model} />;
}
