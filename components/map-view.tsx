"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { LayerGroup, Map as LeafletMap, Marker as LeafletMarker } from "leaflet";
import "leaflet/dist/leaflet.css";
import { useGoals } from "@/lib/goals-client";
import { Globe, Plus, SlidersHorizontal } from "lucide-react";
import { useCommunity } from "@/lib/store";
import { readGeoQuery, type GeoLevel } from "@/lib/geo";
import { findPlace, placeCatalog, problemHref, type PlaceChoice } from "@/lib/places";
import { collectListedItems, collectMapItems, collectWorldwideItems, groupPins, issueInMapFilters, type MapEntry, type MapItem, type MapKind } from "@/lib/map-items";
import { countryCentroid } from "@/lib/country-centroids";
import { ideaCardModel } from "@/lib/idea-card";
import { IdeaCard } from "./idea-card";
import type { Issue } from "@/lib/types";
import { states } from "@/lib/gazetteer";
import { BASEMAPS, type BasemapName, addBasemap, markerHtml } from "./basemap";
import { CompactToolbar } from "./compact-toolbar";
import { ConnectionsBoard } from "./connections-view";
import { GeoLabel } from "./geo-label";

const KINDS = [
  { value: "", label: "All" },
  { value: "0", label: "Meetings" },
  { value: "1", label: "Problems" },
  { value: "2", label: "Goals" },
];

const VIEWS = [
  { id: "geography", label: "Geography" },
  { id: "connections", label: "Connections" },
];

function parseKind(value: string | null): MapKind {
  if (value === "0" || value === "meetings") return 0;
  if (value === "1" || value === "problems") return 1;
  if (value === "2" || value === "ideas" || value === "goals") return 2;
  return -1;
}

function popupHtml(item: MapItem) {
  const kind = ["Meeting", "Problem", item.goalId ? "Goal" : "Idea"][item.kind];
  const title = esc(item.name);
  const link = item.href ? `<a href="${esc(item.href)}">${title}</a>` : title;
  const brief = item.href ? `<br><a href="${esc(item.href)}">${item.goalId?"Open goal":"Open brief"}</a>` : "";
  return `<div class="pinContent"><strong>${link}</strong><br><span>${esc(kind)} · ${esc(item.place)}</span>${brief}</div>`;
}

type Insets = { left: number; top: number; right: number; bottom: number };

function narrowMap() {
  return typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;
}

function mapInsets(sheetPx: number): Insets {
  const pin = 40;
  if (!narrowMap()) return { left: 56, top: 96, right: 40, bottom: 48 };
  return {
    left: 52,
    top: 56,
    right: 64,
    bottom: Math.max(88, sheetPx + pin),
  };
}

function clampInsets(size: { x: number; y: number }, insets: Insets): Insets {
  const left = Math.min(insets.left, Math.max(16, size.x * 0.28));
  const right = Math.min(insets.right, Math.max(16, size.x * 0.28));
  const top = Math.min(insets.top, Math.max(16, size.y * 0.3));
  const bottom = Math.min(insets.bottom, Math.max(24, size.y - top - 72));
  return { left, top, right, bottom };
}

function revealPin(leaflet: typeof import("leaflet"), map: LeafletMap, lat: number, lng: number, zoom: number, insets: Insets) {
  const size = map.getSize();
  if (size.x < 40 || size.y < 40) return;
  const pad = clampInsets(size, insets);
  const target = leaflet.point((pad.left + (size.x - pad.right)) / 2, (pad.top + (size.y - pad.bottom)) / 2);
  const projected = map.project(leaflet.latLng(lat, lng), zoom);
  const center = projected.subtract(target).add(leaflet.point(size.x / 2, size.y / 2));
  map.setView(map.unproject(center, zoom), zoom, { animate: false });
}

