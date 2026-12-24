import type { LayerSpecification, StyleSpecification } from "@maplibre/maplibre-gl-style-spec";
import type { LngLat } from "./map-route.ts";
import { mapStyle, type MapPalette } from "./map-style.ts";

/**
 * The map of a trip as a picture (the PDF of a trip, `view/trip-document.ts`): the area its whole
 * route lies in, drawn by MapLibre into a PNG (`components/map/map-picture.ts`) with the route over
 * it as on the trip's screen. What is drawn and where the camera stands are worked out here, as pure
 * functions; the drawing itself is the phone's.
 */

/**
 * The size of the picture, in dp (the phone draws it at its own density, so it stays sharp on
 * paper), and the space round the route: the shape of the box the page gives it.
 */
export const PICTURE = { width: 600, height: 280, padding: 40 } as const;

/** How close the camera comes at most: a car that did not move, or a few streets. */
export const PICTURE_MAX_ZOOM = 16;

/** The size of the world at zoom 0 in MapLibre, in dp. */
const WORLD = 512;

/**
 * The colours of the route over the map, from `ui/look.ts`: the route's own colour, and the ring
 * that edges its line, rings its end and fills its hollow start (M3b).
 */
export interface PictureColours {
  route: string;
  ring: string;
  pause: string;
}

/** The width of the route's line and of its edge at each side, as on the trip's screen. */
const ROUTE_WIDTH = 5;
const ROUTE_EDGE = 1.5;

/** What is drawn over the map. */
export interface PictureRoute {
  /** One line per segment of a recorded trip, or the line a trip added by hand was marked with. */
  lines: readonly (readonly LngLat[])[];
  /** The pauses of a recorded trip, thin and dashed; none for one added by hand. */
  pauses: readonly (readonly LngLat[])[];
}

/** Where the camera stands: the middle of the picture and its zoom. */
export interface PictureCamera {
  center: LngLat;
  zoom: number;
}

/** A place on MapLibre's square world, 0 to 1 from the west and from the north (Web Mercator). */
function project([lon, lat]: LngLat): readonly [number, number] {
  const sin = Math.sin((lat * Math.PI) / 180);
  return [(lon + 180) / 360, 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)];
}

function unproject([x, y]: readonly [number, number]): LngLat {
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
  return [x * 360 - 180, lat];
}

/**
 * The camera that shows the whole route with `size.padding` round it; `null` without a position.
 * A route of one place (a car that did not move) is shown at `PICTURE_MAX_ZOOM`.
 */
export function pictureCamera(
  lines: readonly (readonly LngLat[])[],
  size: { width: number; height: number; padding: number } = PICTURE,
): PictureCamera | null {
  const all = lines.flat().map(project);
  if (all.length === 0) return null;
  const xs = all.map(([x]) => x);
  const ys = all.map(([, y]) => y);
  const west = Math.min(...xs);
  const east = Math.max(...xs);
  const north = Math.min(...ys);
  const south = Math.max(...ys);
  const room = {
    width: Math.max(1, size.width - 2 * size.padding),
    height: Math.max(1, size.height - 2 * size.padding),
  };
  const fit = Math.min(
    east > west ? room.width / ((east - west) * WORLD) : Infinity,
    south > north ? room.height / ((south - north) * WORLD) : Infinity,
  );
  const zoom = Number.isFinite(fit)
    ? Math.min(PICTURE_MAX_ZOOM, Math.max(0, Math.log2(fit)))
    : PICTURE_MAX_ZOOM;
  return { center: unproject([(west + east) / 2, (north + south) / 2]), zoom };
}

/** Lines as a GeoJSON source, each of two positions at least. */
function lineSource(lines: readonly (readonly LngLat[])[]) {
  return {
    type: "geojson" as const,
    data: {
      type: "FeatureCollection" as const,
      features: lines
        .filter((line) => line.length >= 2)
        .map((line) => ({
          type: "Feature" as const,
          properties: {},
          geometry: { type: "LineString" as const, coordinates: line.map(([x, y]) => [x, y]) },
        })),
    },
  };
}

/**
 * The style of the picture: Rutsa's map in `palette`, and over it the route as on the trip's screen
 * (`components/map/RutsaMap.tsx`): the pauses thin and dashed, the segments in the route's colour
 * with an edge of the ring's, the start a hollow ring of the route's colour and the end a dot of it
 * in a ring. The sizes are those of the trip's screen.
 */
export function pictureStyle(
  palette: MapPalette,
  route: PictureRoute,
  colours: PictureColours,
): StyleSpecification {
  const base = mapStyle(palette);
  const drawn = route.lines.filter((line) => line.length > 0);
  const first = drawn[0]?.[0];
  const lastLine = drawn[drawn.length - 1];
  const last = lastLine?.[lastLine.length - 1];
  const ends =
    first === undefined || last === undefined
      ? []
      : [
          { at: first, end: "start" },
          { at: last, end: "end" },
        ].map(({ at, end }) => ({
          type: "Feature" as const,
          properties: { end },
          geometry: { type: "Point" as const, coordinates: [at[0], at[1]] },
        }));
  const layers: LayerSpecification[] = [
    {
      id: "trip-pauses",
      type: "line",
      source: "trip-pauses",
      layout: { "line-cap": "round" },
      paint: { "line-color": colours.pause, "line-width": 2, "line-dasharray": [2, 2] },
    },
    {
      id: "trip-route-edge",
      type: "line",
      source: "trip-route",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": colours.ring, "line-width": ROUTE_WIDTH + 2 * ROUTE_EDGE },
    },
    {
      id: "trip-route",
      type: "line",
      source: "trip-route",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": colours.route, "line-width": ROUTE_WIDTH },
    },
    {
      id: "trip-ends",
      type: "circle",
      source: "trip-ends",
      paint: {
        "circle-radius": 6,
        "circle-color": ["match", ["get", "end"], "start", colours.ring, colours.route],
        "circle-stroke-width": 2.5,
        "circle-stroke-color": ["match", ["get", "end"], "start", colours.route, colours.ring],
      },
    },
  ];
  return {
    ...base,
    sources: {
      ...base.sources,
      "trip-pauses": lineSource(route.pauses),
      "trip-route": lineSource(route.lines),
      "trip-ends": { type: "geojson", data: { type: "FeatureCollection", features: ends } },
    },
    layers: [...base.layers, ...layers],
  };
}

/**
 * The picture as the page may hold it: a PNG in a `data:` address and nothing else (no address to
 * load, no character that ends the attribute), with the line breaks iOS puts in its base64 taken
 * out; `null` for anything else.
 */
export function pictureSrc(data: string | null): string | null {
  if (data === null) return null;
  const match = /^data:image\/png;base64,([A-Za-z0-9+/=\s]+)$/.exec(data);
  if (match === null) return null;
  const body = match[1]!.replace(/\s+/g, "");
  return body === "" ? null : `data:image/png;base64,${body}`;
}
