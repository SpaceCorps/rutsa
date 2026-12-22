import { describe, expect, test } from "vite-plus/test";
import {
  addressLine,
  photonLanguage,
  placesMatching,
  readPhoton,
  reverseUrl,
  searchUrl,
  SEARCH_LIMIT,
} from "./geocode.ts";

const BASE = "https://photon.example";

/** A feature as Photon answers it. */
const feature = (coordinates: unknown, properties: Record<string, unknown>) => ({
  type: "Feature",
  geometry: { type: "Point", coordinates },
  properties,
});

describe("the requests to Photon (G5)", () => {
  test("a search sends the typed text, the middle of the map, a limit and the language", () => {
    const url = new URL(
      searchUrl(BASE, "  Drottninggatan ", { lat: 59.329312, lon: 18.068581 }, "en"),
    );
    expect(url.origin + url.pathname).toBe(`${BASE}/api/`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: "Drottninggatan",
      limit: String(SEARCH_LIMIT),
      lang: "en",
      // About 1 km: enough to put near places first, not where the car is.
      lat: "59.33",
      lon: "18.07",
    });
  });

  // Issue #9: the middle of the map is where the car is while a trip records (the map follows it),
  // the last position of the last trip when the home map has no position yet, and a trip's From
  // or To in Manual add. Whichever it is, only the square of about 1 km around it leaves.
  test.each([
    ["the car, followed while a trip records", { lat: 59.334_721, lon: 18.063_244 }],
    ["the last position of the last trip", { lat: 59.329_312, lon: 18.068_581 }],
    ["the From of a trip in Manual add", { lat: 57.708_870, lon: 11.974_560 }],
  ])("a search near %s sends it to 2 decimals only", (_, at) => {
    const url = new URL(searchUrl(BASE, "Office", at, "en"));
    for (const key of ["lat", "lon"] as const) {
      const sent = url.searchParams.get(key) ?? "";
      expect(sent).toMatch(/^-?\d+\.\d{2}$/);
      expect(Math.abs(Number(sent) - at[key])).toBeLessThanOrEqual(0.005);
    }
  });

  test("without a middle of the map nothing but the text is sent", () => {
    const url = new URL(searchUrl(BASE, "Office", null, "en"));
    expect(url.searchParams.has("lat")).toBe(false);
    expect(url.searchParams.has("lon")).toBe(false);
  });

  test("the address of a point asks for one answer at the point", () => {
    const url = new URL(reverseUrl(BASE, { lat: 59.3293, lon: 18.0686 }, "en"));
    expect(url.origin + url.pathname).toBe(`${BASE}/reverse`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      lat: "59.329300",
      lon: "18.068600",
      limit: "1",
      lang: "en",
    });
  });

  test("a language Photon does not know gets the local names", () => {
    expect(photonLanguage("en")).toBe("en");
    expect(photonLanguage("de-AT")).toBe("de");
    expect(photonLanguage("sv")).toBe("default");
  });
});

describe("the answers of Photon", () => {
  test("a house: its street and number as its name, the town and country as the rest", () => {
    const [house] = readPhoton({
      type: "FeatureCollection",
      features: [
        feature([18.0634, 59.3346], {
          osm_type: "N",
          osm_id: 42,
          street: "Drottninggatan",
          housenumber: "53",
          city: "Stockholm",
          country: "Sweden",
        }),
      ],
    });
    expect(house).toEqual({
      id: "N42",
      name: "Drottninggatan 53",
      address: "Stockholm, Sweden",
      at: { lat: 59.3346, lon: 18.0634 },
    });
    expect(addressLine(house!)).toBe("Drottninggatan 53, Stockholm, Sweden");
  });

  test("a named place keeps its name, with its street in the address", () => {
    const [place] = readPhoton({
      features: [
        feature([18.07, 59.33], {
          osm_type: "W",
          osm_id: 7,
          name: "Kulturhuset",
          street: "Sergels torg",
          housenumber: "3",
          city: "Stockholm",
          country: "Sweden",
        }),
      ],
    });
    expect(place).toMatchObject({
      name: "Kulturhuset",
      address: "Sergels torg 3, Stockholm, Sweden",
    });
  });

  test("a town names itself once, not again in its address", () => {
    const [town] = readPhoton({
      features: [feature([17.64, 59.86], { name: "Uppsala", city: "Uppsala", country: "Sweden" })],
    });
    expect(town).toMatchObject({ name: "Uppsala", address: "Sweden" });
    expect(addressLine({ name: "Sweden", address: null })).toBe("Sweden");
  });

  test("what cannot be read is passed over, and no answer gives no results", () => {
    expect(
      readPhoton({
        features: [
          feature([18, 59], {}),
          feature("x", { name: "No point" }),
          feature([18, 95], { name: "Off the Earth" }),
          { properties: { name: "No geometry" } },
          feature([18, 59], { name: "Good" }),
        ],
      }).map((r) => r.name),
    ).toEqual(["Good"]);
    expect(readPhoton(null)).toEqual([]);
    expect(readPhoton({ message: "error" })).toEqual([]);
    expect(readPhoton("<html>")).toEqual([]);
  });

  test("two results of one object get ids of their own", () => {
    const ids = readPhoton({
      features: [
        feature([18, 59], { osm_type: "N", osm_id: 1, name: "A" }),
        feature([18.1, 59], { osm_type: "N", osm_id: 1, name: "B" }),
        feature([18.2, 59], { name: "C" }),
      ],
    }).map((r) => r.id);
    expect(new Set(ids).size).toBe(3);
  });
});

describe("the saved places a search finds without the network", () => {
  const place = (name: string) => ({ id: name, name, lat: 59.33, lon: 18.06, createdAt: 0 });
  const places = [place("Office"), place("Home"), place("Client office"), place("Depot")];

  test("those whose name holds the text, whatever its capitals; those it starts first", () => {
    expect(placesMatching(places, "off").map((p) => p.name)).toEqual(["Office", "Client office"]);
    expect(placesMatching(places, "  HOME ").map((p) => p.name)).toEqual(["Home"]);
    expect(placesMatching(places, "zzz")).toEqual([]);
    expect(placesMatching(places, " ")).toEqual([]);
  });
});
