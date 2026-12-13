export type BasemapName = "Map" | "Satellite" | "Terrain";

export const BASEMAPS: BasemapName[] = ["Map", "Satellite", "Terrain"];

const carto = "© OpenStreetMap © CARTO";
const esri = "Tiles © Esri";

export function markerHtml(kind: number) {
  const paths = [
    `<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>`,
    `<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>`,
    `<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12c.6.6 1 1.5 1 2h6c0-.5.4-1.4 1-2a7 7 0 0 0-4-12z"/>`,
  ];
  return `<span class="markerPin kind${kind}"><svg viewBox="0 0 24 24" aria-hidden="true">${paths[kind] ?? paths[1]}</svg></span>`;
}

export function addBasemap(leaflet: typeof import("leaflet"), map: import("leaflet").Map, name: BasemapName) {
  const streets = leaflet.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
    subdomains: "abcd",
    maxZoom: 20,
    attribution: carto,
  });
  const imagery = leaflet.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 19,
    attribution: esri,
  });
  const labels = leaflet.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 19,
  });
  const satellite = leaflet.layerGroup([imagery, labels]);
  const terrain = leaflet.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 19,
    attribution: esri,
  });
  const layers = { Map: streets, Satellite: satellite, Terrain: terrain };
  layers[name].addTo(map);
  return layers;
}
