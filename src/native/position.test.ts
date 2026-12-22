import { beforeEach, describe, expect, test, vi } from "vite-plus/test";

/** expo-location's foreground updates, with the callback and the subscription kept for the test. */
const location = vi.hoisted(() => {
  const state = {
    options: null as unknown,
    callback: null as null | ((l: { coords: Record<string, number | null> }) => void),
    removed: 0,
    fail: false,
    resolve: null as null | (() => void),
    later: false,
  };
  return {
    state,
    Accuracy: { High: 4 },
    watchPositionAsync: (options: unknown, callback: typeof state.callback) => {
      state.options = options;
      state.callback = callback;
      const subscription = { remove: () => (state.removed += 1) };
      if (state.fail) return Promise.reject(new Error("location off"));
      if (state.later)
        return new Promise((resolve) => (state.resolve = () => resolve(subscription)));
      return Promise.resolve(subscription);
    },
  };
});
vi.mock("expo-location", () => location);

const { watchPosition, WATCH_OPTIONS } = await import("./position.ts");
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  Object.assign(location.state, {
    options: null,
    callback: null,
    removed: 0,
    fail: false,
    resolve: null,
    later: false,
  });
});

describe("the map's own position updates", () => {
  test("ask for a high accuracy, every few seconds or metres", async () => {
    const stop = watchPosition(() => undefined);
    await settle();
    expect(location.state.options).toEqual({
      accuracy: 4,
      timeInterval: 5000,
      distanceInterval: 10,
      mayShowUserSettingsDialog: false,
    });
    expect(WATCH_OPTIONS.accuracy).toBe(location.Accuracy.High);
    stop();
  });

  test("hand each position on, longitude and latitude, with its radius", async () => {
    const seen: unknown[] = [];
    const stop = watchPosition((p) => seen.push(p));
    await settle();
    location.state.callback?.({ coords: { longitude: 18.07, latitude: 59.33, accuracy: 12 } });
    location.state.callback?.({ coords: { longitude: 18.08, latitude: 59.34, accuracy: null } });
    expect(seen).toEqual([
      { lon: 18.07, lat: 59.33, accuracyM: 12 },
      { lon: 18.08, lat: 59.34, accuracyM: null },
    ]);
    stop();
  });

  test("stop: the subscription is removed and nothing more is handed on", async () => {
    const seen: unknown[] = [];
    const stop = watchPosition((p) => seen.push(p));
    await settle();
    stop();
    expect(location.state.removed).toBe(1);
    location.state.callback?.({ coords: { longitude: 1, latitude: 2, accuracy: 3 } });
    expect(seen).toEqual([]);
  });

  test("a stop before the updates started removes them as soon as they start", async () => {
    location.state.later = true;
    const stop = watchPosition(() => undefined);
    await settle();
    stop();
    expect(location.state.removed).toBe(0);
    location.state.resolve?.();
    await settle();
    expect(location.state.removed).toBe(1);
  });

  test("an error of the system ends the updates without throwing", async () => {
    location.state.fail = true;
    const stop = watchPosition(() => undefined);
    await settle();
    expect(() => stop()).not.toThrow();
  });
});
