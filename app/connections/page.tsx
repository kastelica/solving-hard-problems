import { permanentRedirect } from "next/navigation";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const query = new URLSearchParams();
  query.set("view", "connections");
  for (const key of ["focus", "at", "geo", "place", "q", "kind"]) {
    const value = params[key];
    if (typeof value === "string" && value) query.set(key, value);
  }
  permanentRedirect(`/map?${query.toString()}`);
}