function applyHighlight(
  leaflet: typeof import("leaflet"),
  markers: Map<string, LeafletMarker>,
  items: MapItem[],
  shown: string | null,
  activeKey: string | null,
) {
  const allowPopup = !narrowMap();
  markers.forEach((marker, key) => {
    const item = items.find((row) => row.key === key);
    if (!item) return;
    const on = key === shown;
    marker.setIcon(leaflet.divIcon({ className: "mapmark", html: markerHtml(item.kind, on), iconSize: [32, 32], iconAnchor: [16, 16] }));
    marker.setZIndexOffset(on ? 600 : 0);
    if (on && allowPopup) marker.openPopup();
    else if (marker.isPopupOpen() && (!allowPopup || key !== activeKey)) marker.closePopup();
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
  const goalCatalog=useGoals();
  const goals=useMemo(()=>goalCatalog.goals.filter(goal=>goal.approval==="approved"),[goalCatalog.goals]);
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
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetPx, setSheetPx] = useState(0);
  const [mapBox, setMapBox] = useState(0);
  const frame = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLElement>(null);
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
  const [worldwideOn, setWorldwideOn] = useState(false);
  const [spiderKey, setSpiderKey] = useState<string | null>(null);
  const openedFocus = useRef(false);

  const catalog = useMemo(() => placeCatalog(data.issues), [data.issues]);
  const place = useMemo(() => findPlace(catalog, placeKey, level), [catalog, placeKey, level]);
  const filters = useMemo(() => ({ level: place ? place.level : level, place, kind, query,goals }), [level, place, kind, query,goals]);
  const items = useMemo(() => collectMapItems(data, filters), [data, filters]);
  const listedItems = useMemo(() => collectListedItems(data, filters), [data, filters]);
  const worldwideItems = useMemo(() => collectWorldwideItems(data, { kind, query,goals }), [data, kind, query,goals]);
  const worldwideActive = level === "global" || worldwideOn;
  const listItems: MapEntry[] = worldwideActive ? worldwideItems : listedItems;
  const connected = useMemo(() => data.issues.filter((issue) => issueInMapFilters(issue, data, { ...filters, kind: kind === 1 ? -1 : kind })), [data, filters, kind]);
  const focusIssue = data.issues.find((issue) => issue.id === focusId) ?? null;
  const fromChat = params.get("from") === "chat";
  const filterCount = (level !== "all" ? 1 : 0) + (placeKey ? 1 : 0) + (kind !== -1 ? 1 : 0) + (query.trim() ? 1 : 0);
  const placeCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const choice of catalog) {
      counts[choice.key] =
        choice.level === "global"
          ? collectWorldwideItems(data, { kind, query,goals }).length
          : collectListedItems(data, { level: choice.level, place: choice, kind, query,goals }).length;
    }
    return counts;
  }, [catalog, data, kind, query,goals]);

  function chooseLevel(next: "all" | GeoLevel) {
    setLevel(next);
    setWorldwideOn(false);
    setSpiderKey(null);
    if (place && next !== "all" && place.level !== next) setPlaceKey("");
    if (next === "all") setPlaceKey("");
  }

  function choosePlace(key: string, choice: PlaceChoice | null) {
    setPlaceKey(key);
    if (choice) setLevel(choice.level);
  }

  function chooseFocus(id: number) {
    setFocusId(id);
    setSheetOpen(false);
    const pin = data.locations[`p${id}`];
    if (pin) setActiveKey(pin.id);
  }

  selectRef.current = (key, commit) => {
    if (commit) {
      setHoverKey(null);
      setActiveKey(key);
      const item = items.find((row) => row.key === key) ?? worldwideItems.find((row) => row.key === key);
      if (item?.issueId != null) setFocusId(item.issueId);
      if (!key.startsWith("world-")) setSheetOpen(false);
      if (!narrowMap()) document.getElementById(`map-row-${key}`)?.scrollIntoView({ block: "nearest" });
    } else {
      setHoverKey(key);
    }
  };

  useEffect(() => {
    const found = findPlace(catalog, placeKey, level);
    if (found && found.key !== placeKey) setPlaceKey(found.key);
  }, [catalog, placeKey, level]);

  useEffect(() => {
    if (openedFocus.current || !data.issues.length) return;
    const raw = params.get("focus");
    if (!raw || !Number.isFinite(Number(raw))) return;
    const issue = data.issues.find((row) => row.id === Number(raw));
    if (!issue) return;
    openedFocus.current = true;
    if (issue.geoLevel !== "global") return;
    setLevel("global");
    setPlaceKey("");
    setFocusId(issue.id);
    setActiveKey(`world-p-${issue.id}`);
    setSheetOpen(true);
  }, [data.issues, params]);

  useEffect(() => {
    const at = params.get("at");
    if (!at || didAt.current || !data.issues.length) return;
    const anywhere = collectMapItems(data, { level: "all", place: null, kind: -1, query: "",goals });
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
    if (params.get("from") === "chat") q.set("from", "chat");
    const base = connectionsPath ? "/map/connections" : "/map";
    const next = `${base}${q.toString() ? `?${q}` : ""}`;
    const currentQuery = new URLSearchParams();
    ["view", "geo", "place", "kind", "q", "focus", "at", "drop", "from"].forEach((key) => {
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
      const opened = spiderKey;
      for (const group of groupPins(items)) {
        const spread = group.items.length > 1 && opened === group.key;
        if (group.items.length > 1 && !spread) {
          const marker = leaflet.marker([group.lat, group.lng], {
            icon: leaflet.divIcon({
              className: "mapmark",
              html: `<span class="markerCluster">${group.items.length}</span>`,
              iconSize: [36, 36],
              iconAnchor: [18, 18],
            }),
            title: `${group.items.length} in ${group.items[0]?.place || "this place"}`,
          });
          marker.on("click", () => setSpiderKey(group.key));
          marker.addTo(layerRef.current!);
          continue;
        }
        group.items.forEach((item, index) => {
          const at = spread ? spreadPin(leaflet, map, group.lat, group.lng, index, group.items.length) : item;
          const marker = leaflet.marker([at.lat, at.lng], {
            icon: leaflet.divIcon({ className: "mapmark", html: markerHtml(item.kind), iconSize: [32, 32], iconAnchor: [16, 16] }),
            title: item.name,
          });
          marker.bindPopup(popupHtml(item), { className: "pinPopup", autoPan: false, keepInView: false });
          marker.on("click", () => selectRef.current(item.key, true));
          marker.addTo(layerRef.current!);
          next.set(item.key, marker);
        });
      }
      markersRef.current = next;
      const shown = hoverRef.current || activeRef.current;
      applyHighlight(leaflet, next, items, shown, activeRef.current);
    })();
    return () => {
      cancelled = true;
    };
  }, [items, level, placeKey, place, mapReady, spiderKey]);

  useEffect(() => {
    if (!activeKey || view !== "geography" || narrowMap()) return;
    document.getElementById(`map-row-${activeKey}`)?.scrollIntoView({ block: "nearest" });
  }, [activeKey, view, items]);

  useEffect(() => {
    const leaflet = leafletRef.current;
    if (!leaflet) return;
    applyHighlight(leaflet, markersRef.current, items, hoverKey || activeKey, activeKey);
  }, [hoverKey, activeKey, items]);

  useEffect(() => {
    const node = sheetRef.current;
    if (!node) {
      setSheetPx(0);
      return;
    }
    const read = () => {
      const shown = getComputedStyle(node).display !== "none" && node.getClientRects().length > 0;
      const next = shown ? Math.ceil(node.getBoundingClientRect().height) : 0;
      setSheetPx((current) => (current === next ? current : next));
      node.closest<HTMLElement>(".mapPage")?.style.setProperty("--map-sheet", `${next}px`);
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(node);
    return () => observer.disconnect();
  }, [focusIssue, view, sheetOpen, worldwideActive, listItems.length]);

  useEffect(() => {
    if (!filtersOpen) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setFiltersOpen(false);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [filtersOpen]);

  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    const read = () => {
      const box = node.getBoundingClientRect();
      const next = Math.round(box.width + box.height);
      setMapBox((current) => (current === next ? current : next));
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(node);
    return () => observer.disconnect();
  }, [view, mapReady]);

  useEffect(() => {
    if (view !== "geography" || !mapReady) return;
    const map = mapRef.current;
    const leaflet = leafletRef.current;
    if (!map || !leaflet) return;
    let outer = 0;
    let inner = 0;
    const run = () => {
      map.invalidateSize();
      const focus = items.find((item) => item.key === activeRef.current);
      const insets = mapInsets(sheetPx);
      if (focus) revealPin(leaflet, map, focus.lat, focus.lng, narrowMap() ? 12 : 11, insets);
      else fitMap(leaflet, map, items, level, place, insets);
    };
    outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(run);
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [view, items, level, place, mapReady, activeKey, sheetPx, mapBox]);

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

  const inViewCount = worldwideActive ? worldwideItems.length : items.length + (level === "all" && !place ? worldwideItems.length : 0);
  const countLabel = view === "geography" ? `${inViewCount} in view` : `${connected.length} ${connected.length === 1 ? "problem" : "problems"}`;
  const toolbar = (leading?: ReactNode) => (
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
      countLabel={countLabel}
      leading={leading}
    />
  );

  return (
    <section className="wrap local mapPage" data-view={view}>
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
      <div className="mapMobileBar">
        <div className="segment" role="group" aria-label="SHP Map view">
          <button type="button" aria-pressed={view === "geography"} onClick={() => setView("geography")}>
            Map
          </button>
          <button type="button" aria-pressed={view === "connections"} onClick={() => setView("connections")}>
            Connections
          </button>
        </div>
        <button type="button" className="mapFiltersBtn" aria-expanded={filtersOpen} aria-controls="map-filters" onClick={() => setFiltersOpen(true)}>
          <SlidersHorizontal aria-hidden /> Filters
          {filterCount > 0 ? <span className="filterCount">{filterCount}</span> : null}
        </button>
      </div>
      <div className="mapDeskBar">
        {toolbar(
          <div className="segment" role="group" aria-label="SHP Map view">
            {VIEWS.map((item) => (
              <button key={item.id} type="button" aria-pressed={view === item.id} onClick={() => setView(item.id as "geography" | "connections")}>
                {item.label}
              </button>
            ))}
          </div>,
        )}
      </div>
      {filtersOpen ? (
        <div className="mapFilterRoot">
          <button type="button" className="mapFilterBackdrop" aria-label="Close filters" onClick={() => setFiltersOpen(false)} />
          <div id="map-filters" className="filterSheet" role="dialog" aria-modal="true" aria-label="Map filters">
            <div className="filterSheetHead">
              <h2>Filters</h2>
              <button type="button" onClick={() => setFiltersOpen(false)}>
                Close
              </button>
            </div>
            {toolbar()}
          </div>
        </div>
      ) : null}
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
            {worldwideItems.length ? (
              <button
                type="button"
                className={worldwideActive ? "worldwideChip on" : "worldwideChip"}
                aria-pressed={worldwideActive}
                onClick={() => {
                  if (level === "global") return;
                  setWorldwideOn((value) => !value);
                  setSheetOpen(true);
                }}
              >
                <Globe aria-hidden /> Worldwide · {worldwideItems.length}
              </button>
            ) : null}
          </div>
          <aside id="results" className="mapList">
            {focusIssue ? (
              <div className="mapDetail">
                <GeoLabel issue={focusIssue} linked />
                <h3>
                  <Link href={problemHref(focusIssue)}>{focusIssue.title}</Link>
                </h3>
                <p>{focusIssue.summary || focusIssue.question}</p>
                <Link className="textLink" href={problemHref(focusIssue)}>
                  Open brief
                </Link>
              </div>
            ) : null}
            {worldwideActive ? <p className="worldwideNote">Global problems aren't tied to one place.</p> : null}
            {listItems.map((item) => (
              <MapRow
                key={item.key}
                item={item}
                active={item.key === activeKey}
                onHover={(key) => (key ? selectRef.current(key, false) : setHoverKey((current) => (current === item.key ? null : current)))}
                onSelect={() => selectRef.current(item.key, true)}
              />
            ))}
            {!listItems.length ? <p className="mutedEmpty">Nothing in this view. Try another place or type.</p> : null}
          </aside>
        </div>
      {view === "connections" ? (
        <ConnectionsBoard issues={connected} focusId={focusId} onFocus={chooseFocus} backHref={fromChat && focusId != null ? `/chat?room=${focusId}` : undefined} />
      ) : null}
      {view === "geography" && worldwideActive ? (
        <WorldwideSheet
          items={worldwideItems}
          activeKey={activeKey}
          expanded={sheetOpen}
          onExpanded={setSheetOpen}
          sheetRef={sheetRef}
          onSelect={(key) => selectRef.current(key, true)}
        />
      ) : view === "geography" && focusIssue ? (
        <FocusSheet
          issue={focusIssue}
          ideaTitle={(() => {
            const active = items.find((item) => item.key === activeKey);
            return active?.kind === 2 ? active.name : undefined;
          })()}
          goalHref={items.find(item=>item.key===activeKey)?.goalId?items.find(item=>item.key===activeKey)?.href??undefined:undefined}
          expanded={sheetOpen}
          onExpanded={setSheetOpen}
          fromChat={fromChat}
          sheetRef={sheetRef}
        />
      ) : null}
    </section>
  );
}

function FocusSheet({
  issue,
  ideaTitle,
  goalHref,
  expanded,
  onExpanded,
  fromChat,
  sheetRef,
}: {
  issue: Issue;
  ideaTitle?: string;
  goalHref?: string;
  expanded: boolean;
  onExpanded: (open: boolean) => void;
  fromChat: boolean;
  sheetRef: RefObject<HTMLElement | null>;
}) {
  const startY = useRef(0);
  const dragged = useRef(false);
  return (
    <section className={expanded ? "mapSheet isOpen" : "mapSheet"} ref={sheetRef} aria-label="Selected problem">
      <button
        type="button"
        className="mapSheetGrab"
        aria-expanded={expanded}
        onPointerDown={(event) => {
          startY.current = event.clientY;
          dragged.current = false;
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (Math.abs(startY.current - event.clientY) > 8) dragged.current = true;
        }}
        onPointerUp={(event) => {
          const dy = startY.current - event.clientY;
          if (dy > 28) onExpanded(true);
          else if (dy < -28) onExpanded(false);
          else if (!dragged.current) onExpanded(!expanded);
        }}
      >
        <i aria-hidden />
        <span className="sr">{expanded ? "Collapse details" : "Expand details"}</span>
      </button>
      <div
        className="mapSheetCopy"
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("a")) return;
          onExpanded(!expanded);
        }}
      >
        <GeoLabel issue={issue} linked />
        <h2 className={ideaTitle ? "mapSheetIdea" : undefined}>{ideaTitle || issue.title}</h2>
        {ideaTitle ? <p className="mapSheetText">{issue.title}</p> : null}
        <p className={expanded ? "mapSheetText" : "mapSheetText clamp"}>{issue.question}</p>
        {expanded && issue.summary && issue.summary.trim() && issue.summary.trim() !== issue.question.trim() ? <p className="mapSheetText">{issue.summary}</p> : null}
      </div>
      <div className="mapSheetActions">
        <Link className="primary" href={goalHref||problemHref(issue)}>
          {goalHref?"Open goal":"Open brief"}
        </Link>
        {fromChat ? <Link href={`/chat?room=${issue.id}`}>Back to chat</Link> : null}
      </div>
    </section>
  );
}

