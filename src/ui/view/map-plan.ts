import { NEAR_M, nearestPlace, type Place } from "../../core/places.ts";
import { lineMeters } from "../../core/route-line.ts";
import type { PlaceFeatures } from "./map-places.ts";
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
  /**
   * The names points were picked with (G5): a search result's name, or the street and number of a
   * pin's address, by the point (`keyOf`). A saved place at a point names it before these.
   */
  names?: Readonly<Record<string, string>>;
}

/** The key of a point among the names of a route: its place to about 10 cm. */
export function keyOf(at: LngLat): string {
  return `${at[0].toFixed(6)},${at[1].toFixed(6)}`;
}

/** Nothing picked: no line and no bar over the map. */
export const NO_PLAN: Plan = { from: null, via: [], to: null };

/** Which end a point is picked for. */
export type PlanEnd = "from" | "to";

/** One point of the route: an end, or the `index`-th point on the way. */
export type StopRef = { kind: "from" } | { kind: "to" } | { kind: "via"; index: number };

/**
 * The route after picking `at` for `end`, by `name` when it has one (G5). A second From replaces
 * the first; a new To keeps the old one as the last point on the way.
 */
export function pick(plan: Plan, end: PlanEnd, at: LngLat, name?: string): Plan {
  const named =
    name === undefined ? plan : { ...plan, names: { ...plan.names, [keyOf(at)]: name } };
  if (end === "from") return { ...named, from: at };
  return { ...named, via: plan.to === null ? plan.via : [...plan.via, plan.to], to: at };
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

/**
 * What a point of the route is called: the saved place at it, else the name it was picked with
 * (G5: a search result, a pin's address), else `null` ("Point on map").
 */
export function nameOf(plan: Plan, at: LngLat, places: readonly Place[]): string | null {
  return stopName(at, places) ?? plan.names?.[keyOf(at)] ?? null;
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
    at === null ? words.missing : (nameOf(plan, at, places) ?? words.point);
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
  const name = at === null ? words.missing : (nameOf(plan, at, places) ?? words.point);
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

/**
 * The saved place a point of the route was set at, by its id: a tap on a place, a place found by
 * the search and From here on a place give the point the place's own position. `null` when the
 * point is elsewhere, or no place is drawn. MapLibre on Android gives a tap to the topmost source
 * it hits only, and the points lie over the places, so a tap on such a point is turned into a tap
 * on its place (issue #8: a round trip is ended by a tap on its start).
 */
export function placeUnder(
  plan: PlanFeatures,
  places: PlaceFeatures | undefined,
  stop: StopRef,
): string | null {
  if (places === undefined) return null;
  const index = stop.kind === "via" ? stop.index : 0;
  for (const feature of plan.features) {
    if (feature.geometry.type !== "Point" || !("index" in feature.properties)) continue;
    if (feature.properties.kind !== stop.kind || feature.properties.index !== index) continue;
    const key = keyOf(feature.geometry.coordinates);
    return places.features.find((place) => keyOf(place.geometry.coordinates) === key)?.id ?? null;
  }
  return null;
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

/**
 * The next point of a route marked with taps (G4c, Manual add): the first is From, each after it
 * the new To, and the To before it a point on the way.
 */
export function markNext(plan: Plan, at: LngLat, name?: string): Plan {
  return pick(plan, plan.from === null ? "from" : "to", at, name);
}

/** Undo: the route without its last point (To, then the points on the way, then From). */
export function undoMark(plan: Plan): Plan {
  if (plan.to !== null) return removeStop(plan, { kind: "to" });
  if (plan.via.length > 0) return { ...plan, via: plan.via.slice(0, -1) };
  return NO_PLAN;
}

/** Every point of the route in order, ends or not: what Manual add checks and keeps. */
export function planPoints(plan: Plan): { lat: number; lon: number }[] {
  const points = [
    ...(plan.from === null ? [] : [plan.from]),
    ...plan.via,
    ...(plan.to === null ? [] : [plan.to]),
  ];
  return points.map(latLon);
}

/** A stored route (From first, To last) as a route on the map; one point is a From alone. */
export function planOf(points: readonly { lat: number; lon: number }[]): Plan {
  const at = points.map(({ lat, lon }): LngLat => [lon, lat]);
  if (at.length === 0) return NO_PLAN;
  if (at.length === 1) return { from: at[0]!, via: [], to: null };
  return { from: at[0]!, via: at.slice(1, -1), to: at[at.length - 1]! };
}

/** The space round a route fitted into a map, in dp: its ends stay clear of the edges. */
export const PLAN_PADDING = 36;

/** The camera's view of a whole route, `null` until both ends are picked. */
export function planView(plan: Plan): { bounds: Bounds; padding: number } | null {
  const bounds = planBounds(plan);
  return bounds === null ? null : { bounds, padding: PLAN_PADDING };
}

/** From and To as the saved places at the ends name them, `null` for an end at none (or none). */
export function endNames(
  plan: Plan,
  places: readonly Place[],
): { from: string | null; to: string | null } {
  return {
    from: plan.from === null ? null : nameOf(plan, plan.from, places),
    to: plan.to === null ? null : nameOf(plan, plan.to, places),
  };
}

/**
 * From and To of Manual add after the route changed (G4c): an end that is empty, or still holds
 * the name the route gave it before, takes the name it gives now (empty at no place); what the
 * driver typed is never replaced.
 */
export function refillEnds(
  typed: { from: string; to: string },
  before: { from: string | null; to: string | null },
  now: { from: string | null; to: string | null },
): { from: string; to: string } {
  const one = (field: "from" | "to") =>
    typed[field] === "" || typed[field] === before[field] ? (now[field] ?? "") : typed[field];
  return { from: one("from"), to: one("to") };
}
