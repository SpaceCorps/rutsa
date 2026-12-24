import { describe, expect, test } from "vite-plus/test";
import { clamp, screenPoint, viewFeed, WORLD, type MapFrame, type MapView } from "./map-screen.ts";

const FRAME: MapFrame = { width: 400, height: 800, inset: { top: 100, bottom: 200 } };
const STOCKHOLM: MapView = { center: [18.07, 59.33], zoom: 14, bearing: 0 };
/** The middle of what is seen of the map: under the top inset, over the bottom one. */
const MIDDLE = { x: 200, y: 100 + (800 - 100 - 200) / 2 };

describe("where a place of the map stands on the screen", () => {
  test("the camera's centre in the middle of what the insets leave", () => {
    const p = screenPoint(STOCKHOLM.center, STOCKHOLM, FRAME);
    expect(p.x).toBeCloseTo(MIDDLE.x, 6);
    expect(p.y).toBeCloseTo(MIDDLE.y, 6);
  });

  test("east is to the right and north is up, at the scale of the zoom", () => {
    // At the equator a degree of longitude is 1/360 of the world.
    const view: MapView = { center: [0, 0], zoom: 3, bearing: 0 };
    const east = screenPoint([1, 0], view, FRAME);
    expect(east.x - MIDDLE.x).toBeCloseTo((WORLD * 8) / 360, 6);
    expect(east.y).toBeCloseTo(MIDDLE.y, 6);
    const north = screenPoint([0, 1], view, FRAME);
    expect(north.y).toBeLessThan(MIDDLE.y);
    expect(north.x).toBeCloseTo(MIDDLE.x, 6);
  });

  test("one zoom more, twice as far from the middle", () => {
    const at: readonly [number, number] = [18.08, 59.335];
    const near = screenPoint(at, STOCKHOLM, FRAME);
    const close = screenPoint(at, { ...STOCKHOLM, zoom: 15 }, FRAME);
    expect(close.x - MIDDLE.x).toBeCloseTo(2 * (near.x - MIDDLE.x), 6);
    expect(close.y - MIDDLE.y).toBeCloseTo(2 * (near.y - MIDDLE.y), 6);
  });

  test("turned with the bearing: with east at the top, a place east of the middle is above it", () => {
    const at: readonly [number, number] = [18.08, 59.33];
    const flat = screenPoint(at, STOCKHOLM, FRAME);
    const turned = screenPoint(at, { ...STOCKHOLM, bearing: 90 }, FRAME);
    expect(turned.x).toBeCloseTo(MIDDLE.x, 6);
    expect(MIDDLE.y - turned.y).toBeCloseTo(flat.x - MIDDLE.x, 6);
  });

  test("across the date line the shorter way", () => {
    const view: MapView = { center: [179.9, 0], zoom: 5, bearing: 0 };
    expect(screenPoint([-179.9, 0], view, FRAME).x).toBeGreaterThan(MIDDLE.x);
  });
});

describe("a value kept between two others", () => {
  test("inside, below and above", () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-3, 0, 10)).toBe(0);
    expect(clamp(12, 0, 10)).toBe(10);
  });

  test("the low end when there is no room", () => {
    expect(clamp(5, 12, 8)).toBe(12);
  });
});

describe("the camera handed to what stands over the map", () => {
  test("keeps the last view and tells each listener until it leaves", () => {
    const feed = viewFeed();
    expect(feed.get()).toBeNull();
    const heard: MapView[] = [];
    const leave = feed.subscribe((view) => heard.push(view));
    feed.set(STOCKHOLM);
    expect(feed.get()).toBe(STOCKHOLM);
    leave();
    feed.set({ ...STOCKHOLM, zoom: 10 });
    expect(heard).toEqual([STOCKHOLM]);
    expect(feed.get()?.zoom).toBe(10);
  });
});
