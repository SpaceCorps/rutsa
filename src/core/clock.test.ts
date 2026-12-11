import { describe, expect, test } from "vite-plus/test";
import { CLOCK_AGREE_MS, CLOCK_RIGHT, CLOCK_RUN, observeClock, type ClockOffset } from "./clock.ts";

const T0 = Date.parse("2026-12-11T09:00:00Z");
const MIN = 60_000;

/** Deliveries 5 s apart of one position each, the phone's clock `skewMs` ahead, after a wait. */
function deliver(clock: ClockOffset, n: number, skewMs: number, fromMs = 0, waitMs = 300) {
  let c = clock;
  for (let i = 0; i < n; i++) {
    const t = T0 + fromMs + i * 5000;
    c = observeClock(c, t + skewMs + waitMs, [t]);
  }
  return c;
}

describe("the offset of the phone's clock", () => {
  test("a clock that is right stays right, with the short wait of a delivery", () => {
    expect(deliver(CLOCK_RIGHT, 20, 0)).toBe(CLOCK_RIGHT);
  });

  test(`a clock 15 minutes ahead is believed after ${CLOCK_RUN} deliveries in a row, not before`, () => {
    const before = deliver(CLOCK_RIGHT, CLOCK_RUN - 1, 15 * MIN);
    expect(before.offsetMs).toBe(0);
    const after = deliver(before, 1, 15 * MIN, (CLOCK_RUN - 1) * 5000);
    expect(after).toEqual({ offsetMs: 15 * MIN + 300, run: null });
  });

  test("a clock behind is believed the same way", () => {
    expect(deliver(CLOCK_RIGHT, CLOCK_RUN, -15 * MIN).offsetMs).toBe(-15 * MIN + 300);
  });

  test("the run keeps the shortest wait it saw", () => {
    let c = CLOCK_RIGHT;
    const waits = [4000, 200, 2500];
    waits.forEach((wait, i) => {
      const t = T0 + i * 5000;
      c = observeClock(c, t + 15 * MIN + wait, [t]);
    });
    expect(c.offsetMs).toBe(15 * MIN + 200);
  });

  test("one cached position from half an hour ago changes nothing", () => {
    const c = observeClock(CLOCK_RIGHT, T0 + 30 * MIN, [T0]);
    expect(c.offsetMs).toBe(0);
    // The next delivery is fresh and agrees: the run is forgotten.
    expect(deliver(c, 1, 0, 30 * MIN)).toEqual(CLOCK_RIGHT);
  });

  test("a cached position handed over again and again is never believed: its time does not move", () => {
    let c = CLOCK_RIGHT;
    for (let i = 0; i < 10; i++) c = observeClock(c, T0 + 30 * MIN + i * 5000, [T0]);
    expect(c.offsetMs).toBe(0);
  });

  test("one position a day in the future changes nothing", () => {
    let c = deliver(CLOCK_RIGHT, 3, 0);
    c = observeClock(c, T0 + 15_000, [T0 + 24 * 60 * MIN]);
    expect(c.offsetMs).toBe(0);
    expect(deliver(c, 3, 0, 20_000)).toEqual(CLOCK_RIGHT);
  });

  test("a clock put right during a drive is followed, once a run agrees", () => {
    const ahead = deliver(CLOCK_RIGHT, CLOCK_RUN, 15 * MIN);
    expect(ahead.offsetMs).toBe(15 * MIN + 300);
    expect(deliver(ahead, CLOCK_RUN, 0, MIN).offsetMs).toBe(300);
  });

  test("deliveries that disagree with each other start the run again", () => {
    let c = CLOCK_RIGHT;
    c = observeClock(c, T0 + 15 * MIN, [T0]);
    c = observeClock(c, T0 + 5000 + 40 * MIN, [T0 + 5000]);
    c = observeClock(c, T0 + 10_000 + 15 * MIN, [T0 + 10_000]);
    expect(c.offsetMs).toBe(0);
    expect(c.run?.count).toBe(1);
  });

  test("within the agreement the offset is not moved", () => {
    const c = observeClock(CLOCK_RIGHT, T0 + CLOCK_AGREE_MS, [T0]);
    expect(c).toBe(CLOCK_RIGHT);
  });

  test("a delivery without positions changes nothing", () => {
    expect(observeClock(CLOCK_RIGHT, T0, [])).toBe(CLOCK_RIGHT);
  });
});
