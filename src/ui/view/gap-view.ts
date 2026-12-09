import { gapCuts, wayLine, type Gap, type GapWay } from "../../core/gaps.ts";
import { dayKey, formatClock, formatShortDate } from "../../core/present.ts";
import type { Plan } from "./map-plan.ts";
import {
  pauseLinks,
  routeLines,
  type LngLat,
  type RouteLines,
  type RoutePoint,
} from "./map-route.ts";

/**
 * When a gap in a recording lay (G6, `core/gaps.ts`), as the banner, the question and the trip's
 * screen say it: from the last position before it to the first after it, `10:15–17:00`, with the
 * day of its end when it ended on another day (`22:10–Nov 19 07:05`).
 */
export function gapTimes(
  gap: { before: { t: number }; after: { t: number } },
  locale: string,
  timeZone: string,
): string {
  const from = formatClock(gap.before.t, locale, timeZone);
  const to = formatClock(gap.after.t, locale, timeZone);
  const sameDay = dayKey(gap.before.t, timeZone) === dayKey(gap.after.t, timeZone);
  return sameDay
    ? `${from}–${to}`
    : `${from}–${formatShortDate(gap.after.t, locale, timeZone)} ${to}`;
}

/**
 * The route of a recorded trip with the gaps in its recording (G6, G6b): its lines cut at each gap,
 * a thin dashed line across a gap that has no way marked, as across a pause, and the way marked
 * across a gap as a line of the route, red as the rest, since its km count in the trip.
 */
export function gapRoute(
  points: readonly RoutePoint[],
  gaps: readonly (Pick<Gap, "way" | "answer"> & { before: RoutePoint; after: RoutePoint })[],
): { route: RouteLines; pauses: RouteLines } {
  const marked = gaps.filter((gap) => gap.answer === "marked");
  const lines = routeLines(points, gapCuts(gaps));
  const ways = marked.map((gap) => ({
    type: "Feature" as const,
    properties: { segment: gap.after.segment },
    geometry: {
      type: "LineString" as const,
      coordinates: wayLine(gap).map(({ lat, lon }): [number, number] => [lon, lat]),
    },
  }));
  return {
    route:
      ways.length === 0
        ? lines
        : { type: "FeatureCollection", features: [...lines.features, ...ways] },
    // A gap with its way marked has its own line, and no dashed one under it.
    pauses: pauseLinks(points, gapCuts(gaps.filter((gap) => gap.answer !== "marked"))),
  };
}

/** The way across a gap as a route on the map (G6b): From and To at its two positions. */
export function gapPlan(gap: GapWay): Plan {
  const at = ({ lat, lon }: { lat: number; lon: number }): LngLat => [lon, lat];
  return { from: at(gap.before), via: gap.way.map(at), to: at(gap.after) };
}

/** The points marked on the way of a gap, as the store keeps them. */
export function wayOf(plan: Plan): { lat: number; lon: number }[] {
  return plan.via.map(([lon, lat]) => ({ lat, lon }));
}
