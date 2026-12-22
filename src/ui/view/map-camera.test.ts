import { describe, expect, test } from "vite-plus/test";
import type { Readiness } from "../../core/liveness.ts";
import type { Trip } from "../../core/types.ts";
import {
  DEFAULT_VIEW,
  GLIDE_MS,
  glideTo,
  showsRoute,
  TRIP_PADDING,
  tripView,
  followAfter,
  lastRecordedTrip,
  locateAction,
  LAST_PLACE_ZOOM,
  openingView,
  POSITION_ZOOM,
  positionSource,
} from "./map-camera.ts";

describe("following the phone", () => {
  test("a finger frees the map; Show my location and a trip make it follow again", () => {
    expect(followAfter({ type: "gesture" })).toBe("free");
    expect(followAfter({ type: "locate" })).toBe("follow");
    expect(followAfter({ type: "trip" })).toBe("follow");
  });
});

describe("where the map opens", () => {
  test("on the phone when its position is known, close", () => {
    expect(openingView([25.28, 54.69], [18, 59])).toEqual({
      center: [25.28, 54.69],
      zoom: POSITION_ZOOM,
    });
  });

  test("else on the last place of the last trip, a little farther", () => {
    expect(openingView(null, [18, 59])).toEqual({ center: [18, 59], zoom: LAST_PLACE_ZOOM });
  });

  test("else on Stockholm", () => {
    expect(openingView(null, null)).toBe(DEFAULT_VIEW);
    expect(DEFAULT_VIEW.center).toEqual([18.0686, 59.3293]);
  });
});

describe("the last recorded trip", () => {
  const trip = (id: string, startedAt: number, extra: Partial<Trip> = {}): Trip =>
    ({ id, startedAt, state: "ended", source: "recorded", ...extra }) as Trip;

  test("is the newest one that ended", () => {
    expect(lastRecordedTrip([trip("a", 1), trip("b", 3), trip("c", 2)])?.id).toBe("b");
  });

  test("passes over trips added by hand, which have no positions, and the open trip", () => {
    const trips = [
      trip("old", 1),
      trip("typed", 5, { source: "manual" }),
      trip("open", 9, { state: "recording" }),
    ];
    expect(lastRecordedTrip(trips)?.id).toBe("old");
  });

  test("is none before the first", () => {
    expect(lastRecordedTrip([])).toBeNull();
    expect(lastRecordedTrip([trip("typed", 1, { source: "manual" })])).toBeNull();
  });
});

describe("where the phone's position comes from", () => {
  const base = {
    recording: false,
    readiness: "ready" as Readiness | null,
    seen: true,
    inFront: true,
  };

  test("a trip that records gives it: nothing else asks for a position", () => {
    expect(positionSource({ ...base, recording: true })).toBe("trip");
    // Even off the screen: its positions are stored anyway.
    expect(positionSource({ ...base, recording: true, seen: false, inFront: false })).toBe("trip");
  });

  test("else the map asks while it is seen, in front, with location allowed", () => {
    expect(positionSource(base)).toBe("watch");
    // An approximate position shows where the phone is, though it cannot record a trip.
    expect(positionSource({ ...base, readiness: "approximate" })).toBe("watch");
  });

  test("never while the map is not seen or the app is in the background", () => {
    expect(positionSource({ ...base, seen: false })).toBe("none");
    expect(positionSource({ ...base, inFront: false })).toBe("none");
  });

  test("never without location: not allowed, switched off, or not known yet", () => {
    for (const readiness of ["no_permission", "services_off", null] as const) {
      expect(positionSource({ ...base, readiness }), String(readiness)).toBe("none");
    }
  });
});

describe("Show my location", () => {
  test("with location allowed and on, the map follows the phone", () => {
    expect(locateAction("ready")).toBe("follow");
    expect(locateAction("approximate")).toBe("follow");
  });

  test("otherwise it leads to the way to allow it", () => {
    expect(locateAction("no_permission")).toBe("allow");
    expect(locateAction("services_off")).toBe("allow");
    expect(locateAction(null)).toBe("allow");
  });
});

describe("the route of a trip on a map (G3)", () => {
  test("only a recorded trip with a position shows one", () => {
    expect(showsRoute({ source: "recorded" }, 5)).toBe(true);
    expect(showsRoute({ source: "recorded" }, 0)).toBe(false);
    expect(showsRoute({ source: "manual" }, 0)).toBe(false);
    // Added by hand: with the route it was marked with (G4c).
    expect(showsRoute({ source: "manual" }, 0, 2)).toBe(true);
    expect(showsRoute({ source: "manual" }, 0, 1)).toBe(false);
  });

  test("its view is the box round its positions, with space round it", () => {
    const points = [
      { lat: 59.3, lon: 18.0, seq: 1, segment: 1 },
      { lat: 59.4, lon: 18.2, seq: 2, segment: 1 },
    ];
    expect(tripView(points)).toEqual({ bounds: [18.0, 59.3, 18.2, 59.4], padding: TRIP_PADDING });
    expect(tripView([])).toBeNull();
  });
});

describe("the glide to the phone's position", () => {
  test("Show my location and the first find come close; following keeps the driver's zoom", () => {
    expect(glideTo([18.07, 59.33], true)).toEqual({
      center: [18.07, 59.33],
      zoom: POSITION_ZOOM,
      duration: GLIDE_MS,
    });
    expect(glideTo([18.07, 59.33], false)).toEqual({ center: [18.07, 59.33], duration: GLIDE_MS });
  });
});
