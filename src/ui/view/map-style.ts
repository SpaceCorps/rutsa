import type {
  ExpressionSpecification,
  FilterSpecification,
  LayerSpecification,
  StyleSpecification,
} from "@maplibre/maplibre-gl-style-spec";

/**
 * The style of Rutsa's map (G1, docs/spec.md 14.3 "The map"): which features of the vector tiles
 * are drawn, in what order, how thick and in which colours. The colours come in as a palette
 * (`MAP_DARK` and `MAP_LIGHT` of `ui/look.ts`), so the same style draws both themes and no colour
 * is written here.
 *
 * The tiles are OpenStreetMap data in the OpenMapTiles schema, served by OpenFreeMap without a key.
 * Where they come from is in the constants below and nowhere else, so moving to another server
 * (our own, before the release) is a change of these lines. MapLibre shows the attribution the
 * server's TileJSON gives (OpenFreeMap, © OpenMapTiles, data from OpenStreetMap), which the data's
 * licence requires.
 *
 * The style is written for Rutsa, not copied from a published one: a calm map in which the roads
 * read first, as on the maps people know, and the route of a trip drawn over it (G2) stands out.
 */

/** The TileJSON of the vector tiles: their address, zoom levels and attribution. */
export const MAP_TILES = "https://tiles.openfreemap.org/planet";

/**
 * The attribution of the tiles, as their TileJSON gives it, for a picture of the map without
 * MapLibre's button (the PDF of a trip): the data's licence asks for it wherever the map is seen.
 */
export const MAP_CREDIT = "OpenFreeMap © OpenMapTiles Data from OpenStreetMap";

/** The glyphs of the labels (Noto Sans), as the TileJSON's server keeps them. */
export const MAP_GLYPHS = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";

/** The fonts the labels use; the glyph server has these three. */
export const MAP_FONTS = {
  regular: ["Noto Sans Regular"],
  bold: ["Noto Sans Bold"],
  italic: ["Noto Sans Italic"],
} as const;

/** The layers of the OpenMapTiles schema this style reads. */
export const MAP_SOURCE_LAYERS = [
  "landuse",
  "landcover",
  "park",
  "water",
  "waterway",
  "aeroway",
  "building",
  "transportation",
  "boundary",
  "water_name",
  "transportation_name",
  "place",
] as const;

/** The colours of a map: one theme. */
export interface MapPalette {
  /** The ground where nothing else is drawn. */
  land: string;
  /** Built-up areas: houses, shops and industry. */
  urban: string;
  /** Parks and grass. */
  park: string;
  /** Woods. */
  wood: string;
  /** Lakes, the sea and rivers. */
  water: string;
  /** Houses, from zoom 14. */
  building: string;
  /** Runways and aprons. */
  aeroway: string;
  /** Streets and service roads. */
  road: string;
  /** Primary, secondary and tertiary roads. */
  roadMajor: string;
  /** Motorways and trunk roads. */
  highway: string;
  /** The edge of motorways and trunk roads. */
  highwayCasing: string;
  /** The edge of the other roads. */
  roadCasing: string;
  /** Paths and tracks. */
  path: string;
  /** Railways. */
  rail: string;
  /** The borders of countries and regions. */
  boundary: string;
  /** The names of places. */
  label: string;
  /** The names of roads. */
  roadLabel: string;
  /** The names of lakes, seas and rivers. */
  waterLabel: string;
  /** The halo round every label, so it reads over roads. */
  labelHalo: string;
}

const SOURCE = "openmaptiles";

const zoom = ["zoom"] satisfies ExpressionSpecification;

/** A width that grows with the zoom: `stops` are pairs of zoom and width in dp. */
function grow(...stops: number[]): ExpressionSpecification {
  return ["interpolate", ["exponential", 1.4], zoom, ...stops];
}

/** Features whose `class` is one of `classes`. */
function classIn(...classes: string[]): FilterSpecification {
  return ["match", ["get", "class"], classes, true, false];
}

const polygon: FilterSpecification = ["==", ["geometry-type"], "Polygon"];
const name: ExpressionSpecification = ["get", "name"];

