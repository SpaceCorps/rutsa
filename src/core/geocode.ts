import { distanceMeters, type LatLon } from "@obop/trip-core";
import type { Place } from "./places.ts";

/**
 * Search and addresses on the map (G5, docs/spec.md 15.4): the requests to a Photon geocoder and
 * the reading of its answers, as pure functions. What leaves the phone is what the driver types,
 * the middle of the map to about 1 km (so that near places come first) and the language, for a
 * search; and the point of a pin the driver dropped, for its address. Never a position of a trip.
 *
 * Photon answers GeoJSON: a point and the properties of an OpenStreetMap object (its name, street,
 * house number, city, country ...).
 */

/** What a search found: a place to go to on the map. */
export interface GeoResult {
  /** Unique among the results of one answer. */
  id: string;
  /** What it is called: a name, else its street and number, else its town. */
  name: string;
  /** The rest of its address ("Drottninggatan 53, Stockholm, Sweden"), `null` when there is none. */
  address: string | null;
  at: LatLon;
}

/** The most results a search asks for. */
export const SEARCH_LIMIT = 8;

/** The fewest characters a search waits for: one or two find half a country. */
export const SEARCH_MIN_CHARS = 3;

/** The languages Photon names places in; any other gets the local names (`default`). */
const PHOTON_LANGUAGES = ["en", "de", "fr"] as const;

/** The language parameter of Photon for the app's language (`en`, `sv` ...). */
export function photonLanguage(language: string): string {
  const base = language.toLowerCase().split("-")[0] ?? "";
  return (PHOTON_LANGUAGES as readonly string[]).includes(base) ? base : "default";
}

/**
 * A query string of names and values, each encoded: built by hand, since the `URLSearchParams` of
 * React Native is not whole.
 */
function query(params: readonly (readonly [string, string])[]): string {
  return params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");
}

/**
 * The decimals of the middle of the map that a search sends: 2, about 1.1 km north to south and
 * 0.6 km east to west in Sweden. Enough to put the places of the town first; not where the car
 * is, though the map follows it while a trip records, and is centred on a trip's From or To in
 * Manual add (issue #9).
 */
export const NEAR_DECIMALS = 2;

/**
 * The address of a search for `typed`, near `near` (the middle of the map, to `NEAR_DECIMALS`), in
 * `language`.
 */
export function searchUrl(
  base: string,
  typed: string,
  near: LatLon | null,
  language: string,
): string {
  const params: [string, string][] = [
    ["q", typed.trim()],
    ["limit", String(SEARCH_LIMIT)],
    ["lang", photonLanguage(language)],
  ];
  if (near !== null) {
    params.push(["lat", near.lat.toFixed(NEAR_DECIMALS)], ["lon", near.lon.toFixed(NEAR_DECIMALS)]);
  }
  return `${base}/api/?${query(params)}`;
}

/** The address of the lookup of the address at a point. */
export function reverseUrl(base: string, at: LatLon, language: string): string {
  return `${base}/reverse?${query([
    ["lat", at.lat.toFixed(6)],
    ["lon", at.lon.toFixed(6)],
    ["limit", "1"],
    ["lang", photonLanguage(language)],
  ])}`;
}

/** The properties of a Photon feature that make its name and address. */
interface PhotonProperties {
  osm_type?: unknown;
  osm_id?: unknown;
  name?: unknown;
  street?: unknown;
  housenumber?: unknown;
  city?: unknown;
  locality?: unknown;
  district?: unknown;
  county?: unknown;
  state?: unknown;
  country?: unknown;
}

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : null;

/** The name and the rest of the address of a Photon feature; `null` when it has neither. */
function label(p: PhotonProperties): { name: string; address: string | null } | null {
  const street = text(p.street);
  const number = text(p.housenumber);
  const streetLine = street === null ? null : number === null ? street : `${street} ${number}`;
  const town = text(p.city) ?? text(p.locality) ?? text(p.district) ?? text(p.county);
  const name = text(p.name) ?? streetLine ?? town ?? text(p.state) ?? text(p.country) ?? null;
  if (name === null) return null;
  const parts: string[] = [];
  for (const part of [streetLine, town, text(p.country)]) {
    if (part !== null && part !== name && !parts.includes(part)) parts.push(part);
  }
  return { name, address: parts.length === 0 ? null : parts.join(", ") };
}

/**
 * The results of an answer of Photon (`/api` or `/reverse`). What cannot be read (not GeoJSON, a
 * feature without a point or a name) is passed over, so a strange answer gives fewer results, not
 * an error.
 */
export function readPhoton(answer: unknown): GeoResult[] {
  const features = (answer as { features?: unknown } | null)?.features;
  if (!Array.isArray(features)) return [];
  const results: GeoResult[] = [];
  const seen = new Set<string>();
  for (const [i, feature] of features.entries()) {
    const coordinates = (feature as { geometry?: { coordinates?: unknown } } | null)?.geometry
      ?.coordinates;
    if (!Array.isArray(coordinates)) continue;
    const [lon, lat] = coordinates as unknown[];
    if (typeof lon !== "number" || typeof lat !== "number") continue;
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    const properties = ((feature as { properties?: unknown }).properties ?? {}) as PhotonProperties;
    const named = label(properties);
    if (named === null) continue;
    const osm = `${text(properties.osm_type) ?? ""}${typeof properties.osm_id === "number" || typeof properties.osm_id === "string" ? properties.osm_id : ""}`;
    const id = osm === "" || seen.has(osm) ? `r${i}` : osm;
    seen.add(id);
    results.push({ id, ...named, at: { lat, lon } });
  }
  return results;
}

/** One line for an address: its name and the rest ("Drottninggatan 53, Stockholm, Sweden"). */
export function addressLine(result: Pick<GeoResult, "name" | "address">): string {
  return result.address === null ? result.name : `${result.name}, ${result.address}`;
}

/** The saved places whose name holds the typed text, whatever its capitals; those it starts first. */
export function placesMatching(places: readonly Place[], query: string): Place[] {
  const typed = query.trim().toLocaleLowerCase();
  if (typed === "") return [];
  const starts: Place[] = [];
  const holds: Place[] = [];
  for (const place of places) {
    const name = place.name.toLocaleLowerCase();
    if (name.startsWith(typed)) starts.push(place);
    else if (name.includes(typed)) holds.push(place);
  }
  return [...starts, ...holds];
}

/** How far a result is from the middle of the map, in metres. */
export function metresFrom(near: LatLon, at: LatLon): number {
  return distanceMeters(near, at);
}
