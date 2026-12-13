"use client";

import { ReactNode } from "react";
import { Search } from "lucide-react";
import type { GeoFields, GeoLevel } from "@/lib/geo";
import type { PlaceChoice } from "@/lib/places";
import { GeoLevelPills } from "./geo-filters";
import { PlaceSelect } from "./place-select";

export function CompactToolbar({
  issues,
  level,
  onLevel,
  placeKey,
  onPlace,
  emptyPlaceLabel = "All places",
  placeCounts,
  showPlace = true,
  types,
  typeValue,
  onType,
  typeMode = "select",
  typeLabel = "Type",
  query,
  onQuery,
  searchLabel = "Search",
  countLabel,
  views,
  view,
  onView,
  viewLabel = "Layout",
  leading,
  extra,
  near = false,
  onNear,
  className,
}: {
  issues: GeoFields[];
  level: "all" | GeoLevel;
  onLevel: (level: "all" | GeoLevel) => void;
  placeKey: string;
  onPlace: (key: string, choice: PlaceChoice | null) => void;
  emptyPlaceLabel?: string;
  placeCounts?: Record<string, number>;
  showPlace?: boolean;
  types?: { value: string; label: string }[];
  typeValue?: string;
  onType?: (value: string) => void;
  typeMode?: "select" | "segment";
  typeLabel?: string;
  query: string;
  onQuery: (query: string) => void;
  searchLabel?: string;
  countLabel?: string;
  views?: { id: string; label: string }[];
  view?: string;
  onView?: (id: string) => void;
  viewLabel?: string;
  leading?: ReactNode;
  extra?: ReactNode;
  near?: boolean;
  onNear?: (near: boolean) => void;
  className?: string;
}) {
  return (
    <div className={className ? `compactBar ${className}` : "compactBar"}>
      {leading}
      <GeoLevelPills level={level} onLevel={onLevel} near={near} onNear={onNear} />
      {showPlace ? (
        <PlaceSelect issues={issues} value={placeKey} onChange={onPlace} emptyLabel={emptyPlaceLabel} counts={placeCounts} />
      ) : null}
      {types && onType ? (
        typeMode === "segment" ? (
          <div className="segment" role="group" aria-label={typeLabel}>
            {types.map((item) => (
              <button key={item.value || "all"} type="button" aria-pressed={typeValue === item.value} onClick={() => onType(item.value)}>
                {item.label}
              </button>
            ))}
          </div>
        ) : (
          <select aria-label={typeLabel} value={typeValue} onChange={(event) => onType(event.target.value)}>
            {types.map((item) => (
              <option key={item.value || "all"} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        )
      ) : null}
      <label className="searchField">
        <Search aria-hidden />
        <span className="sr">{searchLabel}</span>
        <input value={query} placeholder={searchLabel} aria-label={searchLabel} onChange={(event) => onQuery(event.target.value)} />
      </label>
      {extra}
      {countLabel || views ? (
        <div className="barEnd">
          {countLabel ? <strong className="barCount">{countLabel}</strong> : null}
          {views && onView ? (
            <div className="segment" role="group" aria-label={viewLabel}>
              {views.map((item) => (
                <button key={item.id} type="button" aria-pressed={view === item.id} onClick={() => onView(item.id)}>
                  {item.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
