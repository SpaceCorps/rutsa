import { describe, expect, test } from "vite-plus/test";
import {
  dragHeight,
  FLICK_SPEED,
  SETTLE_MS,
  SETTLE_SHARE,
  settle,
  settleMs,
  toggled,
} from "./map-sheet.ts";

const TRAVEL = 300;

describe("where the sheet settles after a drag", () => {
  test("a short drag goes back where it was", () => {
    const short = TRAVEL * SETTLE_SHARE - 1;
    expect(settle("folded", -short, 0, TRAVEL)).toBe("folded");
    expect(settle("open", short, 0, TRAVEL)).toBe("open");
  });

  test("a long drag settles where it went", () => {
    const long = TRAVEL * SETTLE_SHARE + 1;
    expect(settle("folded", -long, 0, TRAVEL)).toBe("open");
    expect(settle("open", long, 0, TRAVEL)).toBe("folded");
  });

  test("a flick settles in its direction, however short", () => {
    expect(settle("folded", -5, -FLICK_SPEED, TRAVEL)).toBe("open");
    expect(settle("open", 5, FLICK_SPEED, TRAVEL)).toBe("folded");
    // A flick wins over the way the finger went before it.
    expect(settle("open", -200, FLICK_SPEED, TRAVEL)).toBe("folded");
  });

  test("a sheet with no travel stays as it is", () => {
    expect(settle("folded", -50, 0, 0)).toBe("folded");
  });
});

describe("the sheet's other moves", () => {
  test("a tap on its handle opens or folds it", () => {
    expect(toggled("folded")).toBe("open");
    expect(toggled("open")).toBe("folded");
  });

  test("during a drag it follows the finger, held between folded and open", () => {
    expect(dragHeight(100, -50, 92, 400)).toBe(150);
    expect(dragHeight(100, 50, 92, 400)).toBe(92);
    expect(dragHeight(380, -100, 92, 400)).toBe(400);
  });

  test("it settles at once when the phone asks for less motion", () => {
    expect(settleMs(true)).toBe(0);
    expect(settleMs(false)).toBe(SETTLE_MS);
  });
});
