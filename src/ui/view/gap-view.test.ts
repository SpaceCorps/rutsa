import { describe, expect, test } from "vite-plus/test";
import { gapTimes } from "./gap-view.ts";

const at = (iso: string) => ({ t: Date.parse(iso) });
const ZONE = "Europe/Stockholm";

describe("when a gap lay (G6)", () => {
  test("from the last position before it to the first after it", () => {
    expect(
      gapTimes(
        { before: at("2026-11-18T09:15:00Z"), after: at("2026-11-18T16:00:00Z") },
        "en-GB",
        ZONE,
      ),
    ).toBe("10:15–17:00");
  });

  test("with the day of its end when it ended on another day", () => {
    expect(
      gapTimes(
        { before: at("2026-11-18T21:10:00Z"), after: at("2026-11-19T06:05:00Z") },
        "en-GB",
        ZONE,
      ),
    ).toBe("22:10–19 Nov 07:05");
  });
});
