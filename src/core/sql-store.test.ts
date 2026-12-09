import { beforeEach, describe, expect, test } from "vite-plus/test";
import { memoryDb } from "../test-support/memory-db.ts";
import { DetailsTooLong } from "./details.ts";
import {
  TripAlreadyActive,
  TripNotFound,
  TripStateError,
  type TripRepository,
} from "./repository.ts";
import { migrate } from "./schema.ts";
import type { SqlDb } from "./sql.ts";
import { createSqlStore } from "./sql-store.ts";
import type { NewFix, Trip } from "./types.ts";

const T0 = Date.parse("2026-11-18T09:00:00Z");
const MIN = 60_000;

/** About 0.00001 degrees of latitude are 1.11 m. */
const north = (metres: number) => 59 + metres / 111_195;

/** `n` fixes `everyMs` apart from `T0 + fromMs`, moving north at `mps` from `startM` metres. */
function drive(n: number, everyMs: number, mps: number, fromMs = 0, startM = 0): NewFix[] {
  return Array.from({ length: n }, (_, i) => ({
    t: T0 + fromMs + i * everyMs,
    lat: north(startM + (i * everyMs * mps) / 1000),
    lon: 18,
    accuracyM: 5,
    speedMps: mps,
  }));
}

let db: SqlDb;
let store: TripRepository;

beforeEach(async () => {
  db = memoryDb();
  await migrate(db);
  let next = 0;
  store = createSqlStore(db, { newId: () => `t${(next += 1)}` });
});

