import places from "@/public/geo/places.json";
import { miles } from "./model";

export type City = {
  name: string;
  state: string;
  lat: number;
  lng: number;
  radius: number;
  zoom: number;
};

export type StateArea = {
  name: string;
  abbr: string;
  south: number;
  west: number;
  north: number;
  east: number;
};

type PlaceRow = [string, number, number];

const extraCities: City[] = [
  { name: "San Francisco", state: "California", lat: 37.7749, lng: -122.4194, radius: 18, zoom: 11 },
  { name: "Chicago", state: "Illinois", lat: 41.8781, lng: -87.6298, radius: 28, zoom: 10 },
];

export const STATES: StateArea[] = [
  { name: "California", abbr: "CA", south: 32.5, west: -124.5, north: 42.05, east: -114.13 },
  { name: "Texas", abbr: "TX", south: 25.84, west: -106.65, north: 36.5, east: -93.51 },
  { name: "New York", abbr: "NY", south: 40.5, west: -79.76, north: 45.02, east: -71.86 },
  { name: "Florida", abbr: "FL", south: 24.52, west: -87.63, north: 31.0, east: -80.03 },
  { name: "Washington", abbr: "WA", south: 45.54, west: -124.85, north: 49.0, east: -116.92 },
  { name: "Colorado", abbr: "CO", south: 36.99, west: -109.06, north: 41.0, east: -102.04 },
  { name: "Arizona", abbr: "AZ", south: 31.33, west: -114.82, north: 37.0, east: -109.04 },
  { name: "Georgia", abbr: "GA", south: 30.36, west: -85.61, north: 35.0, east: -80.84 },
  { name: "Illinois", abbr: "IL", south: 36.97, west: -91.51, north: 42.51, east: -87.02 },
  { name: "Louisiana", abbr: "LA", south: 28.93, west: -94.04, north: 33.02, east: -88.82 },
  { name: "Massachusetts", abbr: "MA", south: 41.24, west: -73.51, north: 42.89, east: -69.93 },
  { name: "Maine", abbr: "ME", south: 43.06, west: -71.08, north: 47.46, east: -66.95 },
  { name: "Michigan", abbr: "MI", south: 41.7, west: -90.42, north: 48.3, east: -82.41 },
  { name: "Montana", abbr: "MT", south: 44.36, west: -116.05, north: 49.0, east: -104.04 },
  { name: "New Mexico", abbr: "NM", south: 31.33, west: -109.05, north: 37.0, east: -103.0 },
  { name: "North Carolina", abbr: "NC", south: 33.84, west: -84.32, north: 36.59, east: -75.46 },
  { name: "North Dakota", abbr: "ND", south: 45.94, west: -104.05, north: 49.0, east: -96.55 },
  { name: "Pennsylvania", abbr: "PA", south: 39.72, west: -80.52, north: 42.27, east: -74.69 },
  { name: "South Dakota", abbr: "SD", south: 42.48, west: -104.06, north: 45.94, east: -96.44 },
  { name: "Tennessee", abbr: "TN", south: 34.98, west: -90.31, north: 36.68, east: -81.65 },
  { name: "Virginia", abbr: "VA", south: 36.54, west: -83.68, north: 39.47, east: -75.24 },
  { name: "Wisconsin", abbr: "WI", south: 42.49, west: -92.89, north: 47.08, east: -86.25 },
];

const preferredCities = [
  "San Diego",
  "Los Angeles",
  "San Francisco",
  "Sacramento",
  "Austin",
  "Denver",
  "Seattle",
  "Chicago",
  "Boston",
  "New York",
];

const preferredStates = ["California", "Texas", "New York", "Florida", "Washington", "Colorado"];

function city(name: string, state: string, lat: number, lng: number): City {
  const big = ["Los Angeles", "New York", "Chicago", "Houston"].includes(name);
  return { name, state, lat, lng, radius: big ? 30 : name === "San Diego" ? 22 : 24, zoom: big ? 10 : 11 };
}

export function cities(): City[] {
  const map = new Map<string, City>();
  for (const row of places.california as PlaceRow[]) {
    map.set(row[0], city(row[0], "California", row[1], row[2]));
  }
  for (const row of places.national as PlaceRow[]) {
    const [name, abbr] = row[0].split(", ");
    const state = STATES.find((item) => item.abbr === abbr)?.name ?? abbr;
    map.set(name, city(name, state, row[1], row[2]));
  }
  for (const item of extraCities) map.set(item.name, item);
  const list = [...map.values()];
  return list.sort((a, b) => {
    const ai = preferredCities.indexOf(a.name);
    const bi = preferredCities.indexOf(b.name);
    if (ai !== -1 || bi !== -1) return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    return a.name.localeCompare(b.name);
  });
}

export function states() {
  return [...STATES].sort((a, b) => {
    const ai = preferredStates.indexOf(a.name);
    const bi = preferredStates.indexOf(b.name);
    if (ai !== -1 || bi !== -1) return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    return a.name.localeCompare(b.name);
  });
}

export type Area =
  | { kind: "usa"; name: "USA" }
  | { kind: "state"; name: string; area: StateArea }
  | { kind: "city"; name: string; city: City };

export function pointInState(lat: number, lng: number, area: StateArea) {
  return lat >= area.south && lat <= area.north && lng >= area.west && lng <= area.east;
}

export function labelState(label: string) {
  const match = /, ([A-Z]{2})$/.exec(label);
  if (!match) return null;
  return STATES.find((item) => item.abbr === match[1]) ?? null;
}

export function matchesArea(area: Area, lat: number, lng: number, label: string) {
  if (area.kind === "usa") return true;
  const tagged = labelState(label);
  if (area.kind === "state") {
    if (tagged) return tagged.abbr === area.area.abbr;
    return pointInState(lat, lng, area.area);
  }
  if (tagged && tagged.name !== area.city.state && !label.toLowerCase().startsWith(area.city.name.toLowerCase())) {
    return false;
  }
  if (label.toLowerCase().startsWith(area.city.name.toLowerCase())) return true;
  return miles(lat, lng, area.city.lat, area.city.lng) <= area.city.radius;
}
