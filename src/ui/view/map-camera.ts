import type { Readiness } from "../../core/liveness.ts";
import type { Trip } from "../../core/types.ts";
import { routeBounds, type Bounds, type LngLat, type RoutePoint } from "./map-route.ts";

/**
 * How the map of the home screen moves (G2, docs/spec.md 15.4), as pure functions: whether it
 * follows the phone, where it opens, and where the phone's position comes from.
 */

/**
 * `follow`: the map keeps the phone's position in the middle as it moves. `free`: the driver moved
 * the map by hand, and it stays where they left it until Show my location.
 */
export type Follow = "follow" | "free";

export type FollowEvent =
  /** The driver panned, zoomed or turned the map with a finger. */
  | { type: "gesture" }
  /** Show my location. */
  | { type: "locate" }
  /** A trip started (Start, or Resume after a pause): the map follows the car again. */
  | { type: "trip" };

/** The way of following after `event`: a finger frees the map, the rest make it follow again. */
export function followAfter(event: FollowEvent): Follow {
  return event.type === "gesture" ? "free" : "follow";
}

/** How close the map comes to what a search found (G5): its street and the houses round it. */
export const FOUND_ZOOM = 16;

/** How close the map comes to the phone's position: a few streets. */
export const POSITION_ZOOM = 15;

/** How close it opens on the last place of the last trip, when the phone's position is not known. */
export const LAST_PLACE_ZOOM = 13;

/** Where the map opens when nothing is known: Stockholm, the city of the first country (BR-11). */
export const DEFAULT_VIEW = { center: [18.0686, 59.3293] as LngLat, zoom: 11 };

/**
 * Where the camera opens: a place and how close it comes, or a box it fits with some space round it
 * (the route of a trip, G3).
 */
export type View = { center: LngLat; zoom: number } | { bounds: Bounds; padding: number };

/**
 * Where the map should be before the driver touched it: the phone's position when it is known,
 * else the last place of the last trip, else Stockholm.
 */
export function openingView(
  position: LngLat | null,
  lastPlace: LngLat | null,
): { center: LngLat; zoom: number } {
  if (position !== null) return { center: position, zoom: POSITION_ZOOM };
  if (lastPlace !== null) return { center: lastPlace, zoom: LAST_PLACE_ZOOM };
  return DEFAULT_VIEW;
}

/**
 * The newest recorded trip that has ended, whose last position is the last place the map knows;
 * `null` before the first. A trip added by hand has no positions and is passed over.
 */
export function lastRecordedTrip(trips: readonly Trip[]): Trip | null {
  let last: Trip | null = null;
  for (const trip of trips) {
    if (trip.state !== "ended" || trip.source !== "recorded") continue;
    if (last === null || trip.startedAt > last.startedAt) last = trip;
  }
  return last;
}

/**
 * Where the phone's position comes from:
 * - `trip`: a trip records, so the location service runs already; its newest stored position is
 *   the phone's, and nothing else asks for one;
 * - `watch`: no trip records, and the map is on the screen with location allowed: the map asks for
 *   the position while it is seen (`native/position.ts`);
 * - `none`: location is not allowed or switched off, the map is not seen, or the app is in the
 *   background: nothing is asked and no position is drawn.
 */
export type PositionSource = "trip" | "watch" | "none";

export function positionSource({
  recording,
  readiness,
  seen,
  inFront,
}: {
  /** A trip is recording (not paused). */
  recording: boolean;
  /** What the phone says about location (`locationReadiness`), `null` before its first answer. */
  readiness: Readiness | null;
  /** The map's tab is shown, with no screen over it. */
  seen: boolean;
  /** The app is in front. */
  inFront: boolean;
}): PositionSource {
  if (recording) return "trip";
  if (!seen || !inFront) return "none";
  // An approximate position is enough to show where the phone is, not to record a trip.
  return readiness === "ready" || readiness === "approximate" ? "watch" : "none";
}

/**
 * What Show my location does (G2b): with location allowed and on, the map follows the phone;
 * otherwise (not allowed, switched off, or not known yet) it leads to the way to allow it
 * (`permissions` with `locate`), which comes back to the map once it is.
 */
export function locateAction(readiness: Readiness | null): "follow" | "allow" {
  return readiness === "ready" || readiness === "approximate" ? "follow" : "allow";
}

/** The space round a route fitted into the map, in dp: its ends stay clear of the edges. */
export const TRIP_PADDING = 36;

/** The view of a trip's route (G3): the box round its positions; `null` without any. */
export function tripView(points: readonly RoutePoint[]): View | null {
  const bounds = routeBounds(points);
  return bounds === null ? null : { bounds, padding: TRIP_PADDING };
}

/**
 * Whether a trip's screen shows its route on a map: a recorded trip with a stored position (G3),
 * a trip added by hand with the route it was marked with (G4c: From and To at least). One added by
 * hand before G4c has none.
 */
export function showsRoute(trip: Pick<Trip, "source">, positions: number, marks = 0): boolean {
  return trip.source === "recorded" ? positions > 0 : marks >= 2;
}

/** How long the map takes to glide to the phone, in milliseconds. */
export const GLIDE_MS = 600;

/**
 * Where the camera glides to the phone's position: always to its place, and close
 * (`POSITION_ZOOM`) when `zoomIn`: the first time the map finds the phone, and on Show my
 * location, which brings the phone back into view whatever the driver had zoomed to. A new position
 * while the map follows keeps the zoom the driver chose. One glide for each press: a second glide
 * started at once cuts the first short (the zoom of Show my location was lost so, G3).
 */
export function glideTo(
  position: LngLat,
  zoomIn: boolean,
): { center: [number, number]; zoom?: number; duration: number } {
  return {
    center: [position[0], position[1]],
    ...(zoomIn ? { zoom: POSITION_ZOOM } : {}),
    duration: GLIDE_MS,
  };
}
