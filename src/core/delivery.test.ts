import { beforeEach, describe, expect, test } from "vite-plus/test";
import { memoryDb } from "../test-support/memory-db.ts";
import { stopWhenNoTrip, storeDelivery } from "./delivery.ts";
import { createSerial } from "./serial.ts";
import type { Position } from "./fix.ts";
import type { TripRepository } from "./repository.ts";
import { migrate } from "./schema.ts";
import { createSqlStore } from "./sql-store.ts";

const T0 = Date.parse("2026-11-20T09:00:00Z");

/** About 0.00001 degrees of latitude are 1.11 m. */
const north = (metres: number) => 59 + metres / 111_195;

/** `n` positions 5 s apart from `T0 + fromMs`, 100 m apart, as expo-location hands them over. */
function positions(n: number, fromMs = 0): Position[] {
  return Array.from({ length: n }, (_, i) => ({
    timestamp: T0 + fromMs + i * 5000,
    coords: { latitude: north(i * 100), longitude: 18, accuracy: 5, speed: 20 },
  }));
}

let store: TripRepository;

beforeEach(async () => {
  const db = memoryDb();
  await migrate(db);
  let next = 0;
  store = createSqlStore(db, { newId: () => `t${(next += 1)}` });
});

describe("a delivery of the location service", () => {
  test("goes to the trip that is recording, and the updates go on", async () => {
    const trip = await store.startTrip(T0);
    expect(await storeDelivery(store, positions(3))).toEqual({ stored: 3, stopUpdates: false });
    expect(await store.points(trip.id)).toHaveLength(3);
  });

  test("a paused trip takes none, and the updates are left to Pause", async () => {
    const trip = await store.startTrip(T0);
    await store.pauseTrip(trip.id, T0 + 1000);
    expect(await storeDelivery(store, positions(3))).toEqual({ stored: 0, stopUpdates: false });
    expect(await store.points(trip.id)).toHaveLength(0);
  });

  test("with no active trip nothing is stored and the updates are stopped", async () => {
    expect(await storeDelivery(store, positions(2))).toEqual({ stored: 0, stopUpdates: true });
    const trip = await store.startTrip(T0);
    await store.stopTrip(trip.id, T0 + 1000);
    expect(await storeDelivery(store, positions(2, 2000))).toEqual({
      stored: 0,
      stopUpdates: true,
    });
    expect(await store.points(trip.id)).toHaveLength(0);
  });

  test("an empty delivery changes nothing, with or without a trip", async () => {
    expect(await storeDelivery(store, [])).toEqual({ stored: 0, stopUpdates: false });
    await store.startTrip(T0);
    expect(await storeDelivery(store, [])).toEqual({ stored: 0, stopUpdates: false });
  });

  test("times with a fraction of a millisecond, as CoreLocation gives them, are stored", async () => {
    const trip = await store.startTrip(T0);
    const delivery = positions(10).map((p) => ({ ...p, timestamp: p.timestamp + 0.4567 }));
    expect(await storeDelivery(store, delivery)).toEqual({ stored: 10, stopUpdates: false });
    const points = await store.points(trip.id);
    expect(points.map((p) => p.t)).toEqual(positions(10).map((p) => p.timestamp));
    expect((await store.stopTrip(trip.id, T0 + 60_000)).distanceM).toBeCloseTo(900, 0);
  });

  test("positions that are not valid are dropped and only the others are counted", async () => {
    const trip = await store.startTrip(T0);
    const delivery = positions(3).map((p, i): Position =>
      // CoreLocation says a position is not valid with a negative accuracy; 200° is off the Earth.
      i === 1
        ? { ...p, coords: { ...p.coords, accuracy: -1 } }
        : i === 2
          ? { ...p, coords: { ...p.coords, latitude: 200 } }
          : p,
    );
    expect(await storeDelivery(store, delivery)).toEqual({ stored: 1, stopUpdates: false });
    expect(await store.points(trip.id)).toHaveLength(1);
  });
});

