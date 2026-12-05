import type { Readiness } from "../../core/liveness.ts";
import type { Trip } from "../../core/types.ts";
import type { LngLat } from "./map-route.ts";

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

/** How close the map comes to the phone's position: a few streets. */
export const POSITION_ZOOM = 15;

/** How close it opens on the last place of the last trip, when the phone's position is not known. */
export const LAST_PLACE_ZOOM = 13;

/** Where the map opens when nothing is known: Stockholm, the city of the first country (BR-11). */
export const DEFAULT_VIEW = { center: [18.0686, 59.3293] as LngLat, zoom: 11 };

/** A place for the camera and how close it comes. */
export interface View {
  center: LngLat;
  zoom: number;
}

/**
 * Where the map should be before the driver touched it: the phone's position when it is known,
 * else the last place of the last trip, else Stockholm.
 */
export function openingView(position: LngLat | null, lastPlace: LngLat | null): View {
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
