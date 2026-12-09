import { describe, expect, test } from "vite-plus/test";
import { gapPlan, gapRoute, gapTimes, wayOf } from "./gap-view.ts";

const at = (iso: string) => ({ t: Date.parse(iso) });
const ZONE = "Europe/Stockholm";

describe("when a gap lay (G6)", () => {
  test("from the last position before it to the first after it", () => {
    expect(
      gapTimes(
        { before: at("2026-11-18T09:15:00Z"), after: at("2026-11-18T16:00:00Z") },
        "en-GB",
        ZONE,
      ),
    ).toBe("10:15–17:00");
  });

  test("with the day of its end when it ended on another day", () => {
    expect(
      gapTimes(
        { before: at("2026-11-18T21:10:00Z"), after: at("2026-11-19T06:05:00Z") },
        "en-GB",
        ZONE,
      ),
    ).toBe("22:10–19 Nov 07:05");
  });
});

describe("the way across a gap on the map (G6b)", () => {
  const p = (seq: number, lat: number) => ({ seq, segment: 1, lat, lon: 18 });
  const points = [p(1, 59.1), p(2, 59.2), p(3, 59.5), p(4, 59.6)];
  const gap = (answer: "skip" | "marked" | null, way: { lat: number; lon: number }[] = []) => ({
    before: p(2, 59.2),
    after: p(3, 59.5),
    way,
    answer,
  });

  test("a gap without a way is a dashed line, as a pause", () => {
    const { route, pauses } = gapRoute(points, [gap("skip")]);
    expect(route.features).toHaveLength(2);
    expect(pauses.features.map((f) => f.geometry.coordinates)).toEqual([
      [
        [18, 59.2],
        [18, 59.5],
      ],
    ]);
  });

  test("a marked way is a line of the route through its points, and has no dashed line", () => {
    const { route, pauses } = gapRoute(points, [gap("marked", [{ lat: 59.35, lon: 18.1 }])]);
    expect(route.features.map((f) => f.geometry.coordinates)).toEqual([
      [
        [18, 59.1],
        [18, 59.2],
      ],
      [
        [18, 59.5],
        [18, 59.6],
      ],
      [
        [18, 59.2],
        [18.1, 59.35],
        [18, 59.5],
      ],
    ]);
    expect(pauses.features).toEqual([]);
  });

  test("the way as a route on the map: From and To at the gap's positions, and back", () => {
    const plan = gapPlan(gap("marked", [{ lat: 59.35, lon: 18.1 }]));
    expect(plan).toEqual({ from: [18, 59.2], via: [[18.1, 59.35]], to: [18, 59.5] });
    expect(wayOf(plan)).toEqual([{ lat: 59.35, lon: 18.1 }]);
  });
});
