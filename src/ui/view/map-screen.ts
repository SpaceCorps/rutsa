import type { LngLat } from "./map-route.ts";

/**
 * Where a place of the map stands on the screen, worked out from where the camera stands (M3b): what
 * lies over a place and takes taps (the card of a dropped pin) is a view of the screen over the map,
 * not one MapLibre draws, since on Android MapLibre draws those once, moves them without a tap and
 * plays no animation in them. Pure functions: the camera comes from the map's events.
 */

/** The size of the world at zoom 0 in MapLibre, in dp. */
export const WORLD = 512;

/** A place on MapLibre's square world, 0 to 1 from the west and from the north (Web Mercator). */
export function worldPoint([lon, lat]: LngLat): readonly [number, number] {
  const sin = Math.sin((lat * Math.PI) / 180);
  return [(lon + 180) / 360, 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)];
}

/** Where the camera stands, as the map says while it moves and when it comes to rest. */
export interface MapView {
  center: LngLat;
  zoom: number;
  /** Degrees clockwise from north that the top of the screen faces. */
  bearing: number;
}

/**
 * The map on the screen: its size, and the space kept at its top and bottom for what lies over it
 * (`RutsaMap`'s `inset`), round which the camera's centre stands in the middle of the rest.
 */
export interface MapFrame {
  width: number;
  height: number;
  inset: { top: number; bottom: number };
}

/** A point of the screen, in dp from the map's top left corner. */
export interface ScreenPoint {
  x: number;
  y: number;
}

/**
 * Where `at` stands on the screen while the camera stands at `view` over `frame`: east to the right
 * and north up when the bearing is 0, turned with the bearing. The map is never tilted (`RutsaMap`).
 */
export function screenPoint(at: LngLat, view: MapView, frame: MapFrame): ScreenPoint {
  const size = WORLD * 2 ** view.zoom;
  const [x, y] = worldPoint(at);
  const [cx, cy] = worldPoint(view.center);
  // Across the date line the shorter way, so a place just over it is not a world away.
  let dx = x - cx;
  if (dx > 0.5) dx -= 1;
  if (dx < -0.5) dx += 1;
  const east = dx * size;
  const south = (y - cy) * size;
  const turn = (view.bearing * Math.PI) / 180;
  const middle = {
    x: frame.width / 2,
    y: frame.inset.top + (frame.height - frame.inset.top - frame.inset.bottom) / 2,
  };
  return {
    x: middle.x + east * Math.cos(turn) + south * Math.sin(turn),
    y: middle.y - east * Math.sin(turn) + south * Math.cos(turn),
  };
}

/** `value` kept between `low` and `high`; `low` when there is no room between them. */
export function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(value, Math.max(low, high)));
}

/**
 * Where the camera stands, handed from the map to what stands over it without drawing the screen
 * again: the map moves many times a second, and only the view over the place follows it.
 */
export interface ViewFeed {
  /** The last view the map said, `null` before its first. */
  get(): MapView | null;
  set(view: MapView): void;
  /** `listener` hears each new view until the returned function is called. */
  subscribe(listener: (view: MapView) => void): () => void;
}

export function viewFeed(): ViewFeed {
  let last: MapView | null = null;
  const listeners = new Set<(view: MapView) => void>();
  return {
    get: () => last,
    set: (view) => {
      last = view;
      for (const listener of listeners) listener(view);
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