function ideaIdFromKey(key: string) {
  const world = key.match(/^world-i-(\d+)$/);
  if (world) return Number(world[1]);
  const local = key.match(/^i(\d+)$/);
  return local ? Number(local[1]) : null;
}

function MapRow({
  item,
  active,
  onHover,
  onSelect,
  labelled = true,
}: {
  item: MapEntry;
  active: boolean;
  onHover: (key: string | null) => void;
  onSelect: () => void;
  labelled?: boolean;
}) {
  const { data } = useCommunity();
  const ideaId = item.kind === 2 ? ideaIdFromKey(item.key) : null;
  const post = ideaId == null ? undefined : data.posts.find((row) => row.id === ideaId);
  if (post) {
    return (
      <div
        id={labelled ? `map-row-${item.key}` : undefined}
        className={active ? "place ideaPlace chosen" : "place ideaPlace"}
        onMouseEnter={() => onHover(item.key)}
        onMouseLeave={() => onHover(null)}
        onClick={onSelect}
      >
        <IdeaCard idea={ideaCardModel(post, data.issues, data.plans[post.id])} layout="map" />
      </div>
    );
  }
  return (
    <div
      id={labelled ? `map-row-${item.key}` : undefined}
      className={active ? "place chosen" : "place"}
      onMouseEnter={() => onHover(item.key)}
      onMouseLeave={() => onHover(null)}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
      role="button"
      tabIndex={0}
    >
      <span className={`kindTag kind${item.kind}`}>{["Meeting", "Problem", item.goalId ? "Goal" : "Idea"][item.kind]}</span>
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
  );
}

