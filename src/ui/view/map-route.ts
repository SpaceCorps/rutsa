/**
 * The route of a trip as the map draws it (G2, docs/spec.md 15.4): its stored positions turned into
 * one line per segment, so a pause, which starts a new segment, leaves a gap and adds no straight
 * line across the place where the car was moved (the same rule as the distance, 14.2).
 */

/** A place on the map: longitude, then latitude, as MapLibre and GeoJSON take them. */
export type LngLat = readonly [longitude: number, latitude: number];

/** What the map needs of a stored position (`StoredPoint` of `core/types.ts`). */
export interface RoutePoint {
  lat: number;
  lon: number;
  /** The order it was stored in, over the whole trip. */
  seq: number;
  /** The segment it belongs to; a pause starts the next. */
  segment: number;
  /** When it was taken, in ms; the label of a route's ends shows it (G4). */
  t?: number;
}

/** The lines of a route, as GeoJSON: one LineString per segment that has two positions or more. */
export interface RouteLines {
  type: "FeatureCollection";
  features: {
    type: "Feature";
    properties: { segment: number };
    geometry: { type: "LineString"; coordinates: [number, number][] };
  }[];
}

/** No route: nothing is drawn. */
export const NO_ROUTE: RouteLines = { type: "FeatureCollection", features: [] };

/** The positions in the order they were stored, whatever order they came in. */
function inOrder(points: readonly RoutePoint[]): RoutePoint[] {
  return [...points].sort((a, b) => a.seq - b.seq);
}

/**
 * The lines of a route: the positions of each segment joined in the order they were stored. A
 * segment of one position has no line (its place is still the last position when it is the newest).
 */
export function routeLines(points: readonly RoutePoint[]): RouteLines {
  const bySegment = new Map<number, [number, number][]>();
  for (const point of inOrder(points)) {
    const line = bySegment.get(point.segment) ?? [];
    line.push([point.lon, point.lat]);
    bySegment.set(point.segment, line);
  }
  const features = [...bySegment.entries()]
    .sort(([a], [b]) => a - b)
    .filter(([, coordinates]) => coordinates.length >= 2)
    .map(([segment, coordinates]) => ({
      type: "Feature" as const,
      properties: { segment },
      geometry: { type: "LineString" as const, coordinates },
    }));
  return features.length === 0 ? NO_ROUTE : { type: "FeatureCollection", features };
}

/** The newest stored position, or `null` when there is none. */
export function lastPosition(points: readonly RoutePoint[]): LngLat | null {
  let newest: RoutePoint | null = null;
  for (const point of points) if (newest === null || point.seq > newest.seq) newest = point;
  return newest === null ? null : [newest.lon, newest.lat];
}

/** The first and the last stored position of a route: its start and its end (G3). */
export interface RouteEnds {
  start: LngLat;
  end: LngLat;
}

/** The start and the end of a route, or `null` without positions. */
export function routeEnds(points: readonly RoutePoint[]): RouteEnds | null {
  const ordered = inOrder(points);
  const first = ordered[0];
  const last = ordered[ordered.length - 1];
  if (first === undefined || last === undefined) return null;
  return { start: [first.lon, first.lat], end: [last.lon, last.lat] };
}

/**
 * The pauses of a route as lines (G3): from the last position of each segment to the first of the
 * next, where the recording went on. They show where the car stood or was moved, and count for
 * nothing (the distance leaves them out, 14.2); the map draws them thin and dashed.
 */
export function pauseLinks(points: readonly RoutePoint[]): RouteLines {
  const firstOf = new Map<number, RoutePoint>();
  const lastOf = new Map<number, RoutePoint>();
  for (const point of inOrder(points)) {
    if (!firstOf.has(point.segment)) firstOf.set(point.segment, point);
    lastOf.set(point.segment, point);
  }
  const segments = [...firstOf.keys()].sort((a, b) => a - b);
  const features: RouteLines["features"] = [];
  for (let i = 1; i < segments.length; i++) {
    const from = lastOf.get(segments[i - 1]!)!;
    const to = firstOf.get(segments[i]!)!;
    features.push({
      type: "Feature",
      properties: { segment: segments[i]! },
      geometry: {
        type: "LineString",
        coordinates: [
          [from.lon, from.lat],
          [to.lon, to.lat],
        ],
      },
    });
  }
  return features.length === 0 ? NO_ROUTE : { type: "FeatureCollection", features };
}

/** A box round places: west, south, east, north, as MapLibre takes it. */
export type Bounds = readonly [west: number, south: number, east: number, north: number];

/**
 * The least size of the box round a route, in degrees: a few hundred metres, so a route of one
 * position, or of a car that stood, opens on its street and not on a single house.
 */
export const LEAST_SPAN = 0.004;

/** The box round all positions of a route, at least `LEAST_SPAN` wide and high; `null` without any. */
export function routeBounds(points: readonly RoutePoint[]): Bounds | null {
  if (points.length === 0) return null;
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const { lon, lat } of points) {
    west = Math.min(west, lon);
    east = Math.max(east, lon);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  const widen = (low: number, high: number): [number, number] => {
    const missing = LEAST_SPAN - (high - low);
    return missing > 0 ? [low - missing / 2, high + missing / 2] : [low, high];
  };
  const [w, e] = widen(west, east);
  const [s, n] = widen(south, north);
  return [w, s, e, n];
}

/** When a route began and ended: the times of its first and its last position, when known (G4). */
export function routeTimes(points: readonly RoutePoint[]): {
  start: number | null;
  end: number | null;
} {
  const ordered = inOrder(points);
  return {
    start: ordered[0]?.t ?? null,
    end: ordered[ordered.length - 1]?.t ?? null,
  };
}