describe("starting and recording", () => {
  test("a started trip is the active one, recording in segment 1", async () => {
    const trip = await store.startTrip(T0);
    expect(trip).toEqual({
      id: "t1",
      state: "recording",
      source: "recorded",
      startedAt: T0,
      endedAt: null,
      distanceM: null,
      segment: 1,
      segmentStartedAt: T0,
      name: null,
      from: null,
      to: null,
      note: null,
      number: 1,
      openGaps: 0,
    });
    expect(await store.activeTrip()).toEqual(trip);
  });

  test("a second trip cannot start while one is recording or paused", async () => {
    const first = await store.startTrip(T0);
    await expect(store.startTrip(T0 + MIN)).rejects.toThrow(TripAlreadyActive);
    await store.pauseTrip(first.id, T0 + MIN);
    await expect(store.startTrip(T0 + 2 * MIN)).rejects.toThrow(TripAlreadyActive);
  });

  test("fixes are stored numbered 1, 2, 3 ..., and the next delivery goes on from there", async () => {
    const trip = await store.startTrip(T0);
    expect(await store.appendFixes(trip.id, drive(3, 5000, 10))).toBe(3);
    expect(await store.appendFixes(trip.id, drive(3, 5000, 10, 15_000, 150))).toBe(3);
    const points = await store.points(trip.id);
    expect(points.map((p) => p.seq)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(points.every((p) => p.segment === 1 && p.tripId === trip.id)).toBe(true);
  });

  test("the thinning is applied: a fix every second keeps about every second one", async () => {
    const trip = await store.startTrip(T0);
    expect(await store.appendFixes(trip.id, drive(60, 1000, 14))).toBe(30);
  });

  test("a trip that is paused, ended or gone takes no fixes, and that is no error", async () => {
    const trip = await store.startTrip(T0);
    await store.pauseTrip(trip.id, T0 + MIN);
    expect(await store.appendFixes(trip.id, drive(3, 5000, 10))).toBe(0);
    await store.stopTrip(trip.id, T0 + 2 * MIN);
    expect(await store.appendFixes(trip.id, drive(3, 5000, 10))).toBe(0);
    expect(await store.appendFixes("nobody", drive(3, 5000, 10))).toBe(0);
    expect(await store.points(trip.id)).toEqual([]);
  });
});

describe("pause, resume and the distance", () => {
  test("after Resume the fixes go into segment 2, numbered on from segment 1", async () => {
    const trip = await store.startTrip(T0);
    await store.appendFixes(trip.id, drive(2, 5000, 10));
    expect((await store.pauseTrip(trip.id, T0 + MIN)).state).toBe("paused");
    const resumed = await store.resumeTrip(trip.id, T0 + 2 * MIN);
    expect(resumed).toMatchObject({ state: "recording", segment: 2 });
    await store.appendFixes(trip.id, drive(2, 5000, 10, 2 * MIN, 500));
    const points = await store.points(trip.id);
    expect(points.map((p) => [p.seq, p.segment])).toEqual([
      [1, 1],
      [2, 1],
      [3, 2],
      [4, 2],
    ]);
  });

  test("Stop computes the distance of the route", async () => {
    const trip = await store.startTrip(T0);
    // 100 s north at 10 m/s, a fix every 5 s: 1,000 m.
    await store.appendFixes(trip.id, drive(21, 5000, 10));
    const ended = await store.stopTrip(trip.id, T0 + 2 * MIN);
    expect(ended).toMatchObject({ state: "ended", endedAt: T0 + 2 * MIN });
    expect(ended.distanceM).toBeCloseTo(1000, 0);
    expect(await store.activeTrip()).toBeNull();
  });

  test("a pause adds no straight line: 1 km, pause, 4 km away, 1 km more is 2 km", async () => {
    const trip = await store.startTrip(T0);
    await store.appendFixes(trip.id, drive(21, 5000, 10));
    await store.pauseTrip(trip.id, T0 + 2 * MIN);
    await store.resumeTrip(trip.id, T0 + 5 * MIN);
    await store.appendFixes(trip.id, drive(21, 5000, 10, 5 * MIN, 5000));
    const ended = await store.stopTrip(trip.id, T0 + 7 * MIN);
    expect(ended.distanceM).toBeCloseTo(2000, 0);
  });

  test("each segment starts at Start or at its Resume", async () => {
    const trip = await store.startTrip(T0);
    expect(trip.segmentStartedAt).toBe(T0);
    await store.pauseTrip(trip.id, T0 + MIN);
    expect((await store.resumeTrip(trip.id, T0 + 5 * MIN)).segmentStartedAt).toBe(T0 + 5 * MIN);
    await store.pauseTrip(trip.id, T0 + 6 * MIN);
    // A clock set back during the pause: the segment does not start before the one before it.
    expect((await store.resumeTrip(trip.id, T0 + 2 * MIN)).segmentStartedAt).toBe(T0 + 5 * MIN);
    expect((await store.getTrip(trip.id))?.segmentStartedAt).toBe(T0 + 5 * MIN);
  });

  test("after Resume a position taken during the pause is not stored, one just before Resume is", async () => {
    const trip = await store.startTrip(T0);
    await store.appendFixes(trip.id, drive(2, 5000, 10));
    await store.pauseTrip(trip.id, T0 + MIN);
    await store.resumeTrip(trip.id, T0 + 5 * MIN);
    const duringPause = { t: T0 + 2 * MIN, lat: north(100), lon: 18, accuracyM: 5, speedMps: null };
    const justBefore = {
      t: T0 + 5 * MIN - 5000,
      lat: north(4000),
      lon: 18,
      accuracyM: 5,
      speedMps: null,
    };
    expect(await store.appendFixes(trip.id, [duringPause, justBefore])).toBe(1);
    const points = await store.points(trip.id);
    expect(points.filter((p) => p.segment === 2).map((p) => p.t)).toEqual([justBefore.t]);
  });

  test("the cached position of the pause, handed over first after Resume, adds nothing: 2 km, not 6", async () => {
    const trip = await store.startTrip(T0);
    // 1 km north, then a pause at the 1 km mark while the car goes on to the 5 km mark.
    await store.appendFixes(trip.id, drive(21, 5000, 10));
    await store.pauseTrip(trip.id, T0 + 2 * MIN);
    await store.resumeTrip(trip.id, T0 + 5 * MIN);
    const cached = { t: T0 + 2 * MIN, lat: north(1000), lon: 18, accuracyM: 5, speedMps: null };
    await store.appendFixes(trip.id, [cached, ...drive(21, 5000, 10, 5 * MIN, 5000)]);
    const ended = await store.stopTrip(trip.id, T0 + 7 * MIN);
    expect(ended.distanceM).toBeCloseTo(2000, 0);
  });

  test("a trip with no fixes ends with 0 m", async () => {
    const trip = await store.startTrip(T0);
    expect((await store.stopTrip(trip.id, T0 + MIN)).distanceM).toBe(0);
  });

  test("a paused trip can be stopped; an ended one cannot be stopped, paused or resumed", async () => {
    const trip = await store.startTrip(T0);
    await store.pauseTrip(trip.id, T0 + MIN);
    expect((await store.stopTrip(trip.id, T0 + 2 * MIN)).state).toBe("ended");
    await expect(store.stopTrip(trip.id, T0 + 3 * MIN)).rejects.toThrow(TripStateError);
    await expect(store.pauseTrip(trip.id, T0 + 3 * MIN)).rejects.toThrow(TripStateError);
    await expect(store.resumeTrip(trip.id, T0 + 3 * MIN)).rejects.toThrow(TripStateError);
  });

  test("a recording trip cannot be resumed, nor a paused one paused", async () => {
    const trip = await store.startTrip(T0);
    await expect(store.resumeTrip(trip.id, T0 + MIN)).rejects.toThrow(TripStateError);
    await store.pauseTrip(trip.id, T0 + MIN);
    await expect(store.pauseTrip(trip.id, T0 + 2 * MIN)).rejects.toThrow(TripStateError);
  });

  test("an action on a trip that does not exist is refused as not found", async () => {
    await expect(store.pauseTrip("nobody", T0)).rejects.toThrow(TripNotFound);
    await expect(store.resumeTrip("nobody", T0)).rejects.toThrow(TripNotFound);
    await expect(store.stopTrip("nobody", T0)).rejects.toThrow(TripNotFound);
  });

  test("a clock set back during the trip does not put the end before the start", async () => {
    const trip = await store.startTrip(T0);
    expect((await store.stopTrip(trip.id, T0 - MIN)).endedAt).toBe(T0);
  });

  test("after Stop a new trip can start", async () => {
    const first = await store.startTrip(T0);
    await store.stopTrip(first.id, T0 + MIN);
    const second = await store.startTrip(T0 + 2 * MIN);
    expect(second.id).toBe("t2");
  });
});

describe("restart", () => {
  test("the open trip starts again from now: its positions and segments gone, segment 1", async () => {
    const trip = await store.startTrip(T0);
    await store.appendFixes(trip.id, drive(21, 5000, 10));
    await store.pauseTrip(trip.id, T0 + 2 * MIN);
    await store.resumeTrip(trip.id, T0 + 3 * MIN);
    const restarted = await store.restartTrip(trip.id, T0 + 10 * MIN);
    expect(restarted).toMatchObject({
      id: trip.id,
      state: "recording",
      startedAt: T0 + 10 * MIN,
      segment: 1,
      segmentStartedAt: T0 + 10 * MIN,
      number: trip.number,
    });
    expect(await store.points(trip.id)).toEqual([]);
    // It records on as a new trip would: 1 km from the restart, nothing from before.
    await store.appendFixes(trip.id, drive(21, 5000, 10, 10 * MIN));
    const ended = await store.stopTrip(trip.id, T0 + 12 * MIN);
    expect(ended.distanceM).toBeCloseTo(1000, 0);
    expect((await store.progress(trip.id))?.closedMs).toBe(2 * MIN);
  });

  test("it keeps its number and its details; the next trip takes the next number", async () => {
    const trip = await store.startTrip(T0);
    await store.updateDetails(trip.id, { name: null, from: "Office", to: null, note: "x" });
    const restarted = await store.restartTrip(trip.id, T0 + MIN);
    expect(restarted).toMatchObject({ number: 1, from: "Office", note: "x" });
    await store.stopTrip(trip.id, T0 + 2 * MIN);
    expect((await store.startTrip(T0 + 3 * MIN)).number).toBe(2);
  });

  test("a paused trip records again after Restart; an ended one cannot be restarted", async () => {
    const trip = await store.startTrip(T0);
    await store.pauseTrip(trip.id, T0 + MIN);
    expect((await store.restartTrip(trip.id, T0 + 2 * MIN)).state).toBe("recording");
    await store.stopTrip(trip.id, T0 + 3 * MIN);
    await expect(store.restartTrip(trip.id, T0 + 4 * MIN)).rejects.toThrow(TripStateError);
    await expect(store.restartTrip("nobody", T0)).rejects.toThrow(TripNotFound);
  });
});

describe("the count while a trip records", () => {
  test("the km so far are the km Stop then stores, also across a pause", async () => {
    const trip = await store.startTrip(T0);
    await store.appendFixes(trip.id, drive(21, 5000, 10));
    expect((await store.progress(trip.id))?.distanceM).toBeCloseTo(1000, 0);
    await store.pauseTrip(trip.id, T0 + 2 * MIN);
    await store.resumeTrip(trip.id, T0 + 5 * MIN);
    await store.appendFixes(trip.id, drive(21, 5000, 10, 5 * MIN, 5000));
    const soFar = await store.progress(trip.id);
    const ended = await store.stopTrip(trip.id, T0 + 7 * MIN);
    expect(soFar?.distanceM).toBeCloseTo(2000, 0);
    expect(soFar?.distanceM).toBe(ended.distanceM);
  });

  test("the newest position is that of the current segment: none right after Resume", async () => {
    const trip = await store.startTrip(T0);
    expect(await store.progress(trip.id)).toEqual({
      state: "recording",
      closedMs: 0,
      distanceM: 0,
      points: 0,
      dropped: 0,
      lastFixAt: null,
      signal: null,
    });
    await store.appendFixes(trip.id, drive(3, 5000, 10));
    expect((await store.progress(trip.id))?.lastFixAt).toBe(T0 + 10_000);
    await store.pauseTrip(trip.id, T0 + MIN);
    await store.resumeTrip(trip.id, T0 + 2 * MIN);
    expect(await store.progress(trip.id)).toMatchObject({ points: 3, lastFixAt: null });
  });

  test("positions that are all too imprecise give 0 km and say why", async () => {
    const trip = await store.startTrip(T0);
    const weak = drive(8, 5000, 10).map((f) => ({ ...f, accuracyM: 300 }));
    await store.appendFixes(trip.id, weak);
    expect(await store.progress(trip.id)).toMatchObject({
      distanceM: 0,
      signal: { kind: "weak", accuracyM: 300 },
    });
  });

  test("the time of a trip leaves its pauses out: each Pause ends a segment, Stop the last", async () => {
    const trip = await store.startTrip(T0);
    expect((await store.progress(trip.id))?.closedMs).toBe(0);
    // 10 min recording, 20 min paused, 5 min recording.
    await store.pauseTrip(trip.id, T0 + 10 * MIN);
    expect((await store.progress(trip.id))?.closedMs).toBe(10 * MIN);
    await store.resumeTrip(trip.id, T0 + 30 * MIN);
    expect((await store.progress(trip.id))?.closedMs).toBe(10 * MIN);
    await store.stopTrip(trip.id, T0 + 35 * MIN);
    expect((await store.progress(trip.id))?.closedMs).toBe(15 * MIN);
  });

  test("Stop from a pause keeps the end the Pause gave the segment", async () => {
    const trip = await store.startTrip(T0);
    await store.pauseTrip(trip.id, T0 + 10 * MIN);
    await store.stopTrip(trip.id, T0 + 50 * MIN);
    expect((await store.progress(trip.id))?.closedMs).toBe(10 * MIN);
  });

  test("a clock set back at Pause does not end a segment before its start", async () => {
    const trip = await store.startTrip(T0);
    await store.pauseTrip(trip.id, T0 - MIN);
    expect((await store.progress(trip.id))?.closedMs).toBe(0);
  });

  test("no trip with this id has no count", async () => {
    expect(await store.progress("nobody")).toBeNull();
  });
});

describe("the details typed at Stop", () => {
  test("are stored with the end of the trip, trimmed", async () => {
    const trip = await store.startTrip(T0);
    await store.appendFixes(trip.id, drive(21, 5000, 10));
    const ended = await store.stopTrip(trip.id, T0 + 2 * MIN, {
      name: " Meeting with the customer ",
      from: "Stockholm",
      to: "Uppsala ",
      note: "",
    });
    expect(ended).toMatchObject({
      state: "ended",
      name: "Meeting with the customer",
      from: "Stockholm",
      to: "Uppsala",
      note: null,
    });
    expect(ended.distanceM).toBeCloseTo(1000, 0);
    expect(await store.getTrip(trip.id)).toEqual(ended);
  });

  test("Stop without details leaves the trip without them, as before", async () => {
    const trip = await store.startTrip(T0);
    const ended = await store.stopTrip(trip.id, T0 + MIN);
    expect(ended).toMatchObject({ name: null, from: null, to: null, note: null });
  });

  test("a detail that is too long stops nothing: the trip goes on recording", async () => {
    const trip = await store.startTrip(T0);
    await expect(store.stopTrip(trip.id, T0 + MIN, { name: "x".repeat(101) })).rejects.toThrow(
      DetailsTooLong,
    );
    expect(await store.activeTrip()).toMatchObject({ id: trip.id, state: "recording" });
  });

  test("a paused trip is stopped with its details too", async () => {
    const trip = await store.startTrip(T0);
    await store.pauseTrip(trip.id, T0 + MIN);
    const ended = await store.stopTrip(trip.id, T0 + 2 * MIN, { name: "Lunch run" });
    expect(ended).toMatchObject({ state: "ended", name: "Lunch run" });
  });
});

describe("the details changed on the trip's screen", () => {
  test("replace all four at once, trimmed; an empty field is cleared; nothing else changes", async () => {
    const trip = await store.startTrip(T0);
    await store.appendFixes(trip.id, drive(21, 5000, 10));
    const ended = await store.stopTrip(trip.id, T0 + 2 * MIN, {
      name: "Meeting",
      from: "Stockholm",
      note: "Samples",
    });
    const changed = await store.updateDetails(trip.id, {
      name: " Customer visit ",
      from: "",
      to: "Uppsala",
      note: "  ",
    });
    expect(changed).toEqual({
      ...ended,
      name: "Customer visit",
      from: null,
      to: "Uppsala",
      note: null,
    });
    expect(await store.getTrip(trip.id)).toEqual(changed);
  });

  test("a trip added by hand takes them too", async () => {
    const trip = await store.addManualTrip({
      startedAt: T0,
      endedAt: T0 + 30 * MIN,
      distanceM: 12_400,
      from: "Office",
    });
    const changed = await store.updateDetails(trip.id, { name: "Client", from: "Office" });
    expect(changed).toMatchObject({ name: "Client", from: "Office", to: null, distanceM: 12_400 });
  });

  test("a detail that is too long changes nothing", async () => {
    const trip = await store.startTrip(T0);
    const ended = await store.stopTrip(trip.id, T0 + MIN, { name: "Meeting" });
    await expect(
      store.updateDetails(trip.id, { name: "Lunch", note: "x".repeat(1001) }),
    ).rejects.toThrow(DetailsTooLong);
    expect(await store.getTrip(trip.id)).toEqual(ended);
  });

  test("the open trip takes them while it records and while it is paused; it goes on", async () => {
    const trip = await store.startTrip(T0);
    const named = await store.updateDetails(trip.id, { name: "Customer" });
    expect(named).toMatchObject({ state: "recording", name: "Customer", number: null });
    await store.pauseTrip(trip.id, T0 + MIN);
    const paused = await store.updateDetails(trip.id, { name: "Customer", note: "Samples" });
    expect(paused).toMatchObject({ state: "paused", note: "Samples" });
    await store.resumeTrip(trip.id, T0 + 2 * MIN);
    expect(await store.stopTrip(trip.id, T0 + 3 * MIN)).toMatchObject({
      state: "ended",
      name: "Customer",
      note: "Samples",
    });
  });

  test("a trip that is not there is refused", async () => {
    await expect(store.updateDetails("nobody", { name: "x" })).rejects.toThrow(TripNotFound);
  });
});

describe("the number of a trip", () => {
  test("1 for the first, one more for each new trip, recorded or added by hand", async () => {
    const first = await store.startTrip(T0);
    await store.stopTrip(first.id, T0 + MIN);
    const manual = await store.addManualTrip({
      startedAt: T0 - 60 * MIN,
      endedAt: T0 - 30 * MIN,
      distanceM: 1000,
    });
    const third = await store.startTrip(T0 + 10 * MIN);
    expect([first.number, manual.number, third.number]).toEqual([1, 2, 3]);
  });

  /** Three untitled trips, one after another, numbered 1, 2, 3. */
  async function threeUntitled(): Promise<Trip[]> {
    const trips: Trip[] = [];
    for (let i = 0; i < 3; i += 1) {
      const trip = await store.startTrip(T0 + i * 10 * MIN);
      trips.push(await store.stopTrip(trip.id, T0 + i * 10 * MIN + MIN));
    }
    return trips;
  }

  test("a trip named at Stop has none, and the next untitled one counts on without a gap", async () => {
    await threeUntitled();
    const named = await store.startTrip(T0 + 40 * MIN);
    expect((await store.stopTrip(named.id, T0 + 41 * MIN, { name: "Meeting" })).number).toBeNull();
    const next = await store.startTrip(T0 + 50 * MIN);
    expect(next.number).toBe(4);
  });

  test("a trip that gets a name gives its number up: the next untitled one takes it", async () => {
    const [, , third] = await threeUntitled();
    const renamed = await store.updateDetails(third?.id ?? "", { name: "Customer" });
    expect(renamed.number).toBeNull();
    expect((await store.startTrip(T0 + 50 * MIN)).number).toBe(3);
  });

  test("a trip whose name is cleared gets the next number", async () => {
    const [first] = await threeUntitled();
    await store.updateDetails(first?.id ?? "", { name: "Customer" });
    expect((await store.updateDetails(first?.id ?? "", { name: " " })).number).toBe(4);
  });

  test("other details keep the number", async () => {
    const [first] = await threeUntitled();
    const changed = await store.updateDetails(first?.id ?? "", { from: "Office", note: "x" });
    expect(changed.number).toBe(1);
  });

  test("the others keep theirs when one is deleted or named", async () => {
    const [first, second, third] = await threeUntitled();
    await store.deleteTrip(first?.id ?? "");
    await store.updateDetails(second?.id ?? "", { name: "Customer" });
    expect((await store.getTrip(third?.id ?? ""))?.number).toBe(3);
  });
});

describe("the positions left out of the distance", () => {
  test("are counted next to the stored ones", async () => {
    const trip = await store.startTrip(T0);
    const fixes = drive(21, 5000, 10);
    // One position far off the line: the speed it would need is impossible.
    const jump = fixes[10];
    if (jump) fixes[10] = { ...jump, lat: jump.lat + 0.05 };
    await store.appendFixes(trip.id, fixes);
    await store.stopTrip(trip.id, T0 + 2 * MIN);
    const count = await store.progress(trip.id);
    expect(count?.points).toBe(21);
    expect(count?.dropped).toBe(1);
  });
});

describe("trips added by hand", () => {
  test("a name is kept, and a named trip has no number; an untitled one has the next", async () => {
    const named = await store.addManualTrip({
      startedAt: T0,
      endedAt: T0 + 30 * MIN,
      distanceM: 1000,
      name: " Client ",
    });
    expect(named).toMatchObject({ name: "Client", number: null });
    const untitled = await store.addManualTrip({
      startedAt: T0 + 60 * MIN,
      endedAt: T0 + 90 * MIN,
      distanceM: 1000,
    });
    expect(untitled).toMatchObject({ name: null, number: 1 });
  });

  test("a text that is too long is refused and nothing is stored", async () => {
    await expect(
      store.addManualTrip({
        startedAt: T0,
        endedAt: T0 + MIN,
        distanceM: 1000,
        from: "x".repeat(201),
      }),
    ).rejects.toThrow(DetailsTooLong);
    expect(await store.listTrips()).toEqual([]);
  });

  test("are ended, manual, with the typed distance and texts", async () => {
    const trip = await store.addManualTrip({
      startedAt: T0,
      endedAt: T0 + 30 * MIN,
      distanceM: 12_400,
      from: "  Office ",
      to: "Customer AB",
      note: "",
    });
    expect(trip).toMatchObject({
      state: "ended",
      source: "manual",
      startedAt: T0,
      endedAt: T0 + 30 * MIN,
      distanceM: 12_400,
      from: "Office",
      to: "Customer AB",
      note: null,
      // No segments: it has no positions.
      segmentStartedAt: T0,
    });
    // A trip added by hand does not block recording.
    expect(await store.activeTrip()).toBeNull();
  });

  test("keep the route they were marked with, in order, and drop it with the trip (G4c)", async () => {
    const route = [
      { lat: 59.3326, lon: 18.0649 },
      { lat: 59.3345, lon: 18.0712 },
      { lat: 59.3312, lon: 18.0758 },
    ];
    const trip = await store.addManualTrip({
      startedAt: T0,
      endedAt: T0 + 30 * MIN,
      distanceM: 900,
      route,
    });
    expect(await store.marks(trip.id)).toEqual(route);
    // A trip without one, recorded or added by hand before G4c, has none.
    const typed = await store.addManualTrip({
      startedAt: T0 + 60 * MIN,
      endedAt: T0 + 90 * MIN,
      distanceM: 1000,
    });
    expect(await store.marks(typed.id)).toEqual([]);
    expect(await store.marks("nobody")).toEqual([]);
    await store.deleteTrip(trip.id);
    expect(await store.marks(trip.id)).toEqual([]);
  });

  test("a route of one point, or with a point off the Earth, is refused and nothing is stored", async () => {
    const base = { startedAt: T0, endedAt: T0 + MIN, distanceM: 1000 };
    await expect(
      store.addManualTrip({ ...base, route: [{ lat: 59.33, lon: 18.06 }] }),
    ).rejects.toThrow(RangeError);
    await expect(
      store.addManualTrip({
        ...base,
        route: [
          { lat: 59.33, lon: 18.06 },
          { lat: 95, lon: 18.06 },
        ],
      }),
    ).rejects.toThrow();
    expect(await store.listTrips()).toEqual([]);
  });

  test("an end before the start or a distance below 0 is refused", async () => {
    await expect(
      store.addManualTrip({ startedAt: T0, endedAt: T0 - 1, distanceM: 1 }),
    ).rejects.toThrow(RangeError);
    await expect(
      store.addManualTrip({ startedAt: T0, endedAt: T0, distanceM: -1 }),
    ).rejects.toThrow(RangeError);
    await expect(
      store.addManualTrip({ startedAt: T0, endedAt: T0, distanceM: Number.NaN }),
    ).rejects.toThrow(RangeError);
    expect(await store.listTrips()).toEqual([]);
  });
});

describe("reading and deleting", () => {
  const manual = (startedAt: number) =>
    store.addManualTrip({ startedAt, endedAt: startedAt + MIN, distanceM: 1000 });

  test("the list is newest first and can be limited to a range of starts", async () => {
    await manual(T0);
    await manual(T0 + 60 * MIN);
    await manual(T0 + 120 * MIN);
    expect((await store.listTrips()).map((t) => t.id)).toEqual(["t3", "t2", "t1"]);
    expect(
      (await store.listTrips({ from: T0 + 60 * MIN, to: T0 + 120 * MIN })).map((t) => t.id),
    ).toEqual(["t2"]);
    expect((await store.listTrips({ from: T0 + 61 * MIN })).map((t) => t.id)).toEqual(["t3"]);
  });

  test("a trip that does not exist is null", async () => {
    expect(await store.getTrip("nobody")).toBeNull();
  });

  test("deleting an ended trip deletes its points and segments too", async () => {
    const trip = await store.startTrip(T0);
    await store.appendFixes(trip.id, drive(3, 5000, 10));
    await store.pauseTrip(trip.id, T0 + MIN);
    await store.resumeTrip(trip.id, T0 + 2 * MIN);
    await store.stopTrip(trip.id, T0 + 3 * MIN);
    await store.deleteTrip(trip.id);
    expect(await store.getTrip(trip.id)).toBeNull();
    expect(await db.one("SELECT COUNT(*) AS n FROM point")).toEqual({ n: 0 });
    expect(await db.one("SELECT COUNT(*) AS n FROM segment")).toEqual({ n: 0 });
  });

  test("a trip that records or is paused is not deleted; one that does not exist is not found", async () => {
    const trip = await store.startTrip(T0);
    await expect(store.deleteTrip(trip.id)).rejects.toThrow(TripStateError);
    await store.pauseTrip(trip.id, T0 + MIN);
    await expect(store.deleteTrip(trip.id)).rejects.toThrow(TripStateError);
    await expect(store.deleteTrip("nobody")).rejects.toThrow(TripNotFound);
  });
});

describe("gaps in a recording (G6)", () => {
  const HOUR = 60 * MIN;

  /** A trip that drove 600 m, then the phone ended the app; it is opened an hour later. */
  async function stoppedForAnHour() {
    const trip = await store.startTrip(T0);
    await store.appendFixes(trip.id, drive(13, 5000, 10));
    await store.noteRestart(trip.id, T0 + HOUR);
    return trip;
  }

  test("the first position far from the last before a restart makes a gap the km do not cross", async () => {
    const trip = await stoppedForAnHour();
    // 10 km further on, 600 m more.
    await store.appendFixes(trip.id, drive(13, 5000, 10, HOUR, 10_000));
    const [gap, ...more] = await store.gaps(trip.id);
    expect(more).toEqual([]);
    expect(gap).toMatchObject({ seq: 1, segment: 1, restartedAt: T0 + HOUR, answer: null });
    expect(gap?.before.seq).toBe(13);
    expect(gap?.after.seq).toBe(14);
    expect(gap?.metres).toBeCloseTo(9400, -1);
    expect((await store.activeTrip())?.openGaps).toBe(1);
    expect((await store.progress(trip.id))?.distanceM).toBeCloseTo(1200, -1);
    const ended = await store.stopTrip(trip.id, T0 + HOUR + MIN);
    expect(ended.distanceM).toBeCloseTo(1200, -1);
    expect(ended.openGaps).toBe(1);
  });

  test("Don't count answers it: the trip is no longer marked, the km stay", async () => {
    const trip = await stoppedForAnHour();
    await store.appendFixes(trip.id, drive(13, 5000, 10, HOUR, 10_000));
    await store.stopTrip(trip.id, T0 + HOUR + MIN);
    await store.answerGap(trip.id, 1, "skip");
    expect((await store.gaps(trip.id)).map((g) => g.answer)).toEqual(["skip"]);
    expect(await store.getTrip(trip.id)).toMatchObject({ openGaps: 0 });
    await expect(store.answerGap(trip.id, 2, "skip")).rejects.toThrow(TripNotFound);
  });

  test("a first position near the last one is no gap: the car stood, the km go on as before", async () => {
    const trip = await stoppedForAnHour();
    await store.appendFixes(trip.id, drive(13, 5000, 10, HOUR, 700));
    expect(await store.gaps(trip.id)).toEqual([]);
    expect((await store.activeTrip())?.openGaps).toBe(0);
    // 600 m, 100 m across the restart, 600 m.
    expect((await store.progress(trip.id))?.distanceM).toBeCloseTo(1300, -1);
  });

  test("a position taken before the restart (a cached one) is not stored and decides nothing", async () => {
    const trip = await stoppedForAnHour();
    const cached = { t: T0 + 30 * MIN, lat: north(5000), lon: 18, accuracyM: 20, speedMps: null };
    expect(await store.appendFixes(trip.id, [cached, ...drive(13, 5000, 10, HOUR, 10_000)])).toBe(
      13,
    );
    const [gap] = await store.gaps(trip.id);
    expect(gap?.after.t).toBe(T0 + HOUR);
  });

  test("no gap without a position before the restart in the segment, or after it", async () => {
    const empty = await store.startTrip(T0);
    await store.noteRestart(empty.id, T0 + HOUR);
    await store.appendFixes(empty.id, drive(3, 5000, 10, HOUR, 10_000));
    expect(await store.gaps(empty.id)).toEqual([]);
    await store.stopTrip(empty.id, T0 + 2 * HOUR);

    // Opened at the end and stopped at once: whether the car stood or drove is not known.
    const tail = await store.startTrip(T0 + 3 * HOUR);
    await store.appendFixes(tail.id, drive(3, 5000, 10, 3 * HOUR));
    await store.noteRestart(tail.id, T0 + 5 * HOUR);
    const ended = await store.stopTrip(tail.id, T0 + 5 * HOUR);
    expect(ended.openGaps).toBe(0);
    expect(await store.gaps(tail.id)).toEqual([]);
  });

  test("a restart waiting at Pause is forgotten, and a paused trip notes none", async () => {
    const trip = await stoppedForAnHour();
    await store.pauseTrip(trip.id, T0 + HOUR);
    await store.noteRestart(trip.id, T0 + HOUR + MIN);
    await store.resumeTrip(trip.id, T0 + 2 * HOUR);
    await store.appendFixes(trip.id, drive(3, 5000, 10, 2 * HOUR, 10_000));
    expect(await store.gaps(trip.id)).toEqual([]);
    expect(await db.all("SELECT * FROM recovery")).toEqual([]);
  });

  test("a second restart before any position replaces the first", async () => {
    const trip = await stoppedForAnHour();
    await store.noteRestart(trip.id, T0 + 2 * HOUR);
    await store.appendFixes(trip.id, drive(3, 5000, 10, 2 * HOUR, 10_000));
    const gaps = await store.gaps(trip.id);
    expect(gaps.map((g) => g.restartedAt)).toEqual([T0 + 2 * HOUR]);
  });

  test("Restart of the trip clears its gaps with its positions", async () => {
    const trip = await stoppedForAnHour();
    await store.appendFixes(trip.id, drive(3, 5000, 10, HOUR, 10_000));
    await store.restartTrip(trip.id, T0 + 2 * HOUR);
    expect(await store.gaps(trip.id)).toEqual([]);
    expect((await store.activeTrip())?.openGaps).toBe(0);
  });

  test("a gap goes with its trip", async () => {
    const trip = await stoppedForAnHour();
    await store.appendFixes(trip.id, drive(3, 5000, 10, HOUR, 10_000));
    await store.stopTrip(trip.id, T0 + 2 * HOUR);
    await store.deleteTrip(trip.id);
    expect(await db.all("SELECT * FROM recovery")).toEqual([]);
  });
});

describe("the way marked across a gap (G6b)", () => {
  const HOUR = 60 * MIN;
  /** About 0.00001 degrees of longitude at 59° are 0.57 m. */
  const east = (metres: number) => 18 + metres / (111_195 * Math.cos((59 * Math.PI) / 180));

  /** 600 m, a gap of 9.4 km straight north, 600 m more. */
  async function withGap() {
    const trip = await store.startTrip(T0);
    await store.appendFixes(trip.id, drive(13, 5000, 10));
    await store.noteRestart(trip.id, T0 + HOUR);
    await store.appendFixes(trip.id, drive(13, 5000, 10, HOUR, 10_000));
    return trip;
  }

  test("counts its line in the trip while it records and at Stop, and keeps its points", async () => {
    const trip = await withGap();
    // Through a point 2 km east of the middle of the gap: two sides of 5.1 km.
    const way = [{ lat: north(5300), lon: east(2000) }];
    await store.answerGap(trip.id, 1, "marked", way);
    const [gap] = await store.gaps(trip.id);
    expect(gap?.answer).toBe("marked");
    expect(gap?.way).toEqual(way);
    const side = Math.hypot(4700, 2000);
    expect((await store.progress(trip.id))?.distanceM).toBeCloseTo(1200 + 2 * side, -1);
    expect((await store.activeTrip())?.openGaps).toBe(0);
    const ended = await store.stopTrip(trip.id, T0 + HOUR + MIN);
    expect(ended.distanceM).toBeCloseTo(1200 + 2 * side, -1);
  });

  test("without points on the way it counts the straight line", async () => {
    const trip = await withGap();
    await store.stopTrip(trip.id, T0 + HOUR + MIN);
    await store.answerGap(trip.id, 1, "marked");
    expect((await store.getTrip(trip.id))?.distanceM).toBeCloseTo(1200 + 9400, -1);
  });

  test("an answer after Stop counts the trip again, and Don't count takes the way out again", async () => {
    const trip = await withGap();
    await store.stopTrip(trip.id, T0 + HOUR + MIN);
    expect((await store.getTrip(trip.id))?.distanceM).toBeCloseTo(1200, -1);
    await store.answerGap(trip.id, 1, "marked", [{ lat: north(5300), lon: east(2000) }]);
    expect((await store.getTrip(trip.id))?.distanceM).toBeGreaterThan(11_000);
    await store.answerGap(trip.id, 1, "skip");
    expect((await store.getTrip(trip.id))?.distanceM).toBeCloseTo(1200, -1);
    const [gap] = await store.gaps(trip.id);
    expect(gap).toMatchObject({ answer: "skip", way: [] });
  });

  test("a new way replaces the one before", async () => {
    const trip = await withGap();
    await store.answerGap(trip.id, 1, "marked", [
      { lat: north(3000), lon: east(500) },
      { lat: north(6000), lon: east(500) },
    ]);
    await store.answerGap(trip.id, 1, "marked", [{ lat: north(5000), lon: east(100) }]);
    expect((await store.gaps(trip.id))[0]?.way).toEqual([{ lat: north(5000), lon: east(100) }]);
  });

  test("a way longer than 2,000 km, or a point off the Earth, is refused and nothing changes", async () => {
    const trip = await withGap();
    await expect(store.answerGap(trip.id, 1, "marked", [{ lat: 40, lon: 18 }])).rejects.toThrow(
      RangeError,
    );
    await expect(store.answerGap(trip.id, 1, "marked", [{ lat: 91, lon: 18 }])).rejects.toThrow();
    expect((await store.gaps(trip.id))[0]).toMatchObject({ answer: null, way: [] });
  });

  test("the way goes with its trip, and with Restart of the trip", async () => {
    const trip = await withGap();
    await store.answerGap(trip.id, 1, "marked", [{ lat: north(5000), lon: east(100) }]);
    await store.restartTrip(trip.id, T0 + 2 * HOUR);
    expect(await db.all("SELECT * FROM gap_mark")).toEqual([]);
    const other = await store.stopTrip(trip.id, T0 + 2 * HOUR);
    await store.deleteTrip(other.id);
    const again = await withGap();
    await store.answerGap(again.id, 1, "marked", [{ lat: north(5000), lon: east(100) }]);
    await store.stopTrip(again.id, T0 + 2 * HOUR);
    await store.deleteTrip(again.id);
    expect(await db.all("SELECT * FROM gap_mark")).toEqual([]);
  });
});
