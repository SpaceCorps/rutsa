import { isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, test, vi } from "vite-plus/test";

/**
 * The map without a renderer: the component is called as a function and the element tree it gives
 * MapLibre is read. MapLibre and React Native are stand-ins; nothing is drawn.
 */
vi.mock("react-native", () => ({ PixelRatio: { roundToNearestPixel: (n: number) => n } }));
vi.mock("@maplibre/maplibre-react-native", () => ({
  Map: function Map() {
    return null;
  },
  Camera: function Camera() {
    return null;
  },
  GeoJSONSource: function GeoJSONSource() {
    return null;
  },
  Layer: function Layer() {
    return null;
  },
  ViewAnnotation: function ViewAnnotation() {
    return null;
  },
}));

const { RutsaMap, ROUTE_WIDTH, ROUTE_EDGE, PAUSE_WIDTH, PLAN_DASH, PLAN_DIM } =
  await import("./RutsaMap.tsx");
const { Map, Camera, GeoJSONSource, Layer, ViewAnnotation } =
  await import("@maplibre/maplibre-react-native");
const { MAP_DARK, MAP_ME, MAP_PAUSE, MAP_PLACE, MAP_RING, MAP_ROUTE } =
  await import("../../look.ts");
const { mapStyle } = await import("../../view/map-style.ts");
const { NO_ROUTE, pauseLinks, routeLines } = await import("../../view/map-route.ts");
const { placeFeatures } = await import("../../view/map-places.ts");
const { planFeatures } = await import("../../view/map-plan.ts");
const { t } = await import("../../../i18n/index.ts");

/** Every element of a tree, depth first. */
function elements(node: ReactNode): ReactElement[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement(node)) return [];
  const props = node.props as { children?: ReactNode };
  return [node, ...elements(props.children)];
}

type Props = Record<string, unknown>;

function draw(props: Partial<Parameters<typeof RutsaMap>[0]> = {}) {
  const tree = elements(RutsaMap({ opening: { center: [18.07, 59.33], zoom: 11 }, ...props }));
  const one = (type: unknown) => tree.find((e) => e.type === type)?.props as Props | undefined;
  const sources = tree.filter((e) => e.type === GeoJSONSource).map((e) => e.props as Props);
  const layers = tree.filter((e) => e.type === Layer).map((e) => e.props as Props);
  const map = one(Map);
  const camera = one(Camera);
  expect(map).toBeDefined();
  expect(camera).toBeDefined();
  return { map: map!, camera: camera!, sources, layers };
}

