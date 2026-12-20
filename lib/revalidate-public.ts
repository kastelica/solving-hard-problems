import { revalidatePath, revalidateTag } from "next/cache";

export const PUBLIC_DIRECTORY_TAG = "shp-public-directory";

/** Drop the cached public directory and the pages that render it. */
export function revalidatePublicProblems(extra: string[] = []) {
  revalidateTag(PUBLIC_DIRECTORY_TAG);
  const paths = ["/", "/problems", "/places", "/topics", "/meetings", "/sitemap.xml", ...extra];
  for (const path of [...new Set(paths)]) revalidatePath(path);
}
