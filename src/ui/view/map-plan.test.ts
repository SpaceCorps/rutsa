import { describe, expect, test } from "vite-plus/test";
import { lineMeters } from "../../core/route-line.ts";
import {
  endNames,
  markNext,
  NO_PLAN,
  PLAN_PADDING,
  pick,
  planOf,
  planPoints,
  planView,
  refillEnds,
  undoMark,
  planBounds,
  planFeatures,
  planLine,
  planMeters,
  planShown,
  planText,
  placeUnder,
  removeStop,
  startAway,
  stopOf,
  stopTitle,
  type Plan,
} from "./map-plan.ts";
import { placeFeatures } from "./map-places.ts";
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

describe("names of points picked from a search or an address (G5)", () => {
  test("a point is called by the name it was picked with", () => {
    const plan = pick(pick(NO_PLAN, "from", A), "to", C, "Drottninggatan 53");
    expect(planText(plan, [], WORDS)).toBe(
      `From: Point on map → To: Drottninggatan 53 · ${WORDS.km(planMeters(plan)!)}`,
    );
    expect(stopTitle(plan, { kind: "to" }, [], WORDS)).toBe("To: Drottninggatan 53");
    expect(endNames(plan, [])).toEqual({ from: null, to: "Drottninggatan 53" });
  });

  test("a saved place at the point names it first", () => {
    const plan = pick(NO_PLAN, "from", A, "Kungsgatan 1");
    expect(planText(plan, [office], WORDS)).toBe("From: Office → To: ?");
  });

  test("a name follows its point onto the way, and a point without one has none", () => {
    const plan = markNext(markNext(markNext(NO_PLAN, A), B, "Kulturhuset"), C);
    expect(stopTitle(plan, { kind: "via", index: 0 }, [], WORDS)).toBe("Via: Kulturhuset");
    expect(stopTitle(plan, { kind: "to" }, [], WORDS)).toBe("To: Point on map");
    // Picked without names, a route has none.
    expect(pick(NO_PLAN, "from", A)).toEqual({ from: A, via: [], to: null });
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

describe("a route marked with taps (G4c)", () => {
  test("the first tap is From, the second To, each next a new To", () => {
    const one = markNext(NO_PLAN, A);
    expect(one).toEqual({ from: A, via: [], to: null });
    const two = markNext(one, B);
    expect(two).toEqual({ from: A, via: [], to: B });
    expect(markNext(two, C)).toEqual({ from: A, via: [B], to: C });
  });

  test("Undo takes the last point away, down to nothing", () => {
    let plan: Plan = { from: A, via: [B], to: C };
    plan = undoMark(plan);
    expect(plan).toEqual({ from: A, via: [], to: B });
    plan = undoMark(plan);
    expect(plan).toEqual({ from: A, via: [], to: null });
    expect(undoMark(plan)).toEqual(NO_PLAN);
    expect(undoMark(NO_PLAN)).toEqual(NO_PLAN);
  });

  test("its points in order, kept and read back as the same route", () => {
    const plan: Plan = { from: A, via: [B], to: C };
    const points = planPoints(plan);
    expect(points).toEqual([
      { lat: A[1], lon: A[0] },
      { lat: B[1], lon: B[0] },
      { lat: C[1], lon: C[0] },
    ]);
    expect(planOf(points)).toEqual(plan);
    expect(planPoints(markNext(NO_PLAN, A))).toEqual([{ lat: A[1], lon: A[0] }]);
    expect(planOf([])).toEqual(NO_PLAN);
    expect(planOf([{ lat: A[1], lon: A[0] }])).toEqual({ from: A, via: [], to: null });
  });

  test("the camera fits a whole route with space round it", () => {
    expect(planView(markNext(NO_PLAN, A))).toBeNull();
    expect(planView({ from: A, via: [], to: B })).toEqual({
      bounds: planBounds({ from: A, via: [], to: B }),
      padding: PLAN_PADDING,
    });
  });

  test("the ends are named by the saved places at them", () => {
    expect(endNames({ from: A, via: [], to: C }, [office])).toEqual({ from: "Office", to: null });
    expect(endNames(NO_PLAN, [office])).toEqual({ from: null, to: null });
  });
});

describe("From and To of Manual add after the route changed (G4c)", () => {
  test("an empty end takes the place's name", () => {
    expect(
      refillEnds({ from: "", to: "" }, { from: null, to: null }, { from: "Office", to: null }),
    ).toEqual({ from: "Office", to: "" });
  });

  test("a name the route gave follows the route, also away to nothing", () => {
    expect(
      refillEnds(
        { from: "Office", to: "" },
        { from: "Office", to: null },
        { from: "Home", to: null },
      ),
    ).toEqual({ from: "Home", to: "" });
    expect(
      refillEnds(
        { from: "Office", to: "" },
        { from: "Office", to: null },
        { from: null, to: null },
      ),
    ).toEqual({ from: "", to: "" });
  });

  test("what the driver typed stays", () => {
    expect(
      refillEnds(
        { from: "Client AB", to: "Depot" },
        { from: "Office", to: null },
        { from: "Home", to: "Office" },
      ),
    ).toEqual({ from: "Client AB", to: "Depot" });
  });
});

describe("a point set from the search of Manual add (G5b)", () => {
  test("its name goes into From or To, and a typed one stays", () => {
    let plan = markNext(NO_PLAN, A, "Office Depot");
    let named = endNames(plan, []);
    let ends = refillEnds({ from: "", to: "" }, { from: null, to: null }, named);
    expect(ends).toEqual({ from: "Office Depot", to: "" });

    // To from the search, then a tap on the map: the tapped To has no name, the old one goes on
    // the way, and To given by the route is emptied again.
    plan = markNext(plan, B, "Drottninggatan 53");
    let before = named;
    named = endNames(plan, []);
    ends = refillEnds(ends, before, named);
    expect(ends).toEqual({ from: "Office Depot", to: "Drottninggatan 53" });
    plan = markNext(plan, C);
    before = named;
    named = endNames(plan, []);
    expect(refillEnds(ends, before, named)).toEqual({ from: "Office Depot", to: "" });

    // A To typed by hand is kept whatever the route says.
    expect(refillEnds({ from: "Office Depot", to: "Client AB" }, before, named)).toEqual({
      from: "Office Depot",
      to: "Client AB",
    });
  });
});

describe("the place under a point of the route (issue #8)", () => {
  const home = { id: "home", name: "Home", lat: 59.3, lon: 18, createdAt: 0 };
  const office = { id: "office", name: "Office", lat: 59.4, lon: 18.2, createdAt: 0 };
  const places = placeFeatures([home, office]);
  const plan = planFeatures({
    from: [18, 59.3],
    via: [
      [18.2, 59.4],
      [18.1, 59.35],
    ],
    to: [18, 59.3],
  });

  test("is the saved place the point was set at", () => {
    expect(placeUnder(plan, places, { kind: "from" })).toBe("home");
    expect(placeUnder(plan, places, { kind: "via", index: 0 })).toBe("office");
    expect(placeUnder(plan, places, { kind: "to" })).toBe("home");
  });

  test("is none for a point elsewhere, a point not there, or no places drawn", () => {
    expect(placeUnder(plan, places, { kind: "via", index: 1 })).toBeNull();
    expect(placeUnder(plan, places, { kind: "via", index: 5 })).toBeNull();
    expect(placeUnder(plan, undefined, { kind: "from" })).toBeNull();
    // Beside a place is not at it.
    const beside = planFeatures({ from: [18.0001, 59.3], via: [], to: null });
    expect(placeUnder(beside, places, { kind: "from" })).toBeNull();
  });
});