describe("Rutsa's map", () => {
  test("draws Rutsa's style in the dark palette, built once", () => {
    const { map } = draw();
    expect(map.mapStyle).toEqual(mapStyle(MAP_DARK));
    // The same object on the next draw: a new one would make MapLibre load the style again.
    expect(draw().map.mapStyle).toBe(map.mapStyle);
  });

  test("keeps the attribution the data's licence asks for, and drops the logo, compass and scale", () => {
    const { map } = draw();
    expect(map.attribution).toBe(true);
    expect(map.logo).toBe(false);
    expect(map.compass).toBe(false);
    expect(map.scaleBar).toBe(false);
    expect(map.touchPitch).toBe(false);
  });

  test("draws in a TextureView on Android, so what lies over it is drawn whole", () => {
    expect(draw().map.androidView).toBe("texture");
  });

  test("puts the attribution at the top right, under what lies over the top", () => {
    expect(draw({ inset: { top: 40, bottom: 200 } }).map.attributionPosition).toEqual({
      top: 48,
      right: 8,
    });
    // Banners and the bar of a route over the top (issue #8): under them, the middle unmoved.
    const under = draw({ inset: { top: 40, bottom: 200 }, attributionTop: 150 }).map;
    expect(under.attributionPosition).toEqual({ top: 158, right: 8 });
    expect(under.contentInset).toMatchObject({ top: 40 });
  });

  test("says when the camera is on the map, once its style is loaded (issue #8)", () => {
    let ready = 0;
    const { map } = draw({ onReady: () => (ready += 1) });
    (map.onDidFinishLoadingStyle as () => void)();
    expect(ready).toBe(1);
  });

  test("keeps its middle clear of what lies over its edges", () => {
    expect(draw({ inset: { top: 40, bottom: 200 } }).map.contentInset).toEqual({
      top: 40,
      bottom: 200,
      left: 0,
      right: 0,
    });
  });

  test("opens where it is told, and follows nothing by itself", () => {
    const { camera } = draw({ opening: { center: [25.28, 54.69], zoom: 13 } });
    expect(camera.initialViewState).toEqual({ center: [25.28, 54.69], zoom: 13 });
    // Following the user would start MapLibre's own location manager.
    expect(camera).not.toHaveProperty("trackUserLocation");
  });

  test("hands its camera to the screen that moves it", () => {
    const ref = { current: null };
    expect(draw({ cameraRef: ref }).camera.ref).toBe(ref);
    expect(draw().camera).not.toHaveProperty("ref");
  });

  test("draws the route as a line of its segments with a dark edge, and nothing without one", () => {
    expect(draw().sources).toEqual([]);
    const route = routeLines([
      { lat: 59.3, lon: 18.0, seq: 1, segment: 1 },
      { lat: 59.31, lon: 18.0, seq: 2, segment: 1 },
    ]);
    const { sources, layers } = draw({ route });
    expect(sources).toHaveLength(1);
    expect(sources[0]!.id).toBe("route");
    expect(sources[0]!.data).toBe(route);
    const line = layers.find((l) => l.id === "route-line")!;
    expect(line.type).toBe("line");
    expect(line.paint).toMatchObject({ "line-color": MAP_ROUTE, "line-width": ROUTE_WIDTH });
    // Its edge under it, in the dark of the rings, wider by an edge at each side (M3b).
    const edge = layers.find((l) => l.id === "route-edge")!;
    expect(edge.paint).toMatchObject({
      "line-color": MAP_RING,
      "line-width": ROUTE_WIDTH + 2 * ROUTE_EDGE,
    });
    expect(layers.indexOf(edge)).toBeLessThan(layers.indexOf(line));
    // An empty route keeps its source, so the line goes when a trip ends.
    expect(draw({ route: NO_ROUTE }).sources[0]!.data).toBe(NO_ROUTE);
  });

  test("draws the phone's position as a blue dot in a dark ring with a glow, and none without one", () => {
    expect(draw({ position: null }).sources).toEqual([]);
    const { sources, layers } = draw({ position: [18.07, 59.33] });
    const me = sources.find((s) => s.id === "me")!;
    expect(me.data).toEqual({
      type: "Feature",
      properties: {},
      geometry: { type: "Point", coordinates: [18.07, 59.33] },
    });
    const dot = layers.find((l) => l.id === "me-dot")!;
    expect(dot.type).toBe("circle");
    expect((dot.paint as Props)["circle-color"]).toBe(MAP_ME);
    expect((dot.paint as Props)["circle-stroke-color"]).toBe(MAP_RING);
    const halo = layers.find((l) => l.id === "me-halo")!;
    expect((halo.paint as Props)["circle-color"]).toBe(MAP_ME);
    expect(layers.indexOf(halo)).toBeLessThan(layers.indexOf(dot));
  });

  test("says when the driver moved it with a finger, not when the app moved it", () => {
    const moves: string[] = [];
    const { map } = draw({ onUserMove: () => moves.push("finger") });
    const onRegionWillChange = map.onRegionWillChange as (e: {
      nativeEvent: { userInteraction: boolean };
    }) => void;
    onRegionWillChange({ nativeEvent: { userInteraction: false } });
    expect(moves).toEqual([]);
    onRegionWillChange({ nativeEvent: { userInteraction: true } });
    expect(moves).toEqual(["finger"]);
  });

  test("says where its middle is when it comes to rest (G5)", () => {
    const centers: unknown[] = [];
    const { map } = draw({ onCameraChange: (center) => centers.push(center) });
    (map.onRegionDidChange as (e: unknown) => void)({
      nativeEvent: { center: [18.07, 59.33], userInteraction: true },
    });
    expect(centers).toEqual([[18.07, 59.33]]);
  });

  test("says where the camera stands while it moves and when it comes to rest (M3b)", () => {
    const views: unknown[] = [];
    const { map } = draw({ onViewChange: (view) => views.push(view) });
    const event = { nativeEvent: { center: [18.07, 59.33], zoom: 14, bearing: 30, pitch: 0 } };
    (map.onRegionIsChanging as (e: unknown) => void)(event);
    (map.onRegionDidChange as (e: unknown) => void)(event);
    const view = { center: [18.07, 59.33], zoom: 14, bearing: 30 };
    expect(views).toEqual([view, view]);
  });

  test("is named for TalkBack and VoiceOver, and passes its test id on", () => {
    expect(draw().map.accessibilityLabel).toBe(t("map.label"));
    expect(draw({ testID: "map" }).map.testID).toBe("map");
    expect(draw().map).not.toHaveProperty("testID");
  });
});

