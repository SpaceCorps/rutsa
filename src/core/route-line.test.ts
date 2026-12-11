import { distanceMeters } from "@obop/trip-core";
import { describe, expect, test } from "vite-plus/test";
import { lineMeters } from "./route-line.ts";

const office = { lat: 59.3326, lon: 18.0649 };
const park = { lat: 59.3345, lon: 18.0712 };
const client = { lat: 59.3312, lon: 18.0758 };

describe("the length of a route marked by hand (G4b)", () => {
  test("no line without two points", () => {
    expect(lineMeters([])).toBe(0);
    expect(lineMeters([office])).toBe(0);
  });

  test("two points: the straight line between them", () => {
    expect(lineMeters([office, client])).toBe(distanceMeters(office, client));
  });

  test("a point on the way makes it longer: the line goes through it", () => {
    const through = lineMeters([office, park, client]);
    expect(through).toBe(distanceMeters(office, park) + distanceMeters(park, client));
    expect(through).toBeGreaterThan(lineMeters([office, client]));
  });
});
