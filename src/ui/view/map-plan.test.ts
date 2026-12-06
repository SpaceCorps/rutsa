import { describe, expect, test } from "vite-plus/test";
import { lineMeters } from "../../core/route-line.ts";
import {
  NO_PLAN,
  pick,
  planBounds,
  planFeatures,
  planLine,
  planMeters,
  planShown,
  planText,
  removeStop,
  startAway,
  stopOf,
  stopTitle,
  type Plan,
} from "./map-plan.ts";
import type { LngLat } from "./map-route.ts";

const A: LngLat = [18.06, 59.33];
const B: LngLat = [18.07, 59.334];
const C: LngLat = [18.08, 59.331];
const D: LngLat = [18.09, 59.335];

const office = { id: "p1", name: "Office", lat: A[1], lon: A[0], createdAt: 0 };

const WORDS = {
  from: "From",
  to: "To",
  via: "Via",
  missing: "?",
  point: "Point on map",
  km: (m: number) => `${(m / 1000).toFixed(1)} km`,
};

describe("picking the points of a route on the map (G4b)", () => {
  test("From, then To: the line from one to the other", () => {
    const plan = pick(pick(NO_PLAN, "from", A), "to", B);
    expect(plan).toEqual({ from: A, via: [], to: B });
    expect(planLine(plan)).toEqual([A, B]);
  });

  test("To first, then From: the same line", () => {
    expect(planLine(pick(pick(NO_PLAN, "to", B), "from", A))).toEqual([A, B]);
  });

  test("a new To keeps the old one as a point on the way", () => {
    const plan = pick(pick(pick(NO_PLAN, "from", A), "to", B), "to", C);
    expect(plan).toEqual({ from: A, via: [B], to: C });
    expect(planLine(plan)).toEqual([A, B, C]);
    expect(planLine(pick(plan, "to", D))).toEqual([A, B, C, D]);
  });

  test("a second From replaces the first", () => {
    expect(pick(pick(NO_PLAN, "from", A), "from", B)).toEqual({ from: B, via: [], to: null });
  });

  test("one end alone draws no line, but it is shown", () => {
    const plan = pick(NO_PLAN, "from", A);
    expect(planLine(plan)).toEqual([]);
    expect(planMeters(plan)).toBeNull();
    expect(planShown(plan)).toBe(true);
    expect(planShown(NO_PLAN)).toBe(false);
  });

  test("the length is the line's, through the points on the way", () => {
    const plan = pick(pick(pick(NO_PLAN, "from", A), "to", B), "to", C);
    const ll = (p: LngLat) => ({ lat: p[1], lon: p[0] });
    expect(planMeters(plan)).toBe(lineMeters([A, B, C].map(ll)));
  });
});

describe("taking a point away", () => {
  const plan: Plan = { from: A, via: [B, C], to: D };

  test("a point on the way goes, the ends stay", () => {
    expect(removeStop(plan, { kind: "via", index: 0 })).toEqual({ from: A, via: [C], to: D });
  });

  test("an end that goes is taken by the point on the way next to it", () => {
    expect(removeStop(plan, { kind: "from" })).toEqual({ from: B, via: [C], to: D });
    expect(removeStop(plan, { kind: "to" })).toEqual({ from: A, via: [B], to: C });
  });

  test("an end with nothing on the way leaves the other end alone", () => {
    expect(removeStop({ from: A, via: [], to: D }, { kind: "to" })).toEqual({
      from: A,
      via: [],
      to: null,
    });
    expect(planShown(removeStop({ from: A, via: [], to: null }, { kind: "from" }))).toBe(false);
  });
});

describe("the bar and a point's card", () => {
  test("say the saved place's name, else a point on the map, and the km with both ends", () => {
    expect(planText(pick(NO_PLAN, "from", A), [office], WORDS)).toBe("From: Office → To: ?");
    const plan = pick(pick(NO_PLAN, "from", A), "to", C);
    expect(planText(plan, [office], WORDS)).toBe(
      `From: Office → To: Point on map · ${WORDS.km(planMeters(plan)!)}`,
    );
  });

  test("a point's card says which point it is", () => {
    const plan: Plan = { from: A, via: [B], to: C };
    expect(stopTitle(plan, { kind: "from" }, [office], WORDS)).toBe("From: Office");
    expect(stopTitle(plan, { kind: "via", index: 0 }, [office], WORDS)).toBe("Via: Point on map");
    expect(stopTitle(plan, { kind: "to" }, [], WORDS)).toBe("To: Point on map");
  });
});

describe("the route on the map", () => {
  test("its line under its points, From first and To last", () => {
    const features = planFeatures({ from: A, via: [B], to: C }).features;
    expect(features.map((f) => f.properties)).toEqual([
      { kind: "line" },
      { kind: "from", index: 0 },
      { kind: "via", index: 0 },
      { kind: "to", index: 0 },
    ]);
    expect(features[0]!.geometry.coordinates).toEqual([A, B, C]);
    expect(planFeatures(pick(NO_PLAN, "to", C)).features.map((f) => f.properties.kind)).toEqual([
      "to",
    ]);
  });

  test("a tap says which point, and the line is none", () => {
    expect(stopOf({ kind: "from", index: 0 })).toEqual({ kind: "from" });
    expect(stopOf({ kind: "via", index: 2 })).toEqual({ kind: "via", index: 2 });
    expect(stopOf({ kind: "line" })).toBeNull();
    expect(stopOf(undefined)).toBeNull();
  });

  test("the camera fits the whole route once both ends are there", () => {
    expect(planBounds(pick(NO_PLAN, "from", A))).toBeNull();
    const [west, south, east, north] = planBounds({ from: A, via: [D], to: B })!;
    expect([west, south, east, north]).toEqual([A[0], A[1], D[0], D[1]]);
  });
});

describe("a trip that began away from From", () => {
  test("is told how far, past the radius of a place, and only then", () => {
    const plan = pick(NO_PLAN, "from", A);
    expect(startAway(plan, A)).toBeNull();
    expect(startAway(plan, [A[0] + 0.0005, A[1]])).toBeNull();
    expect(startAway(plan, C)).toBeGreaterThan(1000);
    expect(startAway(NO_PLAN, C)).toBeNull();
    expect(startAway(plan, null)).toBeNull();
  });
});