describe("a trip's route on the map (G3)", () => {
  test("a picture takes no gesture; a map takes them all by default", () => {
    const still = draw({ interactive: false }).map;
    for (const gesture of [
      "dragPan",
      "touchZoom",
      "doubleTapZoom",
      "doubleTapHoldZoom",
      "touchRotate",
    ]) {
      expect(still[gesture], gesture).toBe(false);
      expect(draw().map[gesture], gesture).toBe(true);
    }
  });

  test("opens fitted to a box, with the same space at each side", () => {
    const { camera } = draw({ opening: { bounds: [18, 59.3, 18.2, 59.4], padding: 36 } });
    expect(camera.initialViewState).toEqual({
      bounds: [18, 59.3, 18.2, 59.4],
      padding: { top: 36, right: 36, bottom: 36, left: 36 },
    });
  });

  test("draws its start a hollow ring and its end a dot, and no ends without them", () => {
    expect(draw().sources.find((s) => s.id === "ends")).toBeUndefined();
    const { sources, layers } = draw({ ends: { start: [18, 59.3], end: [18.1, 59.4] } });
    const ends = sources.find((s) => s.id === "ends")!.data as {
      features: { properties: { end: string }; geometry: { coordinates: number[] } }[];
    };
    expect(ends.features.map((f) => [f.properties.end, f.geometry.coordinates])).toEqual([
      ["start", [18, 59.3]],
      ["end", [18.1, 59.4]],
    ]);
    const paint = layers.find((l) => l.id === "route-ends")!.paint as Props;
    expect(paint["circle-color"]).toEqual(["match", ["get", "end"], "start", MAP_RING, MAP_ROUTE]);
    expect(paint["circle-stroke-color"]).toEqual([
      "match",
      ["get", "end"],
      "start",
      MAP_ROUTE,
      MAP_RING,
    ]);
  });

  test("draws its pauses thin, dashed and grey, under the route", () => {
    const pauses = pauseLinks([
      { lat: 59.3, lon: 18, seq: 1, segment: 1 },
      { lat: 59.31, lon: 18, seq: 2, segment: 2 },
    ]);
    const { sources, layers } = draw({ pauses, route: NO_ROUTE });
    expect(sources.find((s) => s.id === "pauses")!.data).toBe(pauses);
    const line = layers.find((l) => l.id === "pause-line")!;
    expect(line.paint).toMatchObject({ "line-color": MAP_PAUSE, "line-width": PAUSE_WIDTH });
    expect((line.paint as Props)["line-dasharray"]).toBeDefined();
    expect(sources.map((s) => s.id).indexOf("pauses")).toBeLessThan(
      sources.map((s) => s.id).indexOf("route"),
    );
    expect(MAP_ROUTE).not.toBe(MAP_PAUSE);
  });
});

/** A press on a source of the map, as MapLibre sends it, with the stopping of its bubbling seen. */
function pressOn(properties: Record<string, unknown>) {
  const stopped = { yes: false };
  return {
    stopped,
    event: {
      stopPropagation: () => {
        stopped.yes = true;
      },
      nativeEvent: { features: [{ properties }] },
    },
  };
}

