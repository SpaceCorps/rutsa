import { dayKey, formatClock, formatShortDate } from "../../core/present.ts";

/**
 * When a gap in a recording lay (G6, `core/gaps.ts`), as the banner, the question and the trip's
 * screen say it: from the last position before it to the first after it, `10:15–17:00`, with the
 * day of its end when it ended on another day (`22:10–Nov 19 07:05`).
 */
export function gapTimes(
  gap: { before: { t: number }; after: { t: number } },
  locale: string,
  timeZone: string,
): string {
  const from = formatClock(gap.before.t, locale, timeZone);
  const to = formatClock(gap.after.t, locale, timeZone);
  const sameDay = dayKey(gap.before.t, timeZone) === dayKey(gap.after.t, timeZone);
  return sameDay
    ? `${from}–${to}`
    : `${from}–${formatShortDate(gap.after.t, locale, timeZone)} ${to}`;
}
