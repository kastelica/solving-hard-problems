import { categoryName } from "@/lib/categories";
import Link from "next/link";
import { placeHref, topicHref } from "@/lib/browse";
import { geoBadge, type GeoInput } from "@/lib/geo";

export function PlaceBadge({ issue }: { issue: GeoInput }) {
  const label = geoBadge(issue);
  const href = placeHref(issue);
  if (!href) return <span className="scopeBadge">{label}</span>;
  return (
    <Link href={href} className="scopeBadge">
      {label}
    </Link>
  );
}

export function PlaceText({ issue }: { issue: GeoInput }) {
  const label = geoBadge(issue);
  const href = placeHref(issue);
  if (!href) return <>{label}</>;
  return (
    <Link href={href} className="quietLink">
      {label}
    </Link>
  );
}

export function CategoryLink({ category }: { category: string }) {
  const href = topicHref(category);
  if (!href || !category.trim()) return <>{category}</>;
  return (
    <Link href={href} className="quietLink">
      {categoryName(category)}
    </Link>
  );
}
