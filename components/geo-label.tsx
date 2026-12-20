import Link from "next/link";
import { placeHref } from "@/lib/browse";
import { geoBadge, geoCaption, type GeoInput } from "@/lib/geo";

export function GeoLabel({ issue, linked = false, caption = true }: { issue: GeoInput; linked?: boolean; caption?: boolean }) {
  const place = geoCaption(issue);
  const label = geoBadge(issue);
  const href = linked ? placeHref(issue) : null;
  return (
    <span className="geoLabel">
      {href ? (
        <Link href={href} className="scopeBadge">
          {label}
        </Link>
      ) : (
        <span className="scopeBadge">{label}</span>
      )}
      {caption && place ? <span className="geoCaption">{place}</span> : null}
    </span>
  );
}
