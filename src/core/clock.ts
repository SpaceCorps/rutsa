/**
 * The phone's clock against the clock of the positions (issue #6). The times of the trip (Start,
 * Pause, Resume, Stop) come from the phone's clock; the time of a position comes from the location
 * service, on most phones from the satellites. When the two disagree, the rules that compare them
 * (a position older than the start of its segment is dropped, `thin.ts`; the age of the last
 * position, `liveness.ts`) would drop a whole drive or warn for nothing. So the difference is
 * measured at each delivery: the phone's time at the delivery minus the time of its newest
 * position, which is the offset plus the short wait of the delivery.
 *
 * One delivery is not believed on its own: the location service may hand over a cached position
 * from minutes ago (on Resume often where the trip paused), and a position may carry a time far in
 * the future. Both would look like a clock that is off. So the offset changes only when
 * `CLOCK_RUN` deliveries in a row, each with a newer position, disagree with it and agree with each
 * other; a cached position repeated does not count, since its time does not move. Until then it
 * stays as it was: 0, a clock that is right, on a phone that never had another.
 */

/** Deliveries this close to the offset (or to each other) agree with it, in milliseconds. */
export const CLOCK_AGREE_MS = 10_000;

/** Deliveries in a row that it takes to change the offset. */
export const CLOCK_RUN = 3;

/** A position more than this far ahead of the phone's time (offset applied) is refused. */
export const FUTURE_FIX_MS = 10 * 60_000;

export interface ClockOffset {
  /** The phone's clock minus the clock of the positions, in milliseconds. */
  offsetMs: number;
  /**
   * Deliveries in a row that disagree with `offsetMs` and agree with each other: the smallest
   * difference among them (the one with the shortest wait), the time of the newest position and
   * how many there were; `null` when the last delivery agreed.
   */
  run: { lagMs: number; lastT: number; count: number } | null;
}

/** The phone's clock as long as nothing said otherwise: right. */
export const CLOCK_RIGHT: ClockOffset = { offsetMs: 0, run: null };

/** The offset after a delivery at `now` (the phone's clock) of positions taken at `times`. */
export function observeClock(
  clock: ClockOffset,
  now: number,
  times: readonly number[],
): ClockOffset {
  if (times.length === 0) return clock;
  const newest = Math.max(...times);
  const lag = now - newest;
  if (Math.abs(lag - clock.offsetMs) <= CLOCK_AGREE_MS) {
    return clock.run === null ? clock : { offsetMs: clock.offsetMs, run: null };
  }
  const run = clock.run;
  if (run !== null && newest > run.lastT && Math.abs(lag - run.lagMs) <= CLOCK_AGREE_MS) {
    const lagMs = Math.min(run.lagMs, lag);
    const count = run.count + 1;
    if (count >= CLOCK_RUN) return { offsetMs: lagMs, run: null };
    return { offsetMs: clock.offsetMs, run: { lagMs, lastT: newest, count } };
  }
  return { offsetMs: clock.offsetMs, run: { lagMs: lag, lastT: newest, count: 1 } };
}
