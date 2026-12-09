import { distanceMeters, type LatLon } from "@obop/trip-core";
import { MAX_KM } from "./manual.ts";
import { lineMeters } from "./route-line.ts";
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
 * driver knows whether the trip went on there. The driver answers it: Don't count, or the way
 * marked on the map (G6b), from the last position before it through the points the driver tapped
 * to the first after it, whose length is then counted in the trip (straight lines until a routing
 * service draws the roads). A recording started again with no position after it, as when the app is
 * opened at the end and Stop pressed at once, is no gap: whether the car stood or drove is not
 * known.
 */

/** How far the first position after a restart must be from the last before it, in metres. */
export const GAP_M = 300;

/** What the driver answered: `skip`, Don't count; `marked`, the way marked on the map (G6b). */
export type GapAnswer = "skip" | "marked";
export const GAP_ANSWERS: readonly GapAnswer[] = ["skip", "marked"];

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
  /**
   * The points the driver marked between `before` and `after` (G6b), in the order the way goes
   * through them; empty when none was (the straight line, when `answer` is `marked`).
   */
  way: readonly LatLon[];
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

/** What the way of a gap is drawn and measured from: its two positions and the points between. */
export interface GapWay {
  before: LatLon;
  after: LatLon;
  way: readonly LatLon[];
}

/** The line of a gap's way: the last position before it, the points marked, the first after it. */
export function wayLine(gap: GapWay): LatLon[] {
  return [gap.before, ...gap.way, gap.after].map(({ lat, lon }) => ({ lat, lon }));
}

/** The km a gap adds to its trip, in metres: the length of its way when marked, else none. */
export function gapMeters(gap: GapWay & Pick<Gap, "answer">): number {
  return gap.answer === "marked" ? lineMeters(wayLine(gap)) : 0;
}

/** The km the marked gaps of a trip add to it, in metres. */
export function markedMeters(gaps: readonly (GapWay & Pick<Gap, "answer">)[]): number {
  return gaps.reduce((sum, gap) => sum + gapMeters(gap), 0);
}

/** A marked way longer than a trip added by hand may be (`MAX_KM`): a slip of the finger. */
export function wayTooLong(gap: GapWay): boolean {
  return lineMeters(wayLine(gap)) > MAX_KM * 1000;
}
