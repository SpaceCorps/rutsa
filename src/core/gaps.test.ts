import { describe, expect, test } from "vite-plus/test";
import {
  GAP_M,
  gapCuts,
  gapMeters,
  isGap,
  markedMeters,
  openGaps,
  pieces,
  wayLine,
  wayTooLong,
} from "./gaps.ts";

/** About 0.00001 degrees of latitude are 1.11 m. */
const north = (metres: number) => ({ lat: 59 + metres / 111_195, lon: 18 });
const at = (seq: number, segment: number) => ({ seq, segment });

describe("a gap in a recording (G6)", () => {
  test("is a first position GAP_M or more from the last one before the restart", () => {
    expect(GAP_M).toBe(300);
    expect(isGap(north(0), north(310))).toBe(true);
    expect(isGap(north(0), north(290))).toBe(false);
  });

  test("the positions are cut into pieces at each pause and at each gap", () => {
    const points = [at(1, 1), at(2, 1), at(3, 1), at(4, 1), at(5, 2), at(6, 2)];
    expect(pieces(points).map((p) => p.map((x) => x.seq))).toEqual([
      [1, 2, 3, 4],
      [5, 6],
    ]);
    expect(pieces(points, new Set([3])).map((p) => p.map((x) => x.seq))).toEqual([
      [1, 2],
      [3, 4],
      [5, 6],
    ]);
  });

  test("whatever order the positions come in", () => {
    const points = [at(3, 1), at(1, 1), at(2, 1)];
    expect(pieces(points, new Set([2])).map((p) => p.map((x) => x.seq))).toEqual([[1], [2, 3]]);
    expect(pieces([])).toEqual([]);
  });

  test("the cuts are the first positions after the gaps; the open ones are those not answered", () => {
    const gaps = [
      { after: { seq: 14 }, answer: null },
      { after: { seq: 40 }, answer: "skip" as const },
    ];
    expect([...gapCuts(gaps)]).toEqual([14, 40]);
    expect(openGaps(gaps)).toEqual([gaps[0]]);
  });
});

describe("the way marked across a gap (G6b)", () => {
  const gap = (answer: "skip" | "marked" | null, way: { lat: number; lon: number }[] = []) => ({
    before: north(0),
    after: north(1000),
    way,
    answer,
  });

  test("goes from the last position before it through the points marked to the first after it", () => {
    expect(wayLine(gap("marked", [north(400)]))).toEqual([north(0), north(400), north(1000)]);
  });

  test("adds its length to the trip only when marked", () => {
    expect(gapMeters(gap("marked"))).toBeCloseTo(1000, 0);
    expect(gapMeters(gap("skip"))).toBe(0);
    expect(gapMeters(gap(null))).toBe(0);
    expect(markedMeters([gap("marked"), gap("skip"), gap("marked")])).toBeCloseTo(2000, 0);
  });

  test("is too long past the 2,000 km of a trip added by hand", () => {
    expect(wayTooLong(gap("marked"))).toBe(false);
    expect(wayTooLong(gap("marked", [{ lat: 40, lon: 18 }]))).toBe(true);
  });
});
