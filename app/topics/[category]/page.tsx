import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BrowseArticle } from "@/components/browse-article";
import { topicPageModel } from "@/lib/directory";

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

export async function generateMetadata(props: Props): Promise<Metadata> {
  const model = await modelFor(props);
  if (!model) return { title: "Topic · Solving Hard Problems" };
  return { title: model.title, description: model.description };
}

export default async function Page(props: Props) {
  const model = await modelFor(props);
  if (!model) notFound();
  return <BrowseArticle model={model} />;
}
