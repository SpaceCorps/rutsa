import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, test } from "vite-plus/test";
import {
  PICTURE,
  PICTURE_MAX_ZOOM,
  pictureCamera,
  pictureSrc,
  pictureStyle,
  type PictureColours,
  type PictureRoute,
} from "./map-picture.ts";
import type { LngLat } from "./map-route.ts";
import { mapStyle, type MapPalette } from "./map-style.ts";

const COLOURS: PictureColours = {
  route: "#ff0000",
  ring: "#ffffff",
  pause: "#888888",
};

// One grey for the whole map: the picture's own colours are those of the route.
const PALETTE = Object.fromEntries(
  [
    "land",
    "urban",
    "park",
    "wood",
    "water",
    "building",
    "aeroway",
    "road",
    "roadMajor",
    "highway",
    "highwayCasing",
    "roadCasing",
    "path",
    "rail",
    "boundary",
    "label",
    "roadLabel",
    "waterLabel",
    "labelHalo",
  ].map((key) => [key, "#cccccc"]),
) as unknown as MapPalette;

/** Where `at` falls in a picture of `size` seen by `camera`, in dp from its top left. */
function inPicture(
  at: LngLat,
  camera: { center: LngLat; zoom: number },
  size: { width: number; height: number } = PICTURE,
): [number, number] {
  const project = ([lon, lat]: LngLat) => {
    const sin = Math.sin((lat * Math.PI) / 180);
    return [(lon + 180) / 360, 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)] as const;
  };
  const scale = 512 * 2 ** camera.zoom;
  const [x, y] = project(at);
  const [cx, cy] = project(camera.center);
  return [size.width / 2 + (x - cx) * scale, size.height / 2 + (y - cy) * scale];
}

const STOCKHOLM_TRIP: LngLat[] = [
  [18.0, 59.3],
  [18.05, 59.32],
  [18.1, 59.33],
];

describe("the camera of a trip's picture", () => {
  test("shows the whole route, with the padding round it on one side at least", () => {
    const camera = pictureCamera([STOCKHOLM_TRIP])!;
    const spots = STOCKHOLM_TRIP.map((at) => inPicture(at, camera));
    for (const [x, y] of spots) {
      expect(x).toBeGreaterThanOrEqual(PICTURE.padding - 0.01);
      expect(x).toBeLessThanOrEqual(PICTURE.width - PICTURE.padding + 0.01);
      expect(y).toBeGreaterThanOrEqual(PICTURE.padding - 0.01);
      expect(y).toBeLessThanOrEqual(PICTURE.height - PICTURE.padding + 0.01);
    }
    // Fitted, not lost in the middle: it reaches the padding across or up and down.
    const xs = spots.map(([x]) => x);
    const ys = spots.map(([, y]) => y);
    const across = Math.max(...xs) - Math.min(...xs);
    const upDown = Math.max(...ys) - Math.min(...ys);
    expect(
      Math.max(
        across / (PICTURE.width - 2 * PICTURE.padding),
        upDown / (PICTURE.height - 2 * PICTURE.padding),
      ),
    ).toBeCloseTo(1, 5);
  });

  test("the middle of the route is the middle of the picture", () => {
    const camera = pictureCamera([STOCKHOLM_TRIP])!;
    const [x0, y0] = inPicture(STOCKHOLM_TRIP[0]!, camera);
    const [x2] = inPicture(STOCKHOLM_TRIP[2]!, camera);
    const ys = STOCKHOLM_TRIP.map((at) => inPicture(at, camera)[1]);
    expect((x0 + x2) / 2).toBeCloseTo(PICTURE.width / 2, 5);
    expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo(PICTURE.height / 2, 5);
    expect(y0).toBeGreaterThan(PICTURE.height / 2);
  });

  test("every segment counts; a car that did not move is seen close; no position, no camera", () => {
    const two = pictureCamera([STOCKHOLM_TRIP.slice(0, 2), [[18.3, 59.4]]])!;
    expect(inPicture([18.3, 59.4], two)[0]).toBeLessThanOrEqual(PICTURE.width - PICTURE.padding);
    expect(
      pictureCamera([
        [
          [18, 59],
          [18, 59],
        ],
      ]),
    ).toEqual({
      center: [expect.closeTo(18, 9), expect.closeTo(59, 9)],
      zoom: PICTURE_MAX_ZOOM,
    });
    expect(pictureCamera([[[18, 59]]])!.zoom).toBe(PICTURE_MAX_ZOOM);
    expect(pictureCamera([])).toBeNull();
    expect(pictureCamera([[]])).toBeNull();
  });

  test("a long trip is seen from far, a short one no closer than the most", () => {
    const long = pictureCamera([
      [
        [11.97, 57.71],
        [18.07, 59.33],
      ],
    ])!;
    expect(long.zoom).toBeGreaterThan(4);
    expect(long.zoom).toBeLessThan(8);
    const short = pictureCamera([
      [
        [18, 59],
        [18.0001, 59],
      ],
    ])!;
    expect(short.zoom).toBe(PICTURE_MAX_ZOOM);
  });
});