const HIGHWAY = ["motorway", "trunk"];
const MAJOR = ["primary", "secondary", "tertiary"];
const MINOR = ["minor", "service"];

/** The style of the map in the colours of `palette`. */
export function mapStyle(palette: MapPalette): StyleSpecification {
  const halo = { "text-halo-color": palette.labelHalo, "text-halo-width": 1.4 };
  const layers: LayerSpecification[] = [
    { id: "land", type: "background", paint: { "background-color": palette.land } },

    // The ground: built-up areas, woods, grass and parks, then water over them.
    {
      id: "urban",
      type: "fill",
      source: SOURCE,
      "source-layer": "landuse",
      filter: classIn(
        "residential",
        "suburb",
        "neighbourhood",
        "commercial",
        "retail",
        "industrial",
      ),
      paint: { "fill-color": palette.urban },
    },
    {
      id: "wood",
      type: "fill",
      source: SOURCE,
      "source-layer": "landcover",
      filter: classIn("wood", "forest"),
      paint: { "fill-color": palette.wood },
    },
    {
      id: "grass",
      type: "fill",
      source: SOURCE,
      "source-layer": "landcover",
      filter: classIn("grass", "farmland", "wetland"),
      paint: { "fill-color": palette.park, "fill-opacity": 0.5 },
    },
    {
      id: "park",
      type: "fill",
      source: SOURCE,
      "source-layer": "park",
      paint: { "fill-color": palette.park },
    },
    {
      id: "water",
      type: "fill",
      source: SOURCE,
      "source-layer": "water",
      paint: { "fill-color": palette.water },
    },
    {
      id: "waterway",
      type: "line",
      source: SOURCE,
      "source-layer": "waterway",
      minzoom: 8,
      paint: { "line-color": palette.water, "line-width": grow(8, 0.5, 18, 6) },
    },
    {
      id: "aeroway",
      type: "fill",
      source: SOURCE,
      "source-layer": "aeroway",
      minzoom: 11,
      filter: polygon,
      paint: { "fill-color": palette.aeroway },
    },
    {
      id: "building",
      type: "fill",
      source: SOURCE,
      "source-layer": "building",
      minzoom: 14,
      paint: { "fill-color": palette.building },
    },

    // The roads: every edge first, then every road over the edges, so crossings join cleanly.
    {
      id: "path",
      type: "line",
      source: SOURCE,
      "source-layer": "transportation",
      minzoom: 14,
      filter: classIn("path", "track"),
      layout: { "line-cap": "round" },
      paint: {
        "line-color": palette.path,
        "line-width": grow(14, 0.5, 18, 2),
        "line-dasharray": [2, 1.5],
      },
    },
    {
      id: "road-minor-casing",
      type: "line",
      source: SOURCE,
      "source-layer": "transportation",
      minzoom: 13,
      filter: classIn(...MINOR),
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": palette.roadCasing, "line-width": grow(13, 1, 18, 16) },
    },
    {
      id: "road-major-casing",
      type: "line",
      source: SOURCE,
      "source-layer": "transportation",
      minzoom: 8,
      filter: classIn(...MAJOR),
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": palette.roadCasing, "line-width": grow(8, 0.8, 18, 22) },
    },
    {
      id: "highway-casing",
      type: "line",
      source: SOURCE,
      "source-layer": "transportation",
      minzoom: 5,
      filter: classIn(...HIGHWAY),
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": palette.highwayCasing, "line-width": grow(5, 0.8, 18, 26) },
    },
    {
      id: "road-minor",
      type: "line",
      source: SOURCE,
      "source-layer": "transportation",
      minzoom: 13,
      filter: classIn(...MINOR),
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": palette.road, "line-width": grow(13, 0.5, 18, 13) },
    },
    {
      id: "road-major",
      type: "line",
      source: SOURCE,
      "source-layer": "transportation",
      minzoom: 8,
      filter: classIn(...MAJOR),
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": palette.roadMajor, "line-width": grow(8, 0.5, 18, 18) },
    },
    {
      id: "highway",
      type: "line",
      source: SOURCE,
      "source-layer": "transportation",
      minzoom: 5,
      filter: classIn(...HIGHWAY),
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": palette.highway, "line-width": grow(5, 0.5, 18, 22) },
    },
    {
      id: "rail",
      type: "line",
      source: SOURCE,
      "source-layer": "transportation",
      minzoom: 10,
      filter: classIn("rail", "transit"),
      paint: {
        "line-color": palette.rail,
        "line-width": grow(10, 0.5, 18, 2.5),
        "line-dasharray": [3, 2],
      },
    },
    {
      id: "boundary",
      type: "line",
      source: SOURCE,
      "source-layer": "boundary",
      filter: ["all", ["<=", ["get", "admin_level"], 4], ["!=", ["get", "maritime"], 1]],
      paint: {
        "line-color": palette.boundary,
        "line-width": grow(3, 0.6, 12, 1.6),
        "line-dasharray": [3, 2],
      },
    },

    // The names: water, roads, then places on top.
    {
      // A sea or a big lake has its name on a line, a small lake on a point; the placement cannot
      // follow the data, so they are two layers.
      id: "water-name-line",
      type: "symbol",
      source: SOURCE,
      "source-layer": "water_name",
      filter: ["==", ["geometry-type"], "LineString"],
      layout: {
        "text-field": name,
        "text-font": [...MAP_FONTS.italic],
        "text-size": 12,
        "symbol-placement": "line",
      },
      paint: { "text-color": palette.waterLabel, ...halo },
    },
    {
      id: "water-name-point",
      type: "symbol",
      source: SOURCE,
      "source-layer": "water_name",
      filter: ["==", ["geometry-type"], "Point"],
      layout: { "text-field": name, "text-font": [...MAP_FONTS.italic], "text-size": 12 },
      paint: { "text-color": palette.waterLabel, ...halo },
    },
    {
      id: "road-name",
      type: "symbol",
      source: SOURCE,
      "source-layer": "transportation_name",
      minzoom: 13,
      layout: {
        "text-field": name,
        "text-font": [...MAP_FONTS.regular],
        "text-size": grow(13, 10, 18, 14),
        "symbol-placement": "line",
      },
      paint: { "text-color": palette.roadLabel, ...halo },
    },
    {
      id: "place-minor",
      type: "symbol",
      source: SOURCE,
      "source-layer": "place",
      minzoom: 12,
      filter: classIn("suburb", "quarter", "neighbourhood", "hamlet", "isolated_dwelling"),
      layout: { "text-field": name, "text-font": [...MAP_FONTS.regular], "text-size": 12 },
      paint: { "text-color": palette.label, ...halo },
    },
    {
      id: "place-village",
      type: "symbol",
      source: SOURCE,
      "source-layer": "place",
      minzoom: 10,
      filter: classIn("village"),
      layout: {
        "text-field": name,
        "text-font": [...MAP_FONTS.regular],
        "text-size": grow(10, 11, 16, 15),
      },
      paint: { "text-color": palette.label, ...halo },
    },
    {
      id: "place-town",
      type: "symbol",
      source: SOURCE,
      "source-layer": "place",
      minzoom: 7,
      filter: classIn("town"),
      layout: {
        "text-field": name,
        "text-font": [...MAP_FONTS.regular],
        "text-size": grow(7, 11, 16, 18),
      },
      paint: { "text-color": palette.label, ...halo },
    },
    {
      id: "place-city",
      type: "symbol",
      source: SOURCE,
      "source-layer": "place",
      minzoom: 4,
      filter: classIn("city"),
      layout: {
        "text-field": name,
        "text-font": [...MAP_FONTS.bold],
        "text-size": grow(4, 11, 14, 22),
      },
      paint: { "text-color": palette.label, ...halo },
    },
    {
      id: "place-country",
      type: "symbol",
      source: SOURCE,
      "source-layer": "place",
      maxzoom: 7,
      filter: classIn("country"),
      layout: {
        "text-field": name,
        "text-font": [...MAP_FONTS.bold],
        "text-size": grow(2, 10, 6, 15),
      },
      paint: { "text-color": palette.label, ...halo },
    },
  ];
  return {
    version: 8,
    name: "Rutsa",
    sources: { [SOURCE]: { type: "vector", url: MAP_TILES } },
    glyphs: MAP_GLYPHS,
    layers,
  };
}
