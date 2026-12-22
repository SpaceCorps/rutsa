import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import type { Trip } from "../../core/types.ts";

// What the permissions screen does once the phone can record. The actions are recorded, not run:
// what each one does to the trip is tested in `core/recording.test.ts`.
const calls = vi.hoisted(() => ({
  done: [] as string[],
  active: null as Pick<Trip, "id" | "state"> | null,
  ensured: { kind: "restarted" } as { kind: string; reason?: string },
}));
vi.mock("../../native/actions.ts", () => {
  class CannotRecord extends Error {
    constructor(readonly reason: string) {
      super(reason);
    }
  }
  return {
    CannotRecord,
    startTrip: async () => calls.done.push("start"),
    resumeTrip: async (id: string) => calls.done.push(`resume ${id}`),
    restartTrip: async (id: string) => calls.done.push(`restart_trip ${id}`),
    ensureRecording: async (options: { force?: boolean }) => {
      calls.done.push(`ensure force=${options.force === true}`);
      return calls.ensured;
    },
  };
});
vi.mock("../../native/store.ts", () => ({
  getStore: async () => ({ activeTrip: async () => calls.active }),
}));

const { carryOut } = await import("./carry-out.ts");
const { CannotRecord } = await import("../../native/actions.ts");

beforeEach(() => {
  calls.done = [];
  calls.active = null;
  calls.ensured = { kind: "restarted" };
});

describe("the confirmed Restart, after the permissions (issue #5)", () => {
  test("starts the open trip again from now, whether it was recording or paused", async () => {
    for (const state of ["recording", "paused"] as const) {
      calls.done = [];
      calls.active = { id: "t1", state };
      await carryOut("restart_trip");
      expect(calls.done).toEqual(["restart_trip t1"]);
    }
  });

  test("a trip stopped meanwhile is left as it is", async () => {
    await carryOut("restart_trip");
    expect(calls.done).toEqual([]);
  });
});

describe("the other ways on", () => {
  test("the warning's Restart starts the recording again and keeps the trip", async () => {
    calls.active = { id: "t1", state: "recording" };
    await carryOut("restart");
    expect(calls.done).toEqual(["ensure force=true"]);
  });

  test("the warning's Restart on a phone that still cannot record says why", async () => {
    calls.ensured = { kind: "blocked", reason: "services_off" };
    await expect(carryOut("restart")).rejects.toBeInstanceOf(CannotRecord);
  });

  test("Resume goes on with the paused trip only", async () => {
    calls.active = { id: "t1", state: "paused" };
    await carryOut("resume");
    calls.active = { id: "t1", state: "recording" };
    await carryOut("resume");
    expect(calls.done).toEqual(["resume t1"]);
  });

  test("Start starts a trip, and Show my location starts nothing", async () => {
    await carryOut("start");
    await carryOut("locate");
    expect(calls.done).toEqual(["start"]);
  });
});
