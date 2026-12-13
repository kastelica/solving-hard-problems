"use client";

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import { addBasemap, markerHtml } from "@/components/basemap";

export function PlacePicker({
  lat,
  lng,
  onPick,
}: {
  lat: number | null;
  lng: number | null;
  onPick: (lat: number, lng: number) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const markerRef = useRef<import("leaflet").Marker | null>(null);
  const onPickRef = useRef(onPick);
  const pointRef = useRef({ lat, lng });
  onPickRef.current = onPick;
  pointRef.current = { lat, lng };

  useEffect(() => {
    const node = host.current;
    if (!node) return;
    let cancelled = false;
    (async () => {
      const leaflet = await import("leaflet");
      if (cancelled || mapRef.current || !host.current) return;
      const start = pointRef.current;
      const hasPoint = start.lat != null && start.lng != null;
      const map = leaflet.map(host.current, { zoomControl: true, scrollWheelZoom: false }).setView(hasPoint ? [start.lat as number, start.lng as number] : [39.8, -98.6], hasPoint ? 11 : 4);
      addBasemap(leaflet, map, "Map");
      map.on("click", (event) => {
        onPickRef.current(Number(event.latlng.lat.toFixed(5)), Number(event.latlng.lng.toFixed(5)));
      });
      mapRef.current = map;
      if (hasPoint) markerRef.current = pin(leaflet, map, start.lat as number, start.lng as number);
      map.invalidateSize();
    })();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    let cancelled = false;
    (async () => {
      const leaflet = await import("leaflet");
      if (cancelled) return;
      if (lat == null || lng == null) {
        markerRef.current?.remove();
        markerRef.current = null;
        return;
      }
      if (!markerRef.current) markerRef.current = pin(leaflet, map, lat, lng);
      else markerRef.current.setLatLng([lat, lng]);
      map.setView([lat, lng], Math.max(map.getZoom(), 8));
    })();
    return () => {
      cancelled = true;
    };
  }, [lat, lng]);

  return <div ref={host} className="placeMap" role="application" aria-label="Map. Click to set coordinates." />;
}

function pin(leaflet: typeof import("leaflet"), map: import("leaflet").Map, lat: number, lng: number) {
  return leaflet
    .marker([lat, lng], {
      icon: leaflet.divIcon({ className: "mapmark", html: markerHtml(1), iconSize: [32, 32], iconAnchor: [16, 16] }),
    })
    .addTo(map);
}
