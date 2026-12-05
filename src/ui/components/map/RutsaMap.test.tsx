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
}));

const { RutsaMap } = await import("./RutsaMap.tsx");
const { Map, Camera } = await import("@maplibre/maplibre-react-native");
const { MAP_DARK } = await import("../../look.ts");
const { mapStyle } = await import("../../view/map-style.ts");
const { t } = await import("../../../i18n/index.ts");

/** Every element of a tree, depth first. */
function elements(node: ReactNode): ReactElement[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement(node)) return [];
  const props = node.props as { children?: ReactNode };
  return [node, ...elements(props.children)];
}

function draw(props: Partial<Parameters<typeof RutsaMap>[0]> = {}) {
  const tree = elements(RutsaMap({ center: [18.07, 59.33], zoom: 11, ...props }));
  const map = tree.find((e) => e.type === Map);
  const camera = tree.find((e) => e.type === Camera);
  expect(map).toBeDefined();
  expect(camera).toBeDefined();
  return {
    map: map!.props as Record<string, unknown>,
    camera: camera!.props as Record<string, unknown>,
  };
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

  test("opens where it is told, and follows nothing by itself", () => {
    const { camera } = draw({ center: [25.28, 54.69], zoom: 13 });
    expect(camera.initialViewState).toEqual({ center: [25.28, 54.69], zoom: 13 });
    // Following the user would start MapLibre's own location manager.
    expect(camera).not.toHaveProperty("trackUserLocation");
  });

  test("is named for TalkBack and VoiceOver, and passes its test id on", () => {
    expect(draw().map.accessibilityLabel).toBe(t("map.label"));
    expect(draw({ testID: "map" }).map.testID).toBe("map");
    expect(draw().map).not.toHaveProperty("testID");
  });
});
