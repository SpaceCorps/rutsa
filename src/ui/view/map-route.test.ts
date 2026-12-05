import { describe, expect, test } from "vite-plus/test";
import { lastPosition, NO_ROUTE, routeLines, type RoutePoint } from "./map-route.ts";

const at = (seq: number, segment: number, lat = 59.3 + seq * 0.001): RoutePoint => ({
  lat,
  lon: 18,
  seq,
  segment,
});

describe("the route of a trip on the map", () => {
  test("no positions: no line and no position", () => {
    expect(routeLines([])).toBe(NO_ROUTE);
    expect(lastPosition([])).toBeNull();
  });

  test("one position: no line yet, but it is the position", () => {
    expect(routeLines([at(1, 1)])).toBe(NO_ROUTE);
    expect(lastPosition([at(1, 1, 59.5)])).toEqual([18, 59.5]);
  });

  test("the positions of a segment make one line, longitude first", () => {
    const lines = routeLines([at(1, 1, 59.1), at(2, 1, 59.2), at(3, 1, 59.3)]);
    expect(lines.features).toHaveLength(1);
    expect(lines.features[0]!.geometry.coordinates).toEqual([
      [18, 59.1],
      [18, 59.2],
      [18, 59.3],
    ]);
    expect(lines.features[0]!.properties.segment).toBe(1);
  });

  test("a pause starts a new line: no straight line across the place the car was moved", () => {
    const lines = routeLines([at(1, 1), at(2, 1), at(3, 2), at(4, 2), at(5, 2)]);
    expect(lines.features.map((f) => f.properties.segment)).toEqual([1, 2]);
    expect(lines.features.map((f) => f.geometry.coordinates.length)).toEqual([2, 3]);
  });

  test("a segment of one position, as after a Resume, has no line until the next", () => {
    const lines = routeLines([at(1, 1), at(2, 1), at(3, 2)]);
    expect(lines.features.map((f) => f.properties.segment)).toEqual([1]);
    expect(lastPosition([at(1, 1), at(2, 1), at(3, 2, 59.9)])).toEqual([18, 59.9]);
  });

  test("positions read in another order are joined in the order they were stored", () => {
    const lines = routeLines([at(3, 1, 59.3), at(1, 1, 59.1), at(2, 1, 59.2)]);
    expect(lines.features[0]!.geometry.coordinates.map(([, lat]) => lat)).toEqual([
      59.1, 59.2, 59.3,
    ]);
    expect(lastPosition([at(3, 1, 59.3), at(1, 1, 59.1), at(2, 1, 59.2)])).toEqual([18, 59.3]);
  });

  test("segments come out in their order, whatever order their positions came in", () => {
    const lines = routeLines([at(3, 2), at(4, 2), at(1, 1), at(2, 1)]);
    expect(lines.features.map((f) => f.properties.segment)).toEqual([1, 2]);
  });
});