describe("the style of a trip's picture", () => {
  const route: PictureRoute = {
    lines: [
      STOCKHOLM_TRIP,
      [[18.2, 59.4]],
      [
        [18.2, 59.4],
        [18.3, 59.41],
      ],
    ],
    pauses: [[STOCKHOLM_TRIP[2]!, [18.2, 59.4]]],
  };

  test("is Rutsa's map with the route over it, and a valid style", () => {
    const style = pictureStyle(PALETTE, route, COLOURS);
    const base = mapStyle(PALETTE);
    expect(validateStyleMin(style)).toEqual([]);
    expect(style.layers.slice(0, base.layers.length)).toEqual(base.layers);
    expect(style.layers.slice(base.layers.length).map((layer) => layer.id)).toEqual([
      "trip-pauses",
      "trip-route-edge",
      "trip-route",
      "trip-ends",
    ]);
    expect(style.sources.openmaptiles).toEqual(base.sources.openmaptiles);
  });

  test("draws each segment of two positions, the pauses, and the start and the end", () => {
    const style = pictureStyle(PALETTE, route, COLOURS);
    const data = (id: string) =>
      (style.sources[id] as { data: { features: { geometry: { coordinates: unknown } }[] } }).data
        .features;
    expect(data("trip-route").map((f) => f.geometry.coordinates)).toEqual([
      STOCKHOLM_TRIP,
      [
        [18.2, 59.4],
        [18.3, 59.41],
      ],
    ]);
    expect(data("trip-pauses")).toHaveLength(1);
    expect(data("trip-ends").map((f) => f.geometry.coordinates)).toEqual([
      [18.0, 59.3],
      [18.3, 59.41],
    ]);
    const json = JSON.stringify(style.layers.slice(-4));
    for (const colour of Object.values(COLOURS)) expect(json).toContain(colour);
    // The line in the route's colour over an edge of the ring's; the start hollow, the end a dot.
    const layer = (id: string) =>
      style.layers.find((l) => l.id === id) as { paint: Record<string, unknown> };
    expect(layer("trip-route-edge").paint["line-color"]).toBe(COLOURS.ring);
    expect(layer("trip-route").paint["line-color"]).toBe(COLOURS.route);
    expect(layer("trip-ends").paint["circle-color"]).toEqual([
      "match",
      ["get", "end"],
      "start",
      COLOURS.ring,
      COLOURS.route,
    ]);
    expect(layer("trip-ends").paint["circle-stroke-color"]).toEqual([
      "match",
      ["get", "end"],
      "start",
      COLOURS.route,
      COLOURS.ring,
    ]);
  });

  test("a route without a position has no ends", () => {
    const style = pictureStyle(PALETTE, { lines: [], pauses: [] }, COLOURS);
    expect(validateStyleMin(style)).toEqual([]);
    expect((style.sources["trip-ends"] as { data: { features: unknown[] } }).data.features).toEqual(
      [],
    );
  });
});

describe("the picture as the page holds it", () => {
  test("a PNG inside the page, its line breaks taken out", () => {
    expect(pictureSrc("data:image/png;base64,iVBO\r\nRw0K\n")).toBe(
      "data:image/png;base64,iVBORw0K",
    );
  });

  test("nothing else", () => {
    for (const data of [
      null,
      "",
      "file:///data/a.png",
      "https://x/a.png",
      "data:image/jpeg;base64,AAAA",
      'data:image/png;base64,AA"><script>',
      "data:image/png;base64,",
    ]) {
      expect(pictureSrc(data), String(data)).toBeNull();
    }
  });
});
