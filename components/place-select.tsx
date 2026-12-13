"use client";

import { useMemo } from "react";
import type { GeoFields } from "@/lib/geo";
import { groupedPlaces, placeCatalog, type PlaceChoice } from "@/lib/places";

export function PlaceSelect({
  issues,
  value,
  onChange,
  emptyLabel = "All places",
  counts,
  label = "Place",
}: {
  issues: GeoFields[];
  value: string;
  onChange: (key: string, choice: PlaceChoice | null) => void;
  emptyLabel?: string;
  counts?: Record<string, number>;
  label?: string;
}) {
  const catalog = useMemo(() => placeCatalog(issues), [issues]);
  const groups = useMemo(() => groupedPlaces(catalog), [catalog]);
  return (
    <select
      aria-label={label}
      value={catalog.some((place) => place.key === value) ? value : ""}
      onChange={(event) => {
        const key = event.target.value;
        onChange(key, catalog.find((place) => place.key === key) ?? null);
      }}
    >
      <option value="">{emptyLabel}</option>
      {groups.map((group) => (
        <optgroup key={group.label} label={group.label}>
          {group.places.map((place) => (
            <option key={place.key} value={place.key}>
              {place.label}
              {counts && counts[place.key] != null ? ` (${counts[place.key]})` : ""}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
