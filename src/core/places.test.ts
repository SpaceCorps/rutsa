import { beforeEach, describe, expect, test } from "vite-plus/test";
import { memoryDb } from "../test-support/memory-db.ts";
import { createPlaceStore, type PlaceRepository } from "./place-store.ts";
import {
  fillFromPlaces,
  foldName,
  nearestPlace,
  NEAR_M,
  PLACE_NAME_MAX,
  placeFill,
  placeName,
  PlaceNameInvalid,
  PlaceNameTaken,
  type Place,
} from "./places.ts";
import type { TripRepository } from "./repository.ts";
import { migrate } from "./schema.ts";
import { createSqlStore } from "./sql-store.ts";
import type { NewFix } from "./types.ts";

const T0 = Date.parse("2026-12-06T09:00:00Z");

/** About 0.00001 degrees of latitude are 1.11 m. */
const north = (metres: number) => 59 + metres / 111_195;

const place = (name: string, metres: number, id = name): Place => ({
  id,
  name,
  lat: north(metres),
  lon: 18,
  createdAt: T0,
});

/** `n` fixes 5 s apart, moving north 10 m each, from `startM` metres. */
function drive(n: number, startM: number, fromMs = 0): NewFix[] {
  return Array.from({ length: n }, (_, i) => ({
    t: T0 + fromMs + i * 5000,
    lat: north(startM + i * 10),
    lon: 18,
    accuracyM: 5,
    speedMps: 2,
  }));
}

describe("the name of a place", () => {
  test("is kept trimmed", () => {
    expect(placeName("  Office  ")).toBe("Office");
  });

  test("an empty one is refused", () => {
    expect(() => placeName("   ")).toThrow(PlaceNameInvalid);
    try {
      placeName("");
    } catch (e) {
      expect((e as PlaceNameInvalid).problem).toBe("empty");
    }
  });

  test("one longer than the limit is refused, counted in characters", () => {
    expect(placeName("é".repeat(PLACE_NAME_MAX))).toHaveLength(PLACE_NAME_MAX);
    try {
      placeName("x".repeat(PLACE_NAME_MAX + 1));
      expect.unreachable();
    } catch (e) {
      expect((e as PlaceNameInvalid).problem).toBe("long");
    }
  });
});

describe("the place near a position", () => {
  const places = [place("Office", 0), place("Client", 1000)];

  test("is the nearest within the limit", () => {
    expect(nearestPlace(places, { lat: north(40), lon: 18 })?.name).toBe("Office");
    expect(nearestPlace(places, { lat: north(980), lon: 18 })?.name).toBe("Client");
  });

  test("is none when every place is farther than the limit", () => {
    expect(nearestPlace(places, { lat: north(NEAR_M + 20), lon: 18 })).toBeNull();
    expect(nearestPlace([], { lat: north(0), lon: 18 })).toBeNull();
  });

  test("the nearest of two within the limit wins", () => {
    const two = [place("Far", 120), place("Near", 30)];
    expect(nearestPlace(two, { lat: north(0), lon: 18 })?.name).toBe("Near");
  });
});

describe("From and To from the places at a trip's ends", () => {
  const places = [place("Home", 0), place("Office", 2000)];
  const points = (fromM: number, toM: number) => [
    { lat: north(fromM), lon: 18, seq: 1 },
    { lat: north((fromM + toM) / 2), lon: 18, seq: 2 },
    { lat: north(toM), lon: 18, seq: 3 },
  ];

  test("both empty: both filled from the places near the start and the end", () => {
    expect(placeFill({ from: null, to: null }, points(20, 1990), places)).toEqual({
      from: "Home",
      to: "Office",
    });
  });

  test("what the driver typed is never replaced", () => {
    expect(placeFill({ from: "Gym", to: null }, points(20, 1990), places)).toEqual({
      from: "Gym",
      to: "Office",
    });
    expect(placeFill({ from: "Gym", to: "Pool" }, points(20, 1990), places)).toBeNull();
  });

  test("an end near no place stays empty; nothing near at all fills nothing", () => {
    expect(placeFill({ from: null, to: null }, points(20, 900), places)).toEqual({
      from: "Home",
      to: null,
    });
    expect(placeFill({ from: null, to: null }, points(500, 900), places)).toBeNull();
  });

  test("the start and the end are the first and the last stored position", () => {
    const shuffled = [...points(20, 1990)].reverse();
    expect(placeFill({ from: null, to: null }, shuffled, places)).toEqual({
      from: "Home",
      to: "Office",
    });
  });

  test("no positions or no places: nothing", () => {
    expect(placeFill({ from: null, to: null }, [], places)).toBeNull();
    expect(placeFill({ from: null, to: null }, points(20, 1990), [])).toBeNull();
  });
});