function WorldwideSheet({
  items,
  activeKey,
  expanded,
  onExpanded,
  sheetRef,
  onSelect,
}: {
  items: MapEntry[];
  activeKey: string | null;
  expanded: boolean;
  onExpanded: (open: boolean) => void;
  sheetRef: RefObject<HTMLElement | null>;
  onSelect: (key: string) => void;
}) {
  const startY = useRef(0);
  const dragged = useRef(false);
  return (
    <section className={expanded ? "mapSheet worldwideSheet isOpen" : "mapSheet worldwideSheet"} ref={sheetRef} aria-label="Worldwide">
      <button
        type="button"
        className="mapSheetGrab"
        aria-expanded={expanded}
        onPointerDown={(event) => {
          startY.current = event.clientY;
          dragged.current = false;
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (Math.abs(startY.current - event.clientY) > 8) dragged.current = true;
        }}
        onPointerUp={(event) => {
          const dy = startY.current - event.clientY;
          if (dy > 28) onExpanded(true);
          else if (dy < -28) onExpanded(false);
          else if (!dragged.current) onExpanded(!expanded);
        }}
      >
        <i aria-hidden />
        <span className="sr">{expanded ? "Collapse worldwide list" : "Expand worldwide list"}</span>
      </button>
      <p className="worldwideNote">Global problems aren't tied to one place.</p>
      <div className="mapList worldwideList">
        {items.map((item) => (
          <MapRow
            key={item.key}
            item={item}
            active={item.key === activeKey}
            labelled={false}
            onHover={() => {}}
            onSelect={() => onSelect(item.key)}
          />
        ))}
        {!items.length ? <p className="mutedEmpty">Nothing in this view. Try another place or type.</p> : null}
      </div>
    </section>
  );
}

