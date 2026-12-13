"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { LayerGroup, Map as LeafletMap, Marker as LeafletMarker } from "leaflet";
import "leaflet/dist/leaflet.css";
import { Plus } from "lucide-react";
import { useCommunity } from "@/lib/store";
import { readGeoQuery, type GeoLevel } from "@/lib/geo";
import { findPlace, placeCatalog, problemHref, type PlaceChoice } from "@/lib/places";
import { collectMapItems, issueInMapFilters, type MapItem, type MapKind } from "@/lib/map-items";
import { states } from "@/lib/gazetteer";
import { BASEMAPS, type BasemapName, addBasemap, markerHtml } from "./basemap";
import { CompactToolbar } from "./compact-toolbar";
import { ConnectionsBoard } from "./connections-view";
import { GeoLabel } from "./geo-label";

const KINDS = [
  { value: "", label: "All" },
  { value: "0", label: "Meetings" },
  { value: "1", label: "Problems" },
  { value: "2", label: "Ideas" },
];

const VIEWS = [
  { id: "geography", label: "Geography" },
  { id: "connections", label: "Connections" },
];

function parseKind(value: string | null): MapKind {
  if (value === "0" || value === "meetings") return 0;
  if (value === "1" || value === "problems") return 1;
  if (value === "2" || value === "ideas") return 2;
  return -1;
}

function popupHtml(item: MapItem) {
  const kind = ["Meeting", "Problem", "Idea"][item.kind];
  const title = esc(item.name);
  const link = item.href ? `<a href="${esc(item.href)}">${title}</a>` : title;
  const brief = item.href ? `<br><a href="${esc(item.href)}">Open brief</a>` : "";
  return `<div class="pinContent"><strong>${link}</strong><br><span>${esc(kind)} · ${esc(item.place)}</span>${brief}</div>`;
}

function applyHighlight(
  leaflet: typeof import("leaflet"),
  markers: Map<string, LeafletMarker>,
  items: MapItem[],
  shown: string | null,
  activeKey: string | null,
) {
  markers.forEach((marker, key) => {
    const item = items.find((row) => row.key === key);
    if (!item) return;
    const on = key === shown;
    marker.setIcon(leaflet.divIcon({ className: "mapmark", html: markerHtml(item.kind, on), iconSize: [32, 32], iconAnchor: [16, 16] }));
    marker.setZIndexOffset(on ? 600 : 0);
    if (on) marker.openPopup();
    else if (key !== activeKey && marker.isPopupOpen()) marker.closePopup();
  });
}

function esc(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
}

