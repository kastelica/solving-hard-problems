import { normalizeCountryName } from "./geo";

export type Centroid = { lat: number; lng: number };

/** Geographic centers for country-level problems that have no coordinates of their own. */
const CENTROIDS: Record<string, Centroid> = {
  "united states": { lat: 39.8283, lng: -98.5795 },
  "united states of america": { lat: 39.8283, lng: -98.5795 },
  usa: { lat: 39.8283, lng: -98.5795 },
  us: { lat: 39.8283, lng: -98.5795 },
  america: { lat: 39.8283, lng: -98.5795 },
  canada: { lat: 56.1304, lng: -106.3468 },
  ca: { lat: 56.1304, lng: -106.3468 },
  mexico: { lat: 23.6345, lng: -102.5528 },
  mx: { lat: 23.6345, lng: -102.5528 },
  "united kingdom": { lat: 54.2361, lng: -4.5481 },
  uk: { lat: 54.2361, lng: -4.5481 },
  "great britain": { lat: 54.2361, lng: -4.5481 },
  britain: { lat: 54.2361, lng: -4.5481 },
  england: { lat: 52.3555, lng: -1.1743 },
  scotland: { lat: 56.4907, lng: -4.2026 },
  wales: { lat: 52.1307, lng: -3.7837 },
  ireland: { lat: 53.1424, lng: -7.6921 },
  france: { lat: 46.2276, lng: 2.2137 },
  germany: { lat: 51.1657, lng: 10.4515 },
  spain: { lat: 40.4637, lng: -3.7492 },
  italy: { lat: 41.8719, lng: 12.5674 },
  portugal: { lat: 39.3999, lng: -8.2245 },
  netherlands: { lat: 52.1326, lng: 5.2913 },
  belgium: { lat: 50.5039, lng: 4.4699 },
  switzerland: { lat: 46.8182, lng: 8.2275 },
  sweden: { lat: 60.1282, lng: 18.6435 },
  norway: { lat: 60.472, lng: 8.4689 },
  denmark: { lat: 56.2639, lng: 9.5018 },
  finland: { lat: 61.9241, lng: 25.7482 },
  poland: { lat: 51.9194, lng: 19.1451 },
  ukraine: { lat: 48.3794, lng: 31.1656 },
  russia: { lat: 61.524, lng: 105.3188 },
  china: { lat: 35.8617, lng: 104.1954 },
  japan: { lat: 36.2048, lng: 138.2529 },
  "south korea": { lat: 35.9078, lng: 127.7669 },
  korea: { lat: 35.9078, lng: 127.7669 },
  india: { lat: 20.5937, lng: 78.9629 },
  pakistan: { lat: 30.3753, lng: 69.3451 },
  bangladesh: { lat: 23.685, lng: 90.3563 },
  indonesia: { lat: -0.7893, lng: 113.9213 },
  philippines: { lat: 12.8797, lng: 121.774 },
  vietnam: { lat: 14.0583, lng: 108.2772 },
  thailand: { lat: 15.87, lng: 100.9925 },
  australia: { lat: -25.2744, lng: 133.7751 },
  "new zealand": { lat: -40.9006, lng: 174.886 },
  brazil: { lat: -14.235, lng: -51.9253 },
  argentina: { lat: -38.4161, lng: -63.6167 },
  chile: { lat: -35.6751, lng: -71.543 },
  colombia: { lat: 4.5709, lng: -74.2973 },
  peru: { lat: -9.19, lng: -75.0152 },
  "south africa": { lat: -30.5595, lng: 22.9375 },
  nigeria: { lat: 9.082, lng: 8.6753 },
  kenya: { lat: -0.0236, lng: 37.9062 },
  egypt: { lat: 26.8206, lng: 30.8025 },
  morocco: { lat: 31.7917, lng: -7.0926 },
  israel: { lat: 31.0461, lng: 34.8516 },
  turkey: { lat: 38.9637, lng: 35.2433 },
  "saudi arabia": { lat: 23.8859, lng: 45.0792 },
  "united arab emirates": { lat: 23.4241, lng: 53.8478 },
  uae: { lat: 23.4241, lng: 53.8478 },
};

function countryKey(country: string) {
  return country
    .trim()
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function countryCentroid(country: string | null | undefined): Centroid | null {
  const named = normalizeCountryName(country);
  if (!named) return null;
  return CENTROIDS[countryKey(named)] ?? CENTROIDS[countryKey(country ?? "")] ?? null;
}