describe("the saved places in the database", () => {
  let places: PlaceRepository;
  let trips: TripRepository;

  beforeEach(async () => {
    const db = memoryDb();
    await migrate(db);
    let next = 0;
    places = createPlaceStore(db, { newId: () => `p${(next += 1)}`, now: () => T0 });
    let tripId = 0;
    trips = createSqlStore(db, { newId: () => `t${(tripId += 1)}` });
  });

  test("a place is saved trimmed and listed by name", async () => {
    await places.addPlace("  Office ", north(0), 18);
    await places.addPlace("client a", north(10), 18.1);
    expect(await places.listPlaces()).toEqual([
      { id: "p2", name: "client a", lat: north(10), lon: 18.1, createdAt: T0 },
      { id: "p1", name: "Office", lat: north(0), lon: 18, createdAt: T0 },
    ]);
  });

  test("a name held already, whatever its capitals, is refused", async () => {
    await places.addPlace("Office", north(0), 18);
    await expect(places.addPlace("office", north(5), 18)).rejects.toThrow(PlaceNameTaken);
    await expect(places.addPlace("OFFICE ", north(5), 18)).rejects.toMatchObject({
      taken: "Office",
    });
    expect(await places.listPlaces()).toHaveLength(1);
  });

  test("capitals beyond A to Z are folded too: Örebro is örebro (issue #13)", async () => {
    await places.addPlace("Örebro", north(0), 15.2);
    await expect(places.addPlace("örebro", north(5), 15.2)).rejects.toMatchObject({
      taken: "Örebro",
    });
    await places.addPlace("Ängen", north(10), 15.2);
    await expect(places.addPlace("ÄNGEN", north(15), 15.2)).rejects.toThrow(PlaceNameTaken);
    await places.addPlace("Дача", north(20), 15.2);
    await expect(places.addPlace("дача", north(25), 15.2)).rejects.toThrow(PlaceNameTaken);
    // "Ö" written as O and a combining diaeresis is the same letter.
    await expect(places.addPlace("Örebro", north(30), 15.2)).rejects.toThrow(PlaceNameTaken);
    expect((await places.listPlaces()).map((p) => p.name)).toEqual(["Ängen", "Örebro", "Дача"]);
  });

  test("the table itself holds a folded name once", async () => {
    const db = memoryDb();
    await migrate(db);
    const insert = (id: string, name: string) =>
      db.run(
        "INSERT INTO place (id, name, folded, lat, lon, created_at) VALUES (?, ?, ?, 0, 0, 0)",
        [id, name, foldName(name)],
      );
    await insert("a", "Örebro");
    await expect(insert("b", "örebro")).rejects.toThrow();
  });

  test("an empty or too long name is refused before anything is written", async () => {
    await expect(places.addPlace("  ", 0, 0)).rejects.toThrow(PlaceNameInvalid);
    await expect(places.addPlace("x".repeat(PLACE_NAME_MAX + 1), 0, 0)).rejects.toThrow(
      PlaceNameInvalid,
    );
    expect(await places.listPlaces()).toEqual([]);
  });

  test("a place is deleted, and deleting one that is gone is no error", async () => {
    const office = await places.addPlace("Office", north(0), 18);
    await places.deletePlace(office.id);
    await places.deletePlace(office.id);
    expect(await places.listPlaces()).toEqual([]);
  });

  test("a place out of the world is refused by the table", async () => {
    await expect(places.addPlace("North of north", 91, 0)).rejects.toThrow();
    await expect(places.addPlace("East of east", 0, 181)).rejects.toThrow();
  });

  test("a recorded trip that ends gets From and To from the places at its ends, its name and note kept", async () => {
    await places.addPlace("Home", north(0), 18);
    await places.addPlace("Office", north(500), 18);
    const open = await trips.startTrip(T0);
    await trips.appendFixes(open.id, drive(51, 10));
    await trips.updateDetails(open.id, { note: "Morning" });
    const ended = await trips.stopTrip(open.id, T0 + 300_000);
    const filled = await fillFromPlaces(trips, await places.listPlaces(), ended);
    expect(filled).toMatchObject({ from: "Home", to: "Office", note: "Morning", name: null });
    expect(await trips.getTrip(open.id)).toMatchObject({ from: "Home", to: "Office" });
  });

  test("an open trip or one added by hand is left as it is", async () => {
    await places.addPlace("Home", north(0), 18);
    const open = await trips.startTrip(T0);
    await trips.appendFixes(open.id, drive(3, 0));
    const recording = (await trips.activeTrip())!;
    expect(await fillFromPlaces(trips, await places.listPlaces(), recording)).toBe(recording);
    expect((await trips.getTrip(open.id))?.from).toBeNull();
  });
});