function spreadPin(leaflet: typeof import("leaflet"), map: LeafletMap, lat: number, lng: number, index: number, total: number) {
  const center = map.latLngToLayerPoint(leaflet.latLng(lat, lng));
  const radius = 26 + total * 1.5;
  const angle = (2 * Math.PI * index) / total - Math.PI / 2;
  const point = center.add(leaflet.point(Math.cos(angle) * radius, Math.sin(angle) * radius));
  const at = map.layerPointToLatLng(point);
  return { lat: at.lat, lng: at.lng };
}

function fitBoundsPad(map: LeafletMap, insets: Insets) {
  const pad = clampInsets(map.getSize(), insets);
  return {
    paddingTopLeft: [pad.left, pad.top] as [number, number],
    paddingBottomRight: [pad.right, pad.bottom] as [number, number],
    animate: false as const,
  };
}

function fitMap(leaflet: typeof import("leaflet"), map: LeafletMap, items: MapItem[], level: "all" | GeoLevel, place: PlaceChoice | null, insets: Insets) {
  if (map.getSize().x < 40 || map.getSize().y < 40) return;
  const maxZoom = level === "global" ? 2 : level === "country" ? 5 : level === "state" ? 7 : 12;
  const pad = fitBoundsPad(map, insets);
  if (level === "global") {
    map.fitBounds([[-56, -168], [78, 188]], { ...pad, maxZoom: 2 });
    return;
  }
  if (!items.length) {
    if ((level === "country" || place?.level === "country") && place?.country) {
      const centroid = countryCentroid(place.country);
      if (centroid) {
        map.setView([centroid.lat, centroid.lng], 4, { animate: false });
        return;
      }
    }
    const state = place?.level === "state" ? states().find((item) => item.name === place.state) : level === "state" ? null : null;
    if (state) map.fitBounds([[state.south, state.west], [state.north, state.east]], { ...pad, maxZoom });
    else if (level === "country" || (place && place.country === "United States")) map.fitBounds([[24.3, -125], [49.5, -66.5]], { ...pad, maxZoom });
    else map.fitBounds([[-20, -140], [68, 160]], { ...pad, maxZoom: 3 });
    return;
  }
  const bounds = leaflet.latLngBounds(items.map((item) => [item.lat, item.lng]));
  map.fitBounds(bounds.pad(0.18), { ...pad, maxZoom });
}
