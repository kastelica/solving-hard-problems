import { geoBadge, geoCaption, type GeoInput } from "@/lib/geo";

export function GeoLabel({ issue }: { issue: GeoInput }) {
  const caption = geoCaption(issue);
  return (
    <span className="geoLabel">
      <span className="scopeBadge">{geoBadge(issue)}</span>
      {caption ? <span className="geoCaption">{caption}</span> : null}
    </span>
  );
}
