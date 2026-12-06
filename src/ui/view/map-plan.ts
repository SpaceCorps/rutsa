import { NEAR_M, nearestPlace, type Place } from "../../core/places.ts";
import { lineMeters } from "../../core/route-line.ts";
import { routeBounds, type Bounds, type LngLat } from "./map-route.ts";

/**
 * From here and To here on the map (G4b, docs/spec.md 15.4): a route marked by hand for the next
 * trip, a guide to where to drive. Any point of the map will do, named or not. The first is From;
 * To here puts a new To, and the To before it becomes a point on the way, so the line goes through
 * it. Only From and To would be a trip's (a planned trip comes later); the points on the way only
 * shape the line. The route is not stored. Pure, so the order of the picks is tested.
 */
export interface Plan {
  from: LngLat | null;
  /** The points on the way, in the order the line goes through them. */
  via: readonly LngLat[];
  to: LngLat | null;
}

/** Nothing picked: no line and no bar over the map. */
export const NO_PLAN: Plan = { from: null, via: [], to: null };

/** Which end a point is picked for. */
export type PlanEnd = "from" | "to";

/** One point of the route: an end, or the `index`-th point on the way. */
export type StopRef = { kind: "from" } | { kind: "to" } | { kind: "via"; index: number };

/**
 * The route after picking `at` for `end`. A second From replaces the first; a new To keeps the
 * old one as the last point on the way.
 */
export function pick(plan: Plan, end: PlanEnd, at: LngLat): Plan {
  if (end === "from") return { ...plan, from: at };
  return { ...plan, via: plan.to === null ? plan.via : [...plan.via, plan.to], to: at };
}

/**
 * The route without one of its points. An end that goes is taken by the point on the way next to
 * it, so the line keeps its ends while it has points on the way.
 */
export function removeStop(plan: Plan, stop: StopRef): Plan {
  switch (stop.kind) {
    case "from":
      return { ...plan, from: plan.via[0] ?? null, via: plan.via.slice(1) };
    case "to":
      return { ...plan, to: plan.via[plan.via.length - 1] ?? null, via: plan.via.slice(0, -1) };
    case "via":
      return { ...plan, via: plan.via.filter((_, i) => i !== stop.index) };
  }
}

/** Something is picked: the bar over the map shows it. */
export function planShown(plan: Plan): boolean {
  return plan.from !== null || plan.to !== null || plan.via.length > 0;
}

/** The points the line goes through, From first and To last; empty until both ends are picked. */
export function planLine(plan: Plan): LngLat[] {
  return plan.from === null || plan.to === null ? [] : [plan.from, ...plan.via, plan.to];
}

const latLon = (at: LngLat) => ({ lat: at[1], lon: at[0] });

/** The length of the line in metres, `null` until both ends are picked. */
export function planMeters(plan: Plan): number | null {
  const line = planLine(plan);
  return line.length === 0 ? null : lineMeters(line.map(latLon));
}

/** The name of the saved place at a point (within `NEAR_M`), `null` for a point of the map. */
export function stopName(at: LngLat, places: readonly Place[]): string | null {
  return nearestPlace(places, latLon(at))?.name ?? null;
}

/** The words of the bar and of a point's card. */
export interface PlanWords {
  from: string;
  to: string;
  via: string;
  /** An end not picked yet. */
  missing: string;
  /** A point that is not at a saved place. */
  point: string;
  km: (metres: number) => string;
}

/** The words of the bar: "From: Office → To: Point on map · 2.1 km". */
export function planText(plan: Plan, places: readonly Place[], words: PlanWords): string {
  const name = (at: LngLat | null) =>
    at === null ? words.missing : (stopName(at, places) ?? words.point);
  const ends = `${words.from}: ${name(plan.from)} → ${words.to}: ${name(plan.to)}`;
  const metres = planMeters(plan);
  return metres === null ? ends : `${ends} · ${words.km(metres)}`;
}

/** Where a point of the route is, `null` when it is not there (any more). */
export function stopAt(plan: Plan, stop: StopRef): LngLat | null {
  return stop.kind === "via" ? (plan.via[stop.index] ?? null) : plan[stop.kind];
}

/** The title of a point's card: "From: Office", "Via: Point on map". */
export function stopTitle(
  plan: Plan,
  stop: StopRef,
  places: readonly Place[],
  words: PlanWords,
): string {
  const at = stopAt(plan, stop);
  const name = at === null ? words.missing : (stopName(at, places) ?? words.point);
  return `${words[stop.kind]}: ${name}`;
}

/** The route as the map draws it, as GeoJSON: its line, and a point for each of its points. */
export interface PlanFeatures {
  type: "FeatureCollection";
  features: (
    | {
        type: "Feature";
        properties: { kind: "line" };
        geometry: { type: "LineString"; coordinates: [number, number][] };
      }
    | {
        type: "Feature";
        properties: { kind: StopRef["kind"]; index: number };
        geometry: { type: "Point"; coordinates: [number, number] };
      }
  )[];
}

/** The line once both ends are picked, under the points: From, those on the way, To. */
export function planFeatures(plan: Plan): PlanFeatures {
  const features: PlanFeatures["features"] = [];
  const line = planLine(plan);
  if (line.length > 0) {
    features.push({
      type: "Feature",
      properties: { kind: "line" },
      geometry: { type: "LineString", coordinates: line.map(([lon, lat]) => [lon, lat]) },
    });
  }
  const stop = (kind: StopRef["kind"], index: number, at: LngLat) =>
    features.push({
      type: "Feature",
      properties: { kind, index },
      geometry: { type: "Point", coordinates: [at[0], at[1]] },
    });
  if (plan.from !== null) stop("from", 0, plan.from);
  plan.via.forEach((at, i) => stop("via", i, at));
  if (plan.to !== null) stop("to", 0, plan.to);
  return { type: "FeatureCollection", features };
}

/** The point a tap on the route's layer hit, from its feature's properties; `null` for the line. */
export function stopOf(properties: Record<string, unknown> | undefined): StopRef | null {
  const kind = properties?.kind;
  const index = properties?.index;
  if (kind === "from" || kind === "to") return { kind };
  if (kind === "via" && typeof index === "number") return { kind, index };
  return null;
}

/** The box round the whole route, for the camera to fit; `null` until both ends are picked. */
export function planBounds(plan: Plan): Bounds | null {
  const line = planLine(plan);
  if (line.length === 0) return null;
  return routeBounds(line.map(([lon, lat], seq) => ({ lat, lon, seq, segment: 1 })));
}

/**
 * How far from From the open trip began, in metres, when it began farther than `NEAR_M` from it:
 * the bar says so (G4b). Recording never waits for From; a planned trip that waits comes later.
 */
export function startAway(plan: Plan, tripStart: LngLat | null): number | null {
  if (plan.from === null || tripStart === null) return null;
  const metres = lineMeters([latLon(plan.from), latLon(tripStart)]);
  return metres > NEAR_M ? metres : null;
}