describe("a phone's clock that disagrees with the positions (issue #6)", () => {
  const MIN = 60_000;

  /**
   * A drive of `n` deliveries of one position each, 5 s apart from `T0 + fromMs` (the positions'
   * clock), 100 m apart from `startM` metres north, each handed over 300 ms after it was taken by a
   * phone whose clock is `skewMs` ahead. Answers how many were stored.
   */
  async function driveWith(skewMs: number, n: number, fromMs = 0, startM = 0): Promise<number> {
    let stored = 0;
    for (let i = 0; i < n; i++) {
      const t = T0 + fromMs + i * 5000;
      const position: Position = {
        timestamp: t,
        coords: { latitude: north(startM + i * 100), longitude: 18, accuracy: 5, speed: 20 },
      };
      stored += (await storeDelivery(store, [position], t + skewMs + 300)).stored;
    }
    return stored;
  }

  test("a clock 15 minutes ahead: a 10-minute drive is stored, all but the first deliveries", async () => {
    const trip = await store.startTrip(T0 + 15 * MIN);
    // 120 deliveries; the first two, before the offset is believed, are older than the start.
    expect(await driveWith(15 * MIN, 120)).toBe(118);
    const ended = await store.stopTrip(trip.id, T0 + 25 * MIN);
    expect(ended.distanceM).toBeCloseTo(117 * 100, -1);
  });

  test("a clock 15 minutes behind: the same drive is stored, not refused as in the future", async () => {
    const trip = await store.startTrip(T0 - 15 * MIN);
    expect(await driveWith(-15 * MIN, 120)).toBe(118);
    expect((await store.stopTrip(trip.id, T0 - 5 * MIN)).distanceM).toBeCloseTo(117 * 100, -1);
  });

  test("the age of the last position is in the phone's clock: no warning of an old position", async () => {
    const trip = await store.startTrip(T0 + 15 * MIN);
    await driveWith(15 * MIN, 10);
    const progress = await store.progress(trip.id);
    // The last position was taken at T0 + 45 s, which the phone calls 15 minutes later.
    expect(progress?.lastFixAt).toBe(T0 + 45_000 + 15 * MIN + 300);
  });

  test("one position a day in the future is refused, and the 98 after it are stored", async () => {
    const trip = await store.startTrip(T0);
    expect(await driveWith(0, 1)).toBe(1);
    const future: Position = {
      timestamp: T0 + 24 * 60 * MIN,
      coords: { latitude: north(100), longitude: 18, accuracy: 5, speed: 20 },
    };
    expect((await storeDelivery(store, [future], T0 + 5300)).stored).toBe(0);
    expect(await driveWith(0, 98, 10_000, 200)).toBe(98);
    expect(await store.points(trip.id)).toHaveLength(99);
  });

  test("a cached position from where the trip paused is not stored after Resume, clock right or not", async () => {
    // The second trip on a phone whose clock is now 15 minutes ahead: its first two deliveries come
    // before the offset is believed (100 m each less before the pause).
    for (const [skew, metres] of [
      [0, 1300],
      [15 * MIN, 1100],
    ] as const) {
      const trip = await store.startTrip(T0 + skew);
      await driveWith(skew, 10);
      await store.pauseTrip(trip.id, T0 + skew + 50_000);
      // Half an hour later the trip goes on; the first delivery is the position of the pause.
      await store.resumeTrip(trip.id, T0 + skew + 30 * MIN);
      const cached: Position = {
        timestamp: T0 + 45_000,
        coords: { latitude: north(900), longitude: 18, accuracy: 5, speed: 0 },
      };
      expect((await storeDelivery(store, [cached], T0 + skew + 30 * MIN + 1000)).stored).toBe(0);
      expect(await driveWith(skew, 5, 30 * MIN + 2000, 20_000)).toBe(5);
      const ended = await store.stopTrip(trip.id, T0 + skew + 31 * MIN);
      // 900 m before the pause and 400 m after it; nothing from the pause to where it went on.
      expect(ended.distanceM).toBeCloseTo(metres, -1);
    }
  });

  test("a clock put right during a drive keeps the positions taken before", async () => {
    const trip = await store.startTrip(T0 + 15 * MIN);
    expect(await driveWith(15 * MIN, 60)).toBe(58);
    // The phone sets its clock right; the next deliveries say so (the first two, before the new
    // offset is believed, look 15 minutes ahead and are refused), and the segment keeps its offset.
    expect(await driveWith(0, 60, 300_000, 6000)).toBe(58);
    const ended = await store.stopTrip(trip.id, T0 + 11 * MIN);
    expect(ended.distanceM).toBeCloseTo(117 * 100, -1);
  });
});

describe("the stop of the updates that a delivery without a trip asks for (issue #7)", () => {
  test("in the queue after a Start, it finds the trip and leaves the updates running", async () => {
    const serial = createSerial();
    const steps: string[] = [];
    // The delivery found no trip; a Start was queued before its stop.
    const { stopUpdates } = await storeDelivery(store, positions(1));
    expect(stopUpdates).toBe(true);
    const start = serial(async () => {
      await store.startTrip(T0);
      steps.push("started");
    });
    const stop = serial(() =>
      stopWhenNoTrip(store, async () => {
        steps.push("stopped");
      }),
    );
    await start;
    expect(await stop).toBe(false);
    expect(steps).toEqual(["started"]);
  });

  test("with still no trip, it stops them", async () => {
    let stops = 0;
    expect(
      await stopWhenNoTrip(store, async () => {
        stops += 1;
      }),
    ).toBe(true);
    expect(stops).toBe(1);
  });
});
