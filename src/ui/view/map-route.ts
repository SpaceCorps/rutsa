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
