import { nearestPlace, type Place } from "../../core/places.ts";
import { formatClock } from "../../core/present.ts";
import type { RouteEnds } from "./map-route.ts";

/**
 * The saved places on the map and the words over a route's ends (G4, docs/spec.md 15.4), as pure
 * functions.
 */

/** The saved places as GeoJSON points, with their id and name for the label and a tap. */
export interface PlaceFeatures {
  type: "FeatureCollection";
  features: {
    type: "Feature";
    id: string;
    properties: { id: string; name: string };
    geometry: { type: "Point"; coordinates: [number, number] };
  }[];
}

export function placeFeatures(places: readonly Place[]): PlaceFeatures {
  return {
    type: "FeatureCollection",
    features: places.map((place) => ({
      type: "Feature",
      id: place.id,
      properties: { id: place.id, name: place.name },
      geometry: { type: "Point", coordinates: [place.lon, place.lat] },
    })),
  };
}

/** Which end of a route was tapped. */
export type End = "start" | "end";

/**
 * The words over an end of a route when it is tapped: which end, the saved place it is at when one
 * is near (`NEAR_M`), and its time ("Start · Office · 22:14"). The address comes with a geocoder
 * (G5); until then the place and the time say where and when.
 */
export function endLabel(
  end: End,
  ends: RouteEnds,
  times: { start: number | null; end: number | null },
  places: readonly Place[],
  words: { start: string; end: string },
  locale: string,
  timeZone: string,
): string {
  const at = end === "start" ? ends.start : ends.end;
  const place = nearestPlace(places, { lon: at[0], lat: at[1] });
  const t = end === "start" ? times.start : times.end;
  return [
    end === "start" ? words.start : words.end,
    place?.name ?? null,
    t === null ? null : formatClock(t, locale, timeZone),
  ]
    .filter((part): part is string => part !== null)
    .join(" · ");
}
