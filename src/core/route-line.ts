import { distanceMeters, type LatLon } from "@obop/trip-core";

/**
 * A route marked by hand on the map (G4b, docs/spec.md 15.4): its points joined in order by
 * straight lines, the start first and the end last, with the points on the way between. The roads
 * come later (a routing step); until then the length is the length of the straight lines.
 */

/** The length of a line through `points` in order, in metres; 0 for fewer than two. */
export function lineMeters(points: readonly LatLon[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distanceMeters(points[i - 1]!, points[i]!);
  return total;
}
