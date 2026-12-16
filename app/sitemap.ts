import { loadGoals } from "@/lib/goals-server";
import type { MetadataRoute } from "next";
import { placeTree, topicTree } from "@/lib/browse";
import { isGeoLevel, normalizeGeo } from "@/lib/geo";
import { isPublicProblem, supabaseAdmin } from "@/lib/repository";
import { problemHref } from "@/lib/places";
import { absoluteUrl, SITE_URL } from "@/lib/seo";

export const revalidate = 3600;

type IndexRow = {
  id: number;
  slug: string | null;
  status: string | null;
  category: string | null;
  created_at: string | null;
  last_reviewed: string | null;
  geo_level: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
};

const STATIC_PATHS: Array<{ path: string; priority: number; changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"] }> = [
  { path: "/", priority: 1, changeFrequency: "daily" },
  { path: "/problems", priority: 0.9, changeFrequency: "daily" },
  { path: "/goals", priority: 0.7, changeFrequency: "daily" },
  { path: "/meetings", priority: 0.7, changeFrequency: "daily" },
  { path: "/map", priority: 0.6, changeFrequency: "daily" },
  { path: "/topics", priority: 0.6, changeFrequency: "weekly" },
  { path: "/places", priority: 0.6, changeFrequency: "weekly" },
  { path: "/chat", priority: 0.4, changeFrequency: "daily" },
  { path: "/support", priority: 0.3, changeFrequency: "monthly" },
];

function stamp(row: IndexRow) {
  const reviewed = row.last_reviewed ? Date.parse(row.last_reviewed) : NaN;
  const created = row.created_at ? Date.parse(row.created_at) : NaN;
  const best = Math.max(Number.isFinite(reviewed) ? reviewed : 0, Number.isFinite(created) ? created : 0);
  return best ? new Date(best) : undefined;
}

async function publishedRows(): Promise<IndexRow[] | null> {
  const client = supabaseAdmin();
  if (!client) return null;
  const { data, error } = await client
    .schema("shp")
    .from("issues")
    .select("id,slug,status,category,created_at,last_reviewed,geo_level,city,state,country");
  if (error || !data) return null;
  return (data as IndexRow[]).filter((row) => isPublicProblem(row.status));
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = STATIC_PATHS.map((page) => ({
    url: absoluteUrl(page.path),
    changeFrequency: page.changeFrequency,
    priority: page.priority,
  }));
  const rows = await publishedRows();
  if (!rows) return entries;

  const issues = rows.map((row) => ({
    ...normalizeGeo({
      geoLevel: isGeoLevel(row.geo_level) ? row.geo_level : null,
      city: row.city,
      state: row.state,
      country: row.country,
    }),
    category: row.category ?? "",
  }));
  const topics = topicTree(issues);
  const places = placeTree(issues);
  for (const topic of topics) {
    entries.push({ url: `${SITE_URL}${topic.href}`, changeFrequency: "weekly", priority: 0.6 });
  }
  if (places.global) entries.push({ url: `${SITE_URL}${places.global.place.href}`, changeFrequency: "weekly", priority: 0.5 });
  for (const country of places.countries) {
    entries.push({ url: `${SITE_URL}${country.place.href}`, changeFrequency: "weekly", priority: 0.5 });
    for (const state of country.states) {
      entries.push({ url: `${SITE_URL}${state.place.href}`, changeFrequency: "weekly", priority: 0.4 });
      for (const city of state.cities) {
        entries.push({ url: `${SITE_URL}${city.place.href}`, changeFrequency: "weekly", priority: 0.4 });
      }
    }
  }
  for (const row of rows) {
    const modified = stamp(row);
    entries.push({
      url: absoluteUrl(problemHref({ id: row.id, slug: row.slug })),
      changeFrequency: "weekly",
      priority: 0.8,
      ...(modified ? { lastModified: modified } : {}),
    });
  }
  try { const catalog=await loadGoals(null); if(catalog.configured)for(const goal of catalog.goals)entries.push({url:absoluteUrl(`/goals/${goal.id}`),changeFrequency:"daily",priority:0.7}); } catch { /* Goals may still be preparing during an additive rollout. */ }
  return entries;
}
