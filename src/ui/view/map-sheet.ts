/**
 * The sheet over the bottom of the map (G2, docs/spec.md 15.4): folded, it shows the km of today
 * and of this month; pulled up, the recent trips too. Where it settles after a drag, as a pure
 * function, so the feel of it is tested.
 */
export type SheetState = "folded" | "open";

/** A drag shorter than this share of the sheet's travel goes back where it was. */
export const SETTLE_SHARE = 0.3;

/** A flick faster than this (dp per millisecond) settles in its direction, however short. */
export const FLICK_SPEED = 0.5;

/** How long the sheet takes to settle, in milliseconds; none with Remove animations. */
export const SETTLE_MS = 220;

/**
 * Where the sheet settles after a drag of `dy` dp (down is positive) at a speed of `vy` dp per
 * millisecond, from `from`, on a travel of `travel` dp between folded and open.
 */
export function settle(from: SheetState, dy: number, vy: number, travel: number): SheetState {
  if (vy <= -FLICK_SPEED) return "open";
  if (vy >= FLICK_SPEED) return "folded";
  const share = travel <= 0 ? 0 : Math.abs(dy) / travel;
  if (share < SETTLE_SHARE) return from;
  return dy < 0 ? "open" : "folded";
}

/** The other state: a tap on the sheet's handle. */
export function toggled(state: SheetState): SheetState {
  return state === "open" ? "folded" : "open";
}

/**
 * The height of the sheet during a drag: the height it had plus the finger's way up, held between
 * folded and open.
 */
export function dragHeight(start: number, dy: number, folded: number, open: number): number {
  return Math.min(open, Math.max(folded, start - dy));
}

/** How long the sheet takes to settle: at once when the phone asks for no animations. */
export function settleMs(reduceMotion: boolean): number {
  return reduceMotion ? 0 : SETTLE_MS;
}
