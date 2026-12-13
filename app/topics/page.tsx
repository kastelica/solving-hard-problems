import type { Metadata } from "next";
import { BrowseArticle } from "@/components/browse-article";
import { topicsIndexModel } from "@/lib/directory";

export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const model = await topicsIndexModel();
  return { title: model.title, description: model.description };
}

export default async function Page() {
  const model = await topicsIndexModel();
  return <BrowseArticle model={model} />;
}
