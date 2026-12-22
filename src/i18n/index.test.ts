import { describe, expect, test } from "vite-plus/test";
import { NATIVE_TEXTS } from "../../config/native-texts.ts";
import { en } from "./en.ts";
import { t, tOn, tp } from "./index.ts";

describe("sentences", () => {
  test("a sentence is read by its key", () => {
    expect(t("recording.notification.title")).toBe("Recording a trip");
    expect(t("day.today")).toBe("Today");
  });

  test("placeholders are filled, and one without a value is left visible", () => {
    expect(t("duration.hoursMinutes", { hours: 1, minutes: 5 })).toBe("1 h 5 min");
    expect(t("duration.minutes", { minutes: 42 })).toBe("42 min");
    expect(t("duration.minutes")).toBe("{minutes} min");
  });

  test("a count takes the form English uses for it", () => {
    expect(tp("trips.count", 0)).toBe("0 trips");
    expect(tp("trips.count", 1)).toBe("1 trip");
    expect(tp("trips.count", 2)).toBe("2 trips");
    expect(tp("trips.count", 21)).toBe("21 trips");
  });
});

describe("sentences for one system", () => {
  test("iOS reads the .ios version where there is one, Android the common one", () => {
    expect(tOn("ios", "guide.body")).toBe(en["guide.body.ios"]);
    expect(tOn("android", "guide.body")).toBe(en["guide.body"]);
  });

  test("a sentence without an .ios version is the same on both", () => {
    expect(tOn("ios", "guide.title")).toBe(en["guide.title"]);
    expect(tOn("android", "guide.title")).toBe(en["guide.title"]);
  });
});

describe("the catalogue", () => {
  test("every .ios sentence has the common sentence it stands in for", () => {
    for (const key of Object.keys(en).filter((k) => k.endsWith(".ios"))) {
      expect(Object.keys(en), key).toContain(key.slice(0, -".ios".length));
    }
  });

  const entries = Object.entries(en) as [string, string][];

  test("no sentence is empty or has spaces around it", () => {
    for (const [key, text] of entries) {
      expect(text.trim(), key).not.toBe("");
      expect(text, key).toBe(text.trim());
    }
  });

  test("a placeholder is a word in braces, and every brace belongs to one", () => {
    for (const [key, text] of entries) {
      const withoutPlaceholders = text.replace(/\{\w+\}/g, "");
      expect(withoutPlaceholders, key).not.toMatch(/[{}]/);
    }
  });

  test("no sentence an iPhone shows says the trips stay on the phone only", () => {
    // The key of the database may go into an encrypted backup of the iPhone with the file
    // (`native/keychain.ts`), so on iOS such a sentence would not be true.
    // What iOS reads: the .ios version of a sentence where there is one, else the common one.
    const onIos = (Object.entries(en) as [string, string][]).filter(
      ([key]) => key.endsWith(".ios") || !(`${key}.ios` in en),
    );
    for (const [key, text] of [
      ...onIos,
      ["NSLocationWhenInUseUsageDescription", NATIVE_TEXTS.en.locationWhenInUse] as const,
    ]) {
      expect(text, key).not.toMatch(
        /(stays?|kept|only) on this (phone|iPhone)|cannot be brought back/i,
      );
    }
  });

  test("the explanation before the first trip says what the map sends, on both systems", () => {
    // The tiles of the map come from a server that sees the areas shown, which lie along a trip
    // while the map follows or shows it; a search sends the middle of the map to about 1 km
    // (docs/spec.md 15.4, issues #9 and #10). The explanation says so, and no longer that the
    // server never sees the trips.
    for (const system of ["android", "ios"] as const) {
      const text = tOn(system, "disclosure.body");
      expect(text, system).toContain("OpenFreeMap");
      expect(text, system).toContain("sees your IP address and the areas the map shows");
      expect(text, system).toContain("those areas lie along the trip");
      expect(text, system).toContain("the middle of the map to about 1 km");
      expect(text, system).not.toMatch(/never your trips/);
    }
    // Since G2 the map shows the position outside a trip too; the explanation says so (G2b).
    for (const system of ["android", "ios"] as const) {
      expect(tOn(system, "disclosure.body"), system).toContain(
        "While the map is on the screen, it also shows where you are; that position is not kept.",
      );
    }
    // The backup of the iPhone is named on iOS only.
    expect(tOn("ios", "disclosure.body")).toContain("backup");
    expect(tOn("android", "disclosure.body")).not.toContain("backup");
  });

  test("the notice of the first start says what leaves the phone, the same on both systems", () => {
    // Issue #10: shown before the map loads a tile; the same statements as the explanation.
    const notice = [
      "notice.body.trips",
      "notice.body.tiles",
      "notice.body.search",
      "notice.body.rest",
    ] as const;
    for (const key of notice) expect(`${key}.ios` in en, key).toBe(false);
    const text = notice.map((key) => t(key)).join(" ");
    expect(text).toContain("OpenFreeMap");
    expect(text).toContain("those areas lie along the trip");
    expect(text).toContain("Photon");
    expect(text).toContain("the middle of the map to about 1 km");
    expect(text).toContain("Nothing else leaves the phone.");
  });

  test("the steps on the way to the position on the map speak of the map, never of a trip", () => {
    const locate = entries.filter(
      ([key]) => key.startsWith("permission.") && key.includes(".locate"),
    );
    expect(locate.length).toBeGreaterThanOrEqual(5);
    for (const [key, text] of locate) {
      expect(text, key).not.toMatch(/trip/i);
      expect(text, key).toMatch(/where you are/);
    }
  });

  test("a key with plural forms has both forms, and each form shows the count", () => {
    const plural = entries.filter(([key]) => /\.(one|other)$/.test(key));
    const bases = new Set(plural.map(([key]) => key.replace(/\.(one|other)$/, "")));
    for (const base of bases) {
      for (const form of ["one", "other"]) {
        const text = en[`${base}.${form}` as keyof typeof en];
        expect(text, `${base}.${form}`).toBeDefined();
        expect(text, `${base}.${form}`).toContain("{count}");
      }
    }
  });
});
