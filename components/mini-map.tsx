"use client";

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import { markerHtml } from "./basemap";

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
      leaflet.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", { subdomains: "abcd", maxZoom: 20 }).addTo(map);
      leaflet.marker([lat, lng], { icon: leaflet.divIcon({ className: "mapmark", html: markerHtml(1), iconSize: [32, 32], iconAnchor: [16, 16] }) }).addTo(map);
    })();
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [lat, lng]);
  return <div ref={frame} className="miniMap" role="img" aria-label={`Map of ${label}`} />;
}
