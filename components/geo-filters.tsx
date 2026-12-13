"use client";

import { placeGroups, type GeoFields, type GeoLevel } from "@/lib/geo";

const LEVELS = [
  ["all", "All"],
  ["city", "City"],
  ["state", "State"],
  ["country", "Country"],
  ["global", "Global"],
] as const;

export function GeoLevelPills({
  level,
  onLevel,
  near = false,
  onNear,
}: {
  level: "all" | GeoLevel;
  onLevel: (level: "all" | GeoLevel) => void;
  near?: boolean;
  onNear?: (near: boolean) => void;
}) {
  return (
    <div className="geoCluster">
      <div className="geoPills" role="group" aria-label="Geography">
        {LEVELS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={!near && level === value}
            onClick={() => {
              onNear?.(false);
              onLevel(value);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {onNear ? (
        <button type="button" className="geoNear" aria-pressed={near} onClick={() => onNear(!near)}>
          Near me
        </button>
      ) : null}
    </div>
  );
}

export function GeoPlaceSelect({
  issues,
  level,
  place,
  onPlace,
}: {
  issues: GeoFields[];
  level: "all" | GeoLevel;
  place: string;
  onPlace: (place: string) => void;
}) {
  const groups = placeGroups(issues, level).filter((group) => group.places.length);
  if (level === "global" || !groups.length) return null;
  const empty = level === "city" ? "All cities" : level === "state" ? "All states" : level === "country" ? "All countries" : "All places";
  return (
    <label className="geoPlace">
      <span className="sr">Place</span>
      <select aria-label="Place" value={place} onChange={(event) => onPlace(event.target.value)}>
        <option value="">{empty}</option>
        {groups.length === 1
          ? groups[0].places.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))
          : groups.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.places.map((item) => (
                  <option key={`${group.label}-${item}`} value={item}>
                    {item}
                  </option>
                ))}
              </optgroup>
            ))}
      </select>
    </label>
  );
}