export function MapView() {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const { data, open } = useCommunity();
  const initialGeo = readGeoQuery(params.get("geo"), null, params.get("scope"));
  const [view, setView] = useState<"geography" | "connections">(pathname === "/map/connections" || params.get("view") === "connections" ? "connections" : "geography");
  const [level, setLevel] = useState<"all" | GeoLevel>(initialGeo.level);
  const [placeKey, setPlaceKey] = useState(params.get("place") ?? "");
  const [kind, setKind] = useState<MapKind>(parseKind(params.get("kind") ?? params.get("layer")));
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [focusId, setFocusId] = useState<number | null>(() => {
    const raw = params.get("focus");
    if (raw && Number.isFinite(Number(raw))) return Number(raw);
    const at = params.get("at");
    if (at?.startsWith("p") && Number.isFinite(Number(at.slice(1)))) return Number(at.slice(1));
    return null;
  });
  const [activeKey, setActiveKey] = useState<string | null>(params.get("at"));
  const [hoverKey, setHoverKey] = useState<string | null>(null);
  const [basemap, setBasemap] = useState<BasemapName>("Map");
  const frame = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const layerRef = useRef<LayerGroup | null>(null);
  const leafletRef = useRef<typeof import("leaflet") | null>(null);
  const markersRef = useRef<Map<string, LeafletMarker>>(new Map());
  const bases = useRef<ReturnType<typeof addBasemap> | null>(null);
  const selectRef = useRef<(key: string, commit: boolean) => void>(() => {});
  const activeRef = useRef(activeKey);
  const hoverRef = useRef(hoverKey);
  activeRef.current = activeKey;
  hoverRef.current = hoverKey;
  const didAt = useRef(false);
  const [mapReady, setMapReady] = useState(false);

  const catalog = useMemo(() => placeCatalog(data.issues), [data.issues]);
  const place = useMemo(() => findPlace(catalog, placeKey, level), [catalog, placeKey, level]);
  const filters = useMemo(() => ({ level: place ? place.level : level, place, kind, query }), [level, place, kind, query]);
  const items = useMemo(() => collectMapItems(data, filters), [data, filters]);
  const connected = useMemo(() => data.issues.filter((issue) => issueInMapFilters(issue, data, { ...filters, kind: kind === 1 ? -1 : kind })), [data, filters, kind]);
  const focusIssue = data.issues.find((issue) => issue.id === focusId) ?? null;
  const placeCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const choice of catalog) {
      counts[choice.key] = collectMapItems(data, { level: choice.level, place: choice, kind, query }).length;
    }
    return counts;
  }, [catalog, data, kind, query]);

  function chooseLevel(next: "all" | GeoLevel) {
    setLevel(next);
    if (place && next !== "all" && place.level !== next) setPlaceKey("");
    if (next === "all") setPlaceKey("");
  }

  function choosePlace(key: string, choice: PlaceChoice | null) {
    setPlaceKey(key);
    if (choice) setLevel(choice.level);
  }

  function chooseFocus(id: number) {
    setFocusId(id);
    const pin = data.locations[`p${id}`];
    if (pin) setActiveKey(pin.id);
  }

  selectRef.current = (key, commit) => {
    if (commit) {
      setHoverKey(null);
      setActiveKey(key);
      const item = items.find((row) => row.key === key);
      if (item?.issueId != null) setFocusId(item.issueId);
      document.getElementById(`map-row-${key}`)?.scrollIntoView({ block: "nearest" });
    } else {
      setHoverKey(key);
    }
  };

  useEffect(() => {
    const found = findPlace(catalog, placeKey, level);
    if (found && found.key !== placeKey) setPlaceKey(found.key);
  }, [catalog, placeKey, level]);

  useEffect(() => {
    const at = params.get("at");
    if (!at || didAt.current || !data.issues.length) return;
    const anywhere = collectMapItems(data, { level: "all", place: null, kind: -1, query: "" });
    if (!anywhere.some((item) => item.key === at)) {
      didAt.current = true;
      return;
    }
    if (!items.some((item) => item.key === at)) {
      setLevel("all");
      setPlaceKey("");
      return;
    }
    didAt.current = true;
    setActiveKey(at);
    const item = items.find((row) => row.key === at);
    if (item?.issueId != null) setFocusId(item.issueId);
  }, [params, data, items]);

  useEffect(() => {
    const q = new URLSearchParams();
    const connectionsPath = pathname === "/map/connections" && view === "connections";
    if (!connectionsPath && view === "connections") q.set("view", "connections");
    if (level !== "all") q.set("geo", level);
    if (placeKey) q.set("place", placeKey);
    if (kind !== -1) q.set("kind", String(kind));
    if (query) q.set("q", query);
    if (focusId != null) q.set("focus", String(focusId));
    if (activeKey) q.set("at", activeKey);
    if (params.get("drop") === "1") q.set("drop", "1");
    const base = connectionsPath ? "/map/connections" : "/map";
    const next = `${base}${q.toString() ? `?${q}` : ""}`;
    const currentQuery = new URLSearchParams();
    ["view", "geo", "place", "kind", "q", "focus", "at", "drop"].forEach((key) => {
      const value = params.get(key);
      if (!value) return;
      if (connectionsPath && key === "view") return;
      currentQuery.set(key, value);
    });
    const current = `${base}${currentQuery.toString() ? `?${currentQuery}` : ""}`;
    if (next !== current) router.replace(next, { scroll: false });
  }, [view, level, placeKey, kind, query, focusId, activeKey, pathname, params, router]);

  useEffect(() => {
    let cancelled = false;
    const host = frame.current;
    if (!host || mapRef.current) return;
    (async () => {
      const leaflet = await import("leaflet");
      if (cancelled || mapRef.current || !frame.current) return;
      leafletRef.current = leaflet;
      const map = leaflet.map(frame.current, { zoomControl: true, scrollWheelZoom: false }).setView([39.5, -98.35], 4);
      mapRef.current = map;
      layerRef.current = leaflet.layerGroup().addTo(map);
      leaflet.control.scale({ imperial: true, metric: true }).addTo(map);
      map.on("click", (event) => {
        if (frame.current?.dataset.drop === "1") open({ type: "drop", lat: event.latlng.lat, lng: event.latlng.lng });
      });
      bases.current = addBasemap(leaflet, map, "Map");
      map.invalidateSize();
      setMapReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerRef.current;
    if (!map || !group) return;
    let cancelled = false;
    (async () => {
      const leaflet = leafletRef.current ?? (await import("leaflet"));
      leafletRef.current = leaflet;
      if (cancelled || !mapRef.current || !layerRef.current) return;
      layerRef.current.clearLayers();
      const next = new Map<string, LeafletMarker>();
      items.forEach((item) => {
        const marker = leaflet.marker([item.lat, item.lng], {
          icon: leaflet.divIcon({ className: "mapmark", html: markerHtml(item.kind), iconSize: [32, 32], iconAnchor: [16, 16] }),
          title: item.name,
        });
        marker.bindPopup(popupHtml(item), { className: "pinPopup" });
        marker.on("click", () => selectRef.current(item.key, true));
        marker.addTo(layerRef.current!);
        next.set(item.key, marker);
      });
      markersRef.current = next;
      const shown = hoverRef.current || activeRef.current;
      applyHighlight(leaflet, next, items, shown, activeRef.current);
      if (shown) next.get(shown)?.openPopup();
    })();
    return () => {
      cancelled = true;
    };
  }, [items, level, placeKey, place, mapReady]);

  useEffect(() => {
    if (!activeKey || view !== "geography") return;
    document.getElementById(`map-row-${activeKey}`)?.scrollIntoView({ block: "nearest" });
  }, [activeKey, view, items]);

  useEffect(() => {
    const leaflet = leafletRef.current;
    if (!leaflet) return;
    applyHighlight(leaflet, markersRef.current, items, hoverKey || activeKey, activeKey);
  }, [hoverKey, activeKey, items]);

  useEffect(() => {
    if (view !== "geography" || !mapReady) return;
    const map = mapRef.current;
    const leaflet = leafletRef.current;
    if (!map || !leaflet) return;
    map.invalidateSize();
    fitMap(leaflet, map, items, level, place);
  }, [view, items, level, place, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    const layers = bases.current;
    if (!map || !layers) return;
    (Object.keys(layers) as BasemapName[]).forEach((name) => {
      if (map.hasLayer(layers[name])) map.removeLayer(layers[name]);
    });
    layers[basemap].addTo(map);
  }, [basemap]);

  useEffect(() => {
    if (params.get("drop") === "1" && frame.current) frame.current.dataset.drop = "1";
  }, [params]);

  const countLabel = `${items.length} in view`;

  return (
    <section className="wrap local">
      <div className="pageHead">
        <div className="pageHeadBar">
          <h1>SHP Map</h1>
          {view === "geography" ? (
            <button type="button" className="primary" onClick={() => frame.current && (frame.current.dataset.drop = frame.current.dataset.drop === "1" ? "0" : "1")}>
              <Plus aria-hidden /> Drop a pin
            </button>
          ) : null}
        </div>
      </div>
      <CompactToolbar
        issues={data.issues}
        level={level}
        onLevel={chooseLevel}
        placeKey={place?.key ?? ""}
        onPlace={choosePlace}
        placeCounts={placeCounts}
        types={KINDS}
        typeValue={kind === -1 ? "" : String(kind)}
        onType={(value) => setKind(value === "" ? -1 : (Number(value) as MapKind))}
        typeMode="segment"
        typeLabel="Show"
        query={query}
        onQuery={setQuery}
        searchLabel="Search map"
        countLabel={view === "geography" ? countLabel : `${connected.length} ${connected.length === 1 ? "problem" : "problems"}`}
        leading={
          <div className="segment" role="group" aria-label="SHP Map view">
            {VIEWS.map((item) => (
              <button key={item.id} type="button" aria-pressed={view === item.id} onClick={() => setView(item.id as "geography" | "connections")}>
                {item.label}
              </button>
            ))}
          </div>
        }
      />
      <div className={view === "geography" ? "geoLayout" : "geoLayout isHidden"}>
          <div className="geoFrame">
            <div className="basemapSwitch" role="group" aria-label="Base map">
              {BASEMAPS.map((name) => (
                <button key={name} type="button" aria-pressed={basemap === name} onClick={() => setBasemap(name)}>
                  {name}
                </button>
              ))}
            </div>
            <div id="geo" ref={frame} aria-label="SHP Map" />
          </div>
          <aside id="results">
            {focusIssue ? (
              <div className="mapDetail">
                <GeoLabel issue={focusIssue} />
                <h3>
                  <Link href={problemHref(focusIssue)}>{focusIssue.title}</Link>
                </h3>
                <p>{focusIssue.summary || focusIssue.question}</p>
                <Link className="textLink" href={problemHref(focusIssue)}>
                  Open brief
                </Link>
              </div>
            ) : null}
            {items.map((item) => (
              <div
                key={item.key}
                id={`map-row-${item.key}`}
                className={item.key === activeKey ? "place chosen" : "place"}
                onMouseEnter={() => selectRef.current(item.key, false)}
                onMouseLeave={() => setHoverKey((current) => (current === item.key ? null : current))}
                onClick={() => selectRef.current(item.key, true)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    selectRef.current(item.key, true);
                  }
                }}
                role="button"
                tabIndex={0}
              >
                <span className={`kindTag kind${item.kind}`}>{["Meeting", "Problem", "Idea"][item.kind]}</span>
                <span>
                  {item.href ? (
                    <Link href={item.href} onClick={(event) => event.stopPropagation()}>
                      <b>{item.name}</b>
                    </Link>
                  ) : (
                    <b>{item.name}</b>
                  )}
                </span>
              </div>
            ))}
            {!items.length ? <p className="mutedEmpty">Nothing in this view. Try another place or type.</p> : null}
          </aside>
        </div>
      {view === "connections" ? <ConnectionsBoard issues={connected} focusId={focusId} onFocus={chooseFocus} /> : null}
    </section>
  );
}

function fitMap(leaflet: typeof import("leaflet"), map: LeafletMap, items: MapItem[], level: "all" | GeoLevel, place: PlaceChoice | null) {
  const maxZoom = level === "global" ? 3 : level === "country" ? 5 : level === "state" ? 7 : 12;
  if (!items.length) {
    const state = place?.level === "state" ? states().find((item) => item.name === place.state) : level === "state" ? null : null;
    if (state) map.fitBounds([[state.south, state.west], [state.north, state.east]], { padding: [24, 24], maxZoom });
    else if (level === "country" || (place && place.country === "United States")) map.fitBounds([[24.3, -125], [49.5, -66.5]], { padding: [24, 24], maxZoom });
    else map.fitBounds([[-20, -140], [68, 160]], { padding: [24, 24], maxZoom: 3 });
    return;
  }
  const bounds = leaflet.latLngBounds(items.map((item) => [item.lat, item.lng]));
  map.fitBounds(bounds, { padding: [32, 32], maxZoom });
}
