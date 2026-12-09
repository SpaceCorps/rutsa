import { describe, expect, test } from "vite-plus/test";
import {
  LEAST_SPAN,
  lastPosition,
  NO_ROUTE,
  pauseLinks,
  routeBounds,
  routeEnds,
  routeLines,
  routeTimes,
  type RoutePoint,
} from "./map-route.ts";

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

describe("the start and the end of a route (G3)", () => {
  test("none without positions", () => {
    expect(routeEnds([])).toBeNull();
  });

  test("one position is both", () => {
    expect(routeEnds([at(1, 1, 59.5)])).toEqual({ start: [18, 59.5], end: [18, 59.5] });
  });

  test("the first stored position of the first segment, the last of the last", () => {
    const points = [at(3, 2, 59.3), at(1, 1, 59.1), at(4, 2, 59.4), at(2, 1, 59.2)];
    expect(routeEnds(points)).toEqual({ start: [18, 59.1], end: [18, 59.4] });
  });
});

describe("the pauses of a route (G3)", () => {
  test("one segment has none", () => {
    expect(pauseLinks([at(1, 1), at(2, 1)])).toBe(NO_ROUTE);
    expect(pauseLinks([])).toBe(NO_ROUTE);
  });

  test("each pause joins the last position of a segment to the first of the next", () => {
    const points = [at(1, 1, 59.1), at(2, 1, 59.2), at(3, 2, 59.5), at(4, 2, 59.6), at(5, 3, 59.9)];
    const links = pauseLinks(points);
    expect(links.features.map((f) => f.geometry.coordinates)).toEqual([
      [
        [18, 59.2],
        [18, 59.5],
      ],
      [
        [18, 59.6],
        [18, 59.9],
      ],
    ]);
    expect(links.features.map((f) => f.properties.segment)).toEqual([2, 3]);
  });

  test("positions read in another order give the same pauses", () => {
    const ordered = [at(1, 1, 59.1), at(2, 1, 59.2), at(3, 2, 59.5)];
    expect(pauseLinks([...ordered].reverse())).toEqual(pauseLinks(ordered));
  });
});

describe("a gap in the recording on the map (G6)", () => {
  const points = [at(1, 1, 59.1), at(2, 1, 59.2), at(3, 1, 59.5), at(4, 1, 59.6)];

  test("cuts the line where the recording went on, as a pause does", () => {
    const lines = routeLines(points, new Set([3]));
    expect(lines.features.map((f) => f.geometry.coordinates)).toEqual([
      [
        [18, 59.1],
        [18, 59.2],
      ],
      [
        [18, 59.5],
        [18, 59.6],
      ],
    ]);
    expect(lines.features.map((f) => f.properties.segment)).toEqual([1, 1]);
  });

  test("and is drawn across thin and dashed, as a pause", () => {
    expect(pauseLinks(points, new Set([3])).features.map((f) => f.geometry.coordinates)).toEqual([
      [
        [18, 59.2],
        [18, 59.5],
      ],
    ]);
    expect(pauseLinks(points)).toBe(NO_ROUTE);
  });
});

describe("the box round a route (G3)", () => {
  test("none without positions", () => {
    expect(routeBounds([])).toBeNull();
  });

  test("a route wider than the least span is boxed as it is", () => {
    const points = [
      { lat: 59.3, lon: 18.0, seq: 1, segment: 1 },
      { lat: 59.4, lon: 18.2, seq: 2, segment: 1 },
    ];
    expect(routeBounds(points)).toEqual([18.0, 59.3, 18.2, 59.4]);
  });

  test("one position gets a box of the least span round it", () => {
    const box = routeBounds([{ lat: 59.3, lon: 18.0, seq: 1, segment: 1 }])!;
    expect(box[2] - box[0]).toBeCloseTo(LEAST_SPAN, 9);
    expect(box[3] - box[1]).toBeCloseTo(LEAST_SPAN, 9);
    expect((box[0] + box[2]) / 2).toBeCloseTo(18.0, 9);
    expect((box[1] + box[3]) / 2).toBeCloseTo(59.3, 9);
  });
});

describe("when a route began and ended (G4)", () => {
  test("the times of its first and its last stored position", () => {
    const points = [
      { ...at(2, 1), t: 2000 },
      { ...at(1, 1), t: 1000 },
      { ...at(3, 2), t: 3000 },
    ];
    expect(routeTimes(points)).toEqual({ start: 1000, end: 3000 });
  });

  test("none without positions or without times", () => {
    expect(routeTimes([])).toEqual({ start: null, end: null });
    expect(routeTimes([at(1, 1)])).toEqual({ start: null, end: null });
  });
});
