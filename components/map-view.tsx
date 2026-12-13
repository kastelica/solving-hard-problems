"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Map as LeafletMap, LayerGroup } from "leaflet";
import "leaflet/dist/leaflet.css";
import { useCommunity } from "@/lib/store";
import { Area, cities, matchesArea, states } from "@/lib/gazetteer";
import { PageFrame } from "./filters-panel";

type Marker = { key: string; name: string; kind: number; sub: string; lat: number; lng: number };

export function MapView() {
  const params = useSearchParams();
  const { data, open } = useCommunity();
  const frame = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const layerRef = useRef<LayerGroup | null>(null);
  const [area, setArea] = useState<Area>({ kind: "city", name: "San Diego", city: cities().find((city) => city.name === "San Diego")! });
  const [railOpen, setRailOpen] = useState(false);
  const [kind, setKind] = useState(-1);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const cityList = cities();
  const stateList = states();

  const markers = useMemo<Marker[]>(() => {
    const items: Marker[] = [];
    data.events.forEach((event) => {
      const pin = data.locations[`m${event.id}`];
      if (pin) items.push({ key: pin.id, name: event.title, kind: 0, sub: "Meeting", lat: pin.lat, lng: pin.lng });
    });
    data.issues.forEach((issue) => {
      const pin = data.locations[`p${issue.id}`];
      if (pin) items.push({ key: pin.id, name: issue.title, kind: 1, sub: issue.siteScope || issue.scope, lat: pin.lat, lng: pin.lng });
    });
    data.posts.forEach((post) => {
      if (post.kind !== 3) return;
      const target = data.plans[post.id]?.targets?.[0] ?? post.issueId;
      const pin = data.locations[`p${target}`];
      if (pin) items.push({ key: `i${post.id}`, name: post.body, kind: 2, sub: "Idea", lat: pin.lat, lng: pin.lng });
    });
    return items.filter((item) => (kind === -1 || item.kind === kind) && matchesArea(area, item.lat, item.lng, `${item.name}, ${item.sub}`) && `${item.name} ${item.sub}`.toLowerCase().includes(query.toLowerCase()));
  }, [data, kind, area, query]);

  useEffect(() => {
    let cancelled = false;
    const host = frame.current;
    if (!host) return;
    (async () => {
      const leaflet = await import("leaflet");
      if (cancelled || mapRef.current) return;
      const map = leaflet.map(host, { zoomControl: true, scrollWheelZoom: false }).setView([32.72, -117.16], 11);
      mapRef.current = map;
      layerRef.current = leaflet.layerGroup().addTo(map);
      leaflet.control.scale({ imperial: true, metric: true }).addTo(map);
      map.on("click", (event) => {
        if (host.dataset.drop === "1") open({ type: "drop", lat: event.latlng.lat, lng: event.latlng.lng });
      });
      const [us, region] = await Promise.all([fetch("/geo/us.json").then((response) => response.json()), fetch("/geo/region.json").then((response) => response.json())]);
      if (cancelled) return;
      const paint = (rings: number[][][], fill: string, color: string) => {
        leaflet.polygon(rings.map((ring) => [ring] as unknown as [number, number][][]), { fillColor: fill, color, weight: 0.8, fillOpacity: 1, interactive: false }).addTo(map);
      };
      if (us?.neighbors) paint(us.neighbors, "#e0e3d6", "#b9c4b6");
      if (us?.states) paint(us.states, "#f6f1df", "#b5b4a1");
      if (region?.lakes) paint(region.lakes, "#aad5df", "#8ec4d4");
      map.invalidateSize();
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
      const leaflet = await import("leaflet");
      if (cancelled) return;
      group.clearLayers();
      markers.forEach((item) => {
        const marker = leaflet.marker([item.lat, item.lng], {
          icon: leaflet.divIcon({ className: "mapmark", html: `<span class="pin kind${item.kind}">${item.kind === 0 ? "M" : item.kind === 1 ? "P" : "I"}</span>`, iconSize: [36, 36] }),
          title: item.name,
        });
        marker.bindPopup(`<strong>${item.name}</strong><br>${item.sub}`);
        marker.addTo(group);
      });
      if (area.kind === "usa") map.flyToBounds([[24.3, -125], [49.5, -66.5]], { padding: [24, 24], duration: 0.6 });
      else if (area.kind === "state") map.flyToBounds([[area.area.south, area.area.west], [area.area.north, area.area.east]], { padding: [24, 24], duration: 0.6 });
      else map.flyTo([area.city.lat, area.city.lng], area.city.zoom, { duration: 0.6 });
    })();
    return () => {
      cancelled = true;
    };
  }, [markers, area]);

  useEffect(() => {
    if (params.get("drop") === "1" && frame.current) frame.current.dataset.drop = "1";
  }, [params]);

  const shownCities = cityList.filter((city) => city.name.toLowerCase().includes(filter.toLowerCase()));
  const shownStates = stateList.filter((item) => item.name.toLowerCase().includes(filter.toLowerCase()));
  const countFor = (candidate: Area) => markers.length && candidate.name === area.name ? markers.length : data.issues.filter((issue) => {
    const pin = data.locations[`p${issue.id}`];
    return pin ? matchesArea(candidate, pin.lat, pin.lng, pin.label) : (issue.siteScope || issue.scope) === candidate.name;
  }).length;

  return (
    <section className="wrap local">
      <PageFrame
        title="Community map"
        activeCount={Number(kind !== -1) + Number(Boolean(query)) + Number(area.name !== "San Diego")}
        action={
          <button type="button" className="primary" onClick={() => frame.current && (frame.current.dataset.drop = frame.current.dataset.drop === "1" ? "0" : "1")}>
            + Drop a pin
          </button>
        }
        controls={
          <>
            <div className="chips">
              {["All", "Meetings", "Problems", "Ideas"].map((label, index) => (
                <button key={label} type="button" className={kind === index - 1 ? "primary" : "outline"} onClick={() => setKind(index - 1)}>
                  {label}
                </button>
              ))}
              <button type="button" className="railToggle outline" onClick={() => setRailOpen((value) => !value)}>
                Places
              </button>
            </div>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search map" aria-label="Search map" />
          </>
        }
      >
        <div className={railOpen ? "mapStage railOpen" : "mapStage"}>
          <aside className="placeRail">
            <h2>Places</h2>
            <input className="railSearch" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Filter cities and states" aria-label="Filter cities and states" />
            <div className="railShortcuts">
              <button type="button" className="railItem" aria-current={area.name === "San Diego"} onClick={() => setArea({ kind: "city", name: "San Diego", city: cityList.find((city) => city.name === "San Diego")! })}>San Diego</button>
              <button type="button" className="railItem" aria-current={area.name === "California"} onClick={() => setArea({ kind: "state", name: "California", area: stateList.find((item) => item.name === "California")! })}>California</button>
              <button type="button" className="railItem" aria-current={area.kind === "usa"} onClick={() => setArea({ kind: "usa", name: "USA" })}>USA</button>
            </div>
            <p className="railLabel">Cities</p>
            <div className="railList">
              {shownCities.map((city) => (
                <button key={city.name} type="button" className="railItem" aria-current={area.kind === "city" && area.name === city.name} onClick={() => setArea({ kind: "city", name: city.name, city })}>
                  <span>{city.name}</span>
                  <span className="railCount">{countFor({ kind: "city", name: city.name, city })}</span>
                </button>
              ))}
            </div>
            <p className="railLabel">States</p>
            <div className="railList">
              {shownStates.map((item) => (
                <button key={item.abbr} type="button" className="railItem" aria-current={area.kind === "state" && area.name === item.name} onClick={() => setArea({ kind: "state", name: item.name, area: item })}>
                  <span>{item.name}</span>
                  <span className="railCount">{countFor({ kind: "state", name: item.name, area: item })}</span>
                </button>
              ))}
            </div>
          </aside>
          <div className="geoLayout">
            <div className="geoFrame">
              <div id="geo" ref={frame} aria-label="Interactive community map" />
            </div>
            <aside id="results">
              <strong>{markers.length} in view</strong>
              {markers.slice(0, 8).map((item) => (
                <button key={item.key} type="button" className="place" onClick={() => open(item.kind === 2 ? { type: "idea", id: Number(item.key.slice(1)) } : { type: "search" })}>
                  <span className={`kindTag kind${item.kind}`}>{item.sub}</span>
                  <span><b>{item.name}</b></span>
                </button>
              ))}
            </aside>
          </div>
        </div>
      </PageFrame>
    </section>
  );
}