describe("saved places and presses on the map (G4)", () => {
  const office = { id: "p1", name: "Office", lat: 59.3, lon: 18, createdAt: 0 };

  test("draws each place as a dot with its name", () => {
    const places = placeFeatures([office]);
    const { sources, layers } = draw({ places });
    expect(sources.find((s) => s.id === "places")!.data).toBe(places);
    const dot = layers.find((l) => l.id === "place-dot")!;
    expect(dot.type).toBe("circle");
    expect(dot.paint).toMatchObject({ "circle-color": MAP_PLACE, "circle-stroke-color": MAP_RING });
    const name = layers.find((l) => l.id === "place-name")!;
    expect(name.type).toBe("symbol");
    expect((name.layout as Props)["text-field"]).toEqual(["get", "name"]);
    expect(draw().sources.find((s) => s.id === "places")).toBeUndefined();
  });

  test("a long press says where, longitude first", () => {
    const at: unknown[] = [];
    const { map } = draw({ onLongPress: (lngLat) => at.push(lngLat) });
    (map.onLongPress as (e: unknown) => void)({ nativeEvent: { lngLat: [18.07, 59.33] } });
    expect(at).toEqual([[18.07, 59.33]]);
  });

  test("a tap on the map where nothing is says so, and where, longitude first", () => {
    const at: unknown[] = [];
    const { map } = draw({ onPress: (lngLat) => at.push(lngLat) });
    (map.onPress as (e: unknown) => void)({ nativeEvent: { lngLat: [18.07, 59.33] } });
    expect(at).toEqual([[18.07, 59.33]]);
  });

  test("a tap on a place says which, and does not reach the map", () => {
    const ids: string[] = [];
    const { sources } = draw({
      places: placeFeatures([office]),
      onPlacePress: (id) => ids.push(id),
    });
    const press = pressOn({ id: "p1", name: "Office" });
    (sources.find((s) => s.id === "places")!.onPress as (e: unknown) => void)(press.event);
    expect(ids).toEqual(["p1"]);
    expect(press.stopped.yes).toBe(true);
  });

  test("a tap on a route's end says which end, and does not reach the map", () => {
    const tapped: string[] = [];
    const { sources } = draw({
      ends: { start: [18, 59.3], end: [18.1, 59.4] },
      onEndPress: (end) => tapped.push(end),
    });
    const onPress = sources.find((s) => s.id === "ends")!.onPress as (e: unknown) => void;
    const start = pressOn({ end: "start" });
    onPress(start.event);
    onPress(pressOn({ end: "end" }).event);
    expect(tapped).toEqual(["start", "end"]);
    expect(start.stopped.yes).toBe(true);
  });

  test("draws what stands at a place over the map, its bottom on the place", () => {
    const content = <input data-testid="bubble" />;
    const tree = elements(
      RutsaMap({
        opening: { center: [18, 59.3], zoom: 11 },
        annotation: { id: "pin", at: [18.07, 59.33], content },
      }),
    );
    const drawn = tree.find((e) => e.type === ViewAnnotation)!;
    // A new id is a new view: the one MapLibre puts on the map keeps the size of what it drew first.
    expect(drawn.key).toBe("pin");
    const annotation = drawn.props as Props;
    expect(annotation.lngLat).toEqual([18.07, 59.33]);
    expect(annotation.anchor).toBe("bottom");
    expect(annotation.children).toBe(content);
    expect(
      elements(RutsaMap({ opening: { center: [18, 59.3], zoom: 11 } })).some(
        (e) => e.type === ViewAnnotation,
      ),
    ).toBe(false);
  });
});

