import { describe, expect, test } from "vite-plus/test";
import { searchNote, searchRows, type SearchStatus } from "./search-view.ts";

const WORDS = {
  saved: "Saved place",
  km: (m: number) => `${(m / 1000).toFixed(1)} km`,
  searching: "Searching…",
  offline: "No connection: saved places only.",
  failed: "Search is not available now.",
  nothing: "Nothing found.",
};

const office = { id: "p1", name: "Office", lat: 59.3326, lon: 18.0649, createdAt: 0 };
const home = { id: "p2", name: "Home", lat: 59.33, lon: 18.06, createdAt: 0 };
const near = { lat: 59.3326, lon: 18.0649 };
const result = {
  id: "N1",
  name: "Office Depot",
  address: "Kungsgatan 1, Stockholm, Sweden",
  at: { lat: 59.3346, lon: 18.0634 },
};

describe("the list of the search (G5)", () => {
  test("the saved places first, then what the geocoder found, with how far from the map's middle", () => {
    const rows = searchRows(
      "off",
      [office, home],
      { status: "done", results: [result] },
      near,
      WORDS,
    );
    expect(rows.map((r) => [r.kind, r.title, r.subtitle])).toEqual([
      ["place", "Office", "Saved place · 0.0 km"],
      ["result", "Office Depot", "Kungsgatan 1, Stockholm, Sweden · 0.2 km"],
    ]);
  });

  test("the saved places are there while the search is on its way, offline or failed", () => {
    for (const search of [
      { status: "loading" },
      { status: "offline" },
      { status: "failed" },
    ] as SearchStatus[]) {
      expect(searchRows("off", [office], search, near, WORDS).map((r) => r.title)).toEqual([
        "Office",
      ]);
    }
  });

  test("without the map's middle no distance is said", () => {
    const [row] = searchRows("off", [office], { status: "idle" }, null, WORDS);
    expect(row?.subtitle).toBe("Saved place");
  });

  test("a line says how the search stands, and that nothing was found", () => {
    expect(searchNote({ status: "loading" }, [], WORDS)).toBe("Searching…");
    expect(searchNote({ status: "offline" }, [], WORDS)).toBe("No connection: saved places only.");
    expect(searchNote({ status: "failed" }, [], WORDS)).toBe("Search is not available now.");
    expect(searchNote({ status: "done", results: [] }, [], WORDS)).toBe("Nothing found.");
    const rows = searchRows("off", [office], { status: "done", results: [] }, near, WORDS);
    expect(searchNote({ status: "done", results: [] }, rows, WORDS)).toBeNull();
    expect(searchNote({ status: "idle" }, [], WORDS)).toBeNull();
  });
});
