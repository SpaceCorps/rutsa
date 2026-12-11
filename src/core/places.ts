import { distanceMeters, type LatLon } from "@obop/trip-core";
import { codePoints } from "./details.ts";
import type { TripRepository } from "./repository.ts";
import type { StoredPoint, Trip } from "./types.ts";

/**
 * The places the driver saves on the map (G4, docs/spec.md 15.4): Office, Home, a client. They live
 * in the encrypted file with the trips (`schema.ts`, migration 8) and go nowhere. A recorded trip
 * that starts or ends near one gets its name as From or To at Stop, where those were left empty
 * (`fillFromPlaces`); a planned trip and the classification build on them later.
 */
export interface Place {
  id: string;
  name: string;
  lat: number;
  lon: number;
  createdAt: number;
}

/** The longest name of a place, in characters. */
export const PLACE_NAME_MAX = 80;

/**
 * How near a trip's start or end must be to a place to be at it, in metres: a phone's position is
 * off by tens of metres between houses, and a car is parked down the street more often than at the
 * door.
 */
export const NEAR_M = 150;

/** A name that cannot be a place's: empty, or longer than `PLACE_NAME_MAX`. */
export class PlaceNameInvalid extends Error {
  constructor(readonly problem: "empty" | "long") {
    super(problem === "empty" ? "A place needs a name" : "The name of a place is too long");
    this.name = "PlaceNameInvalid";
  }
}

/** Another place has this name already, whatever its capitals. */
export class PlaceNameTaken extends Error {
  constructor(readonly taken: string) {
    super(`A place is called "${taken}" already`);
    this.name = "PlaceNameTaken";
  }
}

/** A typed name as it is kept: trimmed, and refused when empty or too long. */
export function placeName(typed: string): string {
  const name = typed.trim();
  if (name === "") throw new PlaceNameInvalid("empty");
  if (codePoints(name) > PLACE_NAME_MAX) throw new PlaceNameInvalid("long");
  return name;
}

/**
 * A name folded for comparing: one form of every letter (NFC) and no capitals, in every alphabet.
 * "Örebro" and "örebro" are one name, "Home" and "home" too. SQLite's `NOCASE` folds A to Z only,
 * so the table keeps this beside the name and holds it once (migration 8, issue #13).
 */
export function foldName(name: string): string {
  return name.normalize("NFC").toLowerCase();
}

/** The place nearest to `at` within `within` metres, or `null` when none is that near. */
export function nearestPlace(
  places: readonly Place[],
  at: LatLon,
  within: number = NEAR_M,
): Place | null {
  let best: Place | null = null;
  let bestM = within;
  for (const place of places) {
    const m = distanceMeters(at, place);
    if (m <= bestM) {
      best = place;
      bestM = m;
    }
  }
  return best;
}

/**
 * From and To for a trip that has just ended, taken from the places near its first and its last
 * position: only for a field that is still empty, so what the driver typed is never replaced.
 * `null` when nothing is filled.
 */
export function placeFill(
  trip: Pick<Trip, "from" | "to">,
  points: readonly Pick<StoredPoint, "lat" | "lon" | "seq">[],
  places: readonly Place[],
): { from: string | null; to: string | null } | null {
  if (points.length === 0 || places.length === 0) return null;
  const ordered = [...points].sort((a, b) => a.seq - b.seq);
  const first = ordered[0]!;
  const last = ordered[ordered.length - 1]!;
  const from = trip.from ?? nearestPlace(places, first)?.name ?? null;
  const to = trip.to ?? nearestPlace(places, last)?.name ?? null;
  if (from === trip.from && to === trip.to) return null;
  return { from, to };
}

/**
 * Fills From and To of a recorded trip that has just ended from the places near its start and end
 * (`placeFill`), keeping its name and note. Answers the trip as it is now.
 */
export async function fillFromPlaces(
  trips: TripRepository,
  places: readonly Place[],
  trip: Trip,
): Promise<Trip> {
  if (trip.source !== "recorded" || trip.state !== "ended") return trip;
  const fill = placeFill(trip, await trips.points(trip.id), places);
  if (fill === null) return trip;
  return trips.updateDetails(trip.id, {
    name: trip.name,
    from: fill.from,
    to: fill.to,
    note: trip.note,
  });
}
