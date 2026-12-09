import { distanceMeters, type LatLon } from "@obop/trip-core";
import type { StoredPoint } from "./types.ts";

/**
 * A gap in a recording (G6, docs/spec.md 15.4): the phone ended the app's process during a trip
 * (low memory, swiped away, a restart of the phone), and the recording went on only when the app
 * was opened again and started it once more (`Recording.ensure` answers `restarted`). When the
 * first position after that is `GAP_M` or more from the last one before it, the car was driven
 * while nothing recorded: that is a gap. Nearer, the car stood (a car that stands sends no position
 * on iOS) and there is none.
 *
 * The km of a gap are not counted: the straight line across it is not the road, and only the
 * driver knows whether the trip went on there. The driver answers it: Don't count, or (G6b) the
 * way marked on the map. A recording started again with no position after it, as when the app is
 * opened at the end and Stop pressed at once, is no gap: whether the car stood or drove is not
 * known.
 */

/** How far the first position after a restart must be from the last before it, in metres. */
export const GAP_M = 300;

/** What the driver answered: `skip`, Don't count. */
export type GapAnswer = "skip";
export const GAP_ANSWERS: readonly GapAnswer[] = ["skip"];

export interface Gap {
  /** Its number in its trip. */
  seq: number;
  /** The segment it lies in: a gap is between two positions of one segment. */
  segment: number;
  /** When the app started the recording again. */
  restartedAt: number;
  /** The last position stored before the recording stopped. */
  before: StoredPoint;
  /** The first position stored after it was started again. */
  after: StoredPoint;
  /** The straight line from `before` to `after`, in metres: the least the car drove. */
  metres: number;
  /** `null` while the driver has not answered. */
  answer: GapAnswer | null;
}

/** Whether a position this far from the last before a restart makes a gap. */
export function isGap(before: LatLon, after: LatLon): boolean {
  return distanceMeters(before, after) >= GAP_M;
}

/**
 * The positions of a trip cut into the pieces that are driven lines: one per segment (a pause
 * starts the next), and one more at each position that begins the recording after a gap (`cuts`,
 * the `seq` of `Gap.after`). The distance sums the pieces (`analyseRecorded`), and the map draws
 * one line per piece, with a thin dashed one across each pause or gap (`ui/view/map-route.ts`).
 * The pieces are in the order the positions were stored; each piece in that order too.
 */
export function pieces<P extends { seq: number; segment: number }>(
  points: readonly P[],
  cuts: ReadonlySet<number> = new Set(),
): P[][] {
  const ordered = [...points].sort((a, b) => a.seq - b.seq);
  const out: P[][] = [];
  let current: P[] | null = null;
  let segment: number | null = null;
  for (const point of ordered) {
    if (current === null || point.segment !== segment || cuts.has(point.seq)) {
      current = [];
      out.push(current);
      segment = point.segment;
    }
    current.push(point);
  }
  return out;
}

/** The positions that begin a piece after a gap, for `pieces`. */
export function gapCuts(gaps: readonly { after: { seq: number } }[]): Set<number> {
  return new Set(gaps.map((gap) => gap.after.seq));
}

/** The gaps the driver has not answered yet. */
export function openGaps<G extends Pick<Gap, "answer">>(gaps: readonly G[]): G[] {
  return gaps.filter((gap) => gap.answer === null);
}
