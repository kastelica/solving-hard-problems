"use client";

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import { markerHtml } from "./basemap";

const STREETS = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}";

export function MiniMap({ lat, lng, label }: { lat: number; lng: number; label: string }) {
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = frame.current;
    if (!host) return;
    let map: import("leaflet").Map | undefined;
    let cancelled = false;
    (async () => {
      const leaflet = await import("leaflet");
      if (cancelled || !host) return;
      map = leaflet.map(host, { zoomControl: false, attributionControl: false, scrollWheelZoom: false }).setView([lat, lng], 12);
      leaflet.tileLayer(STREETS, { maxZoom: 19, attribution: "Tiles © Esri" }).addTo(map);
      leaflet.marker([lat, lng], { icon: leaflet.divIcon({ className: "mapmark", html: markerHtml(1), iconSize: [32, 32], iconAnchor: [16, 16] }) }).addTo(map);
    })();
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [lat, lng]);
  return <div ref={frame} className="miniMap" role="img" aria-label={`Map of ${label}`} />;
}
