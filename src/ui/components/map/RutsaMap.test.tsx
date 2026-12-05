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
}));

const { RutsaMap, ROUTE_WIDTH } = await import("./RutsaMap.tsx");
const { Map, Camera, GeoJSONSource, Layer } = await import("@maplibre/maplibre-react-native");
const { MAP_DARK, MAP_ME, MAP_ROUTE } = await import("../../look.ts");
const { mapStyle } = await import("../../view/map-style.ts");
const { NO_ROUTE, routeLines } = await import("../../view/map-route.ts");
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

  test("draws the route as a red line of its segments, and nothing without one", () => {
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
    // An empty route keeps its source, so the line goes when a trip ends.
    expect(draw({ route: NO_ROUTE }).sources[0]!.data).toBe(NO_ROUTE);
  });

  test("draws the phone's position as a blue dot, and none without one", () => {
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

  test("is named for TalkBack and VoiceOver, and passes its test id on", () => {
    expect(draw().map.accessibilityLabel).toBe(t("map.label"));
    expect(draw({ testID: "map" }).map.testID).toBe("map");
    expect(draw().map).not.toHaveProperty("testID");
  });
});
