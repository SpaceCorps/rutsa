import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, test, vi } from "vite-plus/test";
import {
  MAP_FONTS,
  MAP_GLYPHS,
  MAP_SOURCE_LAYERS,
  MAP_TILES,
  mapStyle,
  type MapPalette,
} from "./map-style.ts";

// `ui/look.ts` reads the pixel ratio of the phone for one of its sizes; the palettes of the map do
// not need it, so React Native is a stand-in here.
vi.mock("react-native", () => ({ PixelRatio: { roundToNearestPixel: (n: number) => n } }));
const { MAP_DARK, MAP_LIGHT } = await import("../look.ts");

/** The layers of the OpenMapTiles schema, as the TileJSON of OpenFreeMap lists them. */
const OPENMAPTILES = [
  "aerodrome_label",
  "aeroway",
  "boundary",
  "building",
  "housenumber",
  "landcover",
  "landuse",
  "mountain_peak",
  "park",
  "place",
  "poi",
  "transportation",
  "transportation_name",
  "water",
  "water_name",
  "waterway",
];

const PALETTES = { dark: MAP_DARK, light: MAP_LIGHT } as const;

/** A palette with a different colour in every slot, so each slot can be traced into the style. */
function distinctPalette(): MapPalette {
  const keys = Object.keys(MAP_DARK) as (keyof MapPalette)[];
  return Object.fromEntries(
    keys.map((key, i) => [key, `#${(i + 1).toString(16).padStart(6, "0")}`]),
  ) as unknown as MapPalette;
}

/** Every colour a layer paints: the values of its `*-color` paint properties. */
function paintColours(style: ReturnType<typeof mapStyle>): unknown[] {
  return style.layers.flatMap((layer) =>
    Object.entries(layer.paint ?? {})
      .filter(([key]) => key.endsWith("-color"))
      .map(([, value]) => value as unknown),
  );
}

describe("the style of the map", () => {
  for (const [theme, palette] of Object.entries(PALETTES)) {
    test(`is a valid MapLibre style in the ${theme} palette`, () => {
      expect(validateStyleMin(mapStyle(palette))).toEqual([]);
    });
  }

  test("paints only colours of its palette, and every colour of the palette is used", () => {
    const palette = distinctPalette();
    const used = paintColours(mapStyle(palette));
    const values = Object.values(palette);
    for (const colour of used) expect(values).toContain(colour);
    for (const [key, colour] of Object.entries(palette)) expect(used, key).toContain(colour);
  });

  test("reads only layers of the OpenMapTiles schema, the ones it names", () => {
    const read = new Set(
      mapStyle(MAP_DARK).layers.flatMap((layer) =>
        "source-layer" in layer && layer["source-layer"] !== undefined
          ? [layer["source-layer"]]
          : [],
      ),
    );
    expect([...read].sort()).toEqual([...MAP_SOURCE_LAYERS].sort());
    for (const layer of read) expect(OPENMAPTILES).toContain(layer);
  });

  test("takes its tiles and glyphs from the two constants, over https", () => {
    const style = mapStyle(MAP_DARK);
    expect(style.sources).toEqual({ openmaptiles: { type: "vector", url: MAP_TILES } });
    expect(style.glyphs).toBe(MAP_GLYPHS);
    expect(MAP_TILES).toMatch(/^https:\/\//);
    expect(MAP_GLYPHS).toMatch(/^https:\/\/.*\{fontstack\}\/\{range\}\.pbf$/);
  });

  test("names its layers once each, draws the ground first and the names over everything", () => {
    const layers = mapStyle(MAP_DARK).layers;
    const ids = layers.map((layer) => layer.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(layers[0]?.type).toBe("background");
    const firstName = layers.findIndex((layer) => layer.type === "symbol");
    expect(firstName).toBeGreaterThan(0);
    expect(layers.slice(firstName).every((layer) => layer.type === "symbol")).toBe(true);
  });

  test("sets its labels in the fonts the glyph server has", () => {
    const fonts = new Set<string>(Object.values(MAP_FONTS).flat());
    for (const layer of mapStyle(MAP_DARK).layers) {
      if (layer.type !== "symbol") continue;
      const font = layer.layout?.["text-font"];
      expect(Array.isArray(font), layer.id).toBe(true);
      for (const name of font as string[]) expect(fonts, layer.id).toContain(name);
    }
  });

  test("draws the edges of the roads under the roads", () => {
    const ids = mapStyle(MAP_DARK).layers.map((layer) => layer.id);
    for (const road of ["road-minor", "road-major", "highway"]) {
      expect(ids.indexOf(`${road}-casing`), road).toBeLessThan(ids.indexOf(road));
    }
    // Every edge before every road, so a crossing of two roads shows no edge across it.
    const lastCasing = Math.max(...ids.flatMap((id, i) => (id.endsWith("-casing") ? [i] : [])));
    expect(lastCasing).toBeLessThan(ids.indexOf("road-minor"));
  });
});

describe("the palettes of the map", () => {
  for (const [theme, palette] of Object.entries(PALETTES)) {
    test(`the ${theme} palette is made of colours in #rrggbb`, () => {
      for (const [key, colour] of Object.entries(palette))
        expect(colour, key).toMatch(/^#[0-9a-f]{6}$/);
    });
  }

  test("the two themes differ where the eye looks first: ground, water, roads and names", () => {
    for (const key of ["land", "water", "road", "label", "labelHalo"] as const) {
      expect(MAP_LIGHT[key], key).not.toBe(MAP_DARK[key]);
    }
  });

  test("a label and its halo are far apart, so names read over any road", () => {
    for (const palette of Object.values(PALETTES)) {
      expect(Math.abs(luminance(palette.label) - luminance(palette.labelHalo))).toBeGreaterThan(
        0.5,
      );
    }
  });
});

/** The relative luminance of a colour in #rrggbb, 0 for black to 1 for white (WCAG 2). */
function luminance(colour: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(colour.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
