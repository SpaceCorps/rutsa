import { metresFrom, placesMatching, type GeoResult } from "../../core/geocode.ts";
import type { Place } from "../../core/places.ts";

/** A point: latitude and longitude. */
type LatLon = { lat: number; lon: number };

/**
 * The list of the search of the map (G5, docs/spec.md 15.4), as pure functions: the saved places
 * whose name holds the text first (found without the network), then what the geocoder found, each
 * with how far it is from the middle of the map, and one line on how the search stands.
 */

/** One row of the list. */
export type SearchRow =
  | { kind: "place"; key: string; title: string; subtitle: string; place: Place }
  | { kind: "result"; key: string; title: string; subtitle: string; result: GeoResult };

/** Where the geocoder's search stands (`useSearch`), as the list needs it. */
export type SearchStatus =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "done"; results: readonly GeoResult[] }
  | { status: "offline" }
  | { status: "failed" };

export interface SearchWords {
  /** The kind of a saved place in its row. */
  saved: string;
  km: (metres: number) => string;
  searching: string;
  offline: string;
  failed: string;
  nothing: string;
}

export function searchRows(
  typed: string,
  places: readonly Place[],
  search: SearchStatus,
  near: LatLon | null,
  words: SearchWords,
): SearchRow[] {
  const away = (at: LatLon) => (near === null ? null : words.km(metresFrom(near, at)));
  const line = (...parts: (string | null)[]) =>
    parts.filter((part): part is string => part !== null).join(" · ");
  const rows: SearchRow[] = placesMatching(places, typed).map((place) => ({
    kind: "place",
    key: `place-${place.id}`,
    title: place.name,
    subtitle: line(words.saved, away(place)),
    place,
  }));
  if (search.status === "done") {
    for (const result of search.results) {
      rows.push({
        kind: "result",
        key: `result-${result.id}`,
        title: result.name,
        subtitle: line(result.address, away(result.at)),
        result,
      });
    }
  }
  return rows;
}

/** The line under the list: how the search stands, `null` when the rows say it all. */
export function searchNote(
  search: SearchStatus,
  rows: readonly SearchRow[],
  words: SearchWords,
): string | null {
  switch (search.status) {
    case "idle":
      return null;
    case "loading":
      return words.searching;
    case "offline":
      return words.offline;
    case "failed":
      return words.failed;
    case "done":
      return rows.length === 0 ? words.nothing : null;
  }
}

/**
 * The search of a map as the screen holds it (`useMapSearch`) and hands it to what draws it: open
 * or folded, what is typed, the rows and the line under them. `onCameraChange` keeps the middle of
 * the map, near which it looks.
 */
export interface MapSearch {
  open: boolean;
  show: () => void;
  close: () => void;
  typed: string;
  type: (text: string) => void;
  rows: SearchRow[];
  note: string | null;
  onCameraChange: (center: readonly [number, number]) => void;
}