describe("a route marked by hand (G4b)", () => {
  const plan = planFeatures({ from: [18, 59.3], via: [[18.05, 59.32]], to: [18.1, 59.31] });

  test("draws its line dashed in a trip's colour and width, with its points over it", () => {
    const { sources, layers } = draw({ plan });
    expect(sources.find((s) => s.id === "plan")!.data).toBe(plan);
    expect(sources.find((s) => s.id === "plan-route")!.data).toBe(plan);
    const line = layers.find((l) => l.id === "plan-line")!;
    expect(line.paint).toMatchObject({
      "line-color": MAP_ROUTE,
      "line-width": ROUTE_WIDTH,
      "line-opacity": 1,
    });
    // Dashed (M3b): a plan, not a trip that was driven; wide, so not a pause either.
    expect((line.paint as Props)["line-dasharray"]).toEqual(PLAN_DASH);
    expect(ROUTE_WIDTH).toBeGreaterThan(PAUSE_WIDTH);
    const edge = layers.find((l) => l.id === "plan-edge")!;
    expect((edge.paint as Props)["line-color"]).toBe(MAP_RING);
    expect(layers.indexOf(edge)).toBeLessThan(layers.indexOf(line));
    expect(layers.find((l) => l.id === "plan-stops")!.type).toBe("circle");
    expect(draw().sources.find((s) => s.id === "plan")).toBeUndefined();
  });

  test("fades while a trip records over it", () => {
    const { layers } = draw({ plan, planDim: true });
    for (const id of ["plan-edge", "plan-line"]) {
      expect((layers.find((l) => l.id === id)!.paint as Props)["line-opacity"], id).toBe(PLAN_DIM);
    }
    expect((layers.find((l) => l.id === "plan-stops")!.paint as Props)["circle-opacity"]).toBe(
      PLAN_DIM,
    );
  });

  test("a tap on a point says which and stays there; a tap on the line is the map's", () => {
    const tapped: unknown[] = [];
    const { sources } = draw({ plan, onStopPress: (stop) => tapped.push(stop) });
    const onPress = sources.find((s) => s.id === "plan")!.onPress as (e: unknown) => void;
    const via = pressOn({ kind: "via", index: 0 });
    onPress(via.event);
    expect(tapped).toEqual([{ kind: "via", index: 0 }]);
    expect(via.stopped.yes).toBe(true);
    const line = pressOn({ kind: "line" });
    onPress(line.event);
    expect(tapped).toHaveLength(1);
    expect(line.stopped.yes).toBe(false);
    // A point and the line under it, the line first: the point.
    const both = pressOn({ kind: "line" });
    both.event.nativeEvent.features.push({ properties: { kind: "to", index: 0 } });
    onPress(both.event);
    expect(tapped).toEqual([{ kind: "via", index: 0 }, { kind: "to" }]);
    expect(both.stopped.yes).toBe(true);
  });

  // Issue #8: MapLibre on Android gives a tap to the topmost source it hits only.
  test("the line takes no tap, so a place under it is tapped", () => {
    const { sources, layers } = draw({ plan, onStopPress: () => undefined });
    const route = sources.find((s) => s.id === "plan-route")!;
    expect(route.onPress).toBeUndefined();
    expect(layers.find((l) => l.id === "plan-line")).toBeDefined();
    // The points' source draws the points only.
    const stops = layers.filter((l) => l.id === "plan-stops" || l.id === "plan-line");
    expect(stops.map((l) => l.id)).toEqual(["plan-line", "plan-stops"]);
  });

  test("a point set at a saved place is the place's tap, but for the last point", () => {
    const home = { id: "home", name: "Home", lat: 59.3, lon: 18, createdAt: 0 };
    const round = planFeatures({ from: [18, 59.3], via: [[18.05, 59.32]], to: [18.1, 59.31] });
    const places: string[] = [];
    const stops: unknown[] = [];
    const { sources } = draw({
      plan: round,
      places: placeFeatures([home]),
      onPlacePress: (id) => places.push(id),
      onStopPress: (stop) => stops.push(stop),
    });
    const onPress = sources.find((s) => s.id === "plan")!.onPress as (e: unknown) => void;
    const from = pressOn({ kind: "from", index: 0 });
    onPress(from.event);
    expect(places).toEqual(["home"]);
    expect(from.stopped.yes).toBe(true);
    // A point elsewhere keeps its card.
    onPress(pressOn({ kind: "via", index: 0 }).event);
    expect(stops).toEqual([{ kind: "via", index: 0 }]);
    // The last point at a place keeps its card too: its place again would add nothing.
    const back = planFeatures({ from: [18.1, 59.31], via: [], to: [18, 59.3] });
    const again = draw({
      plan: back,
      places: placeFeatures([home]),
      onPlacePress: (id) => places.push(id),
      onStopPress: (stop) => stops.push(stop),
    }).sources.find((s) => s.id === "plan")!.onPress as (e: unknown) => void;
    again(pressOn({ kind: "to", index: 0 }).event);
    expect(stops).toEqual([{ kind: "via", index: 0 }, { kind: "to" }]);
    expect(places).toEqual(["home"]);
  });
});

describe("the order of what the map draws (G4)", () => {
  test("the saved places lie under the route and its ends, the phone over everything", () => {
    const { sources } = draw({
      places: placeFeatures([{ id: "p1", name: "Home", lat: 59.3, lon: 18, createdAt: 0 }]),
      plan: planFeatures({ from: [18, 59.3], via: [], to: [18.1, 59.4] }),
      pauses: NO_ROUTE,
      route: NO_ROUTE,
      ends: { start: [18, 59.3], end: [18.1, 59.4] },
      position: [18, 59.3],
    });
    expect(sources.map((s) => s.id)).toEqual([
      "plan-route",
      "places",
      "plan",
      "pauses",
      "route",
      "ends",
      "me",
    ]);
  });
});
