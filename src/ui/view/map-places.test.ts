import { describe, expect, test } from "vite-plus/test";
import type { Place } from "../../core/places.ts";
import { endLabel, placeFeatures } from "./map-places.ts";

const north = (metres: number) => 59.3 + metres / 111_195;
const office: Place = { id: "p1", name: "Office", lat: north(0), lon: 18, createdAt: 0 };
const WORDS = { start: "Start", end: "End" };
const ZONE = "Europe/Stockholm";
const AT_0914 = Date.parse("2026-12-06T08:14:00Z");
const AT_0950 = Date.parse("2026-12-06T08:50:00Z");

describe("the saved places on the map", () => {
  test("are points with their id and name, longitude first", () => {
    expect(placeFeatures([office])).toEqual({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          id: "p1",
          properties: { id: "p1", name: "Office" },
          geometry: { type: "Point", coordinates: [18, north(0)] },
        },
      ],
    });
    expect(placeFeatures([]).features).toEqual([]);
  });
});

describe("the words over a route's end (G4)", () => {
  const ends = { start: [18, north(30)] as const, end: [18, north(5000)] as const };
  const times = { start: AT_0914, end: AT_0950 };

  test("which end, the place it is at, and when", () => {
    expect(endLabel("start", ends, times, [office], WORDS, "en", ZONE)).toBe(
      "Start · Office · 09:14",
    );
  });

  test("an end near no saved place: which end and when", () => {
    expect(endLabel("end", ends, times, [office], WORDS, "en", ZONE)).toBe("End · 09:50");
  });

  test("without a time: which end and the place", () => {
    expect(endLabel("start", ends, { start: null, end: null }, [office], WORDS, "en", ZONE)).toBe(
      "Start · Office",
    );
  });
});
