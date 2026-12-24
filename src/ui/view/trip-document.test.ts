import { describe, expect, test } from "vite-plus/test";
import type { Trip } from "../../core/types.ts";
import {
  documentDuration,
  documentFileName,
  escapeHtml,
  routeSvg,
  tripDocument,
  type DocumentPalette,
  type TripDocumentInput,
} from "./trip-document.ts";

const STOCKHOLM = "Europe/Stockholm";
const at = (iso: string) => Date.parse(iso);

// Named colours, so a test can find where each one is used.
const PALETTE: DocumentPalette = {
  paper: "paper",
  ink: "ink",
  muted: "muted",
  line: "line",
  soft: "soft",
  grid: "grid",
  accent: "accent",
  route: "route",
  backdrop: "backdrop",
  shadow: "shadow",
};

const TRIP: Trip = {
  id: "t1",
  state: "ended",
  source: "recorded",
  startedAt: at("2026-12-22T07:10:00Z"),
  endedAt: at("2026-12-22T07:42:00Z"),
  distanceM: 12_400,
  segment: 1,
  segmentStartedAt: at("2026-12-22T07:10:00Z"),
  name: null,
  from: "Home",
  to: "Office",
  note: null,
  number: 2,
};

const LINE = [
  [18.0, 59.3],
  [18.05, 59.32],
  [18.1, 59.33],
] as const;

function input(
  over: Partial<Omit<TripDocumentInput, "trip">> & { trip?: Partial<Trip> } = {},
): TripDocumentInput {
  return {
    lines: [LINE],
    map: null,
    closedMs: 30 * 60_000,
    positions: 120,
    made: at("2026-12-22T15:05:00Z"),
    locale: "en",
    timeZone: STOCKHOLM,
    ...over,
    trip: { ...TRIP, ...over.trip },
  };
}

describe("the page of a trip", () => {
  test("says the trip's name, day, times, km, time and ends", () => {
    const { html } = tripDocument(input(), PALETTE);
    expect(html).toContain("<h1>Untitled trip 2</h1>");
    expect(html).toContain("Tue, Dec 22, 2026 · 08:10–08:42");
    expect(html).toContain("12.4 km");
    expect(html).toContain("30 min");
    expect(html).toContain("<td>Home</td>");
    expect(html).toContain("<td>Office</td>");
    expect(html).toContain("Recorded by the phone");
    expect(html).toContain("120 positions");
    expect(html).toContain("Made with Rutsa on Tue, Dec 22, 2026 at 16:05.");
    expect(html).toContain("measured along the positions the phone recorded");
  });

  test("a trip added by hand: its time from start to end, no positions, km of the marked route", () => {
    const { html } = tripDocument(
      input({ trip: { source: "manual" }, closedMs: null, positions: null }),
      PALETTE,
    );
    expect(html).toContain("32 min");
    expect(html).toContain("Added by hand");
    expect(html).not.toContain("positions");
    expect(html).toContain("the length of the route marked on the map");
  });

  test("From and To not given say so; a note is kept with its lines", () => {
    const { html } = tripDocument(
      input({ trip: { from: null, to: "  ", note: "Client visit\nParking 40 kr" } }),
      PALETTE,
    );
    expect(html.match(/<td class="none">Not given<\/td>/g)).toHaveLength(2);
    expect(html).toContain('<p class="note">Client visit\nParking 40 kr</p>');
  });

  test("no note, no block of it; no route, no drawing", () => {
    const { html } = tripDocument(input({ lines: [] }), PALETTE);
    expect(html).not.toContain('class="note"');
    expect(html).not.toContain("<svg");
  });

  test("what the driver typed cannot become HTML", () => {
    const { html } = tripDocument(
      input({ trip: { name: "<script>alert(1)</script>", note: '<img src="x" onerror=1>' } }),
      PALETTE,
    );
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  test("loads nothing: no script, no link, no address but the SVG's own namespace", () => {
    const { html } = tripDocument(input(), PALETTE);
    expect(html).not.toMatch(/<script|<link|src=|@import|url\(http/);
    expect(html.match(/https?:\/\/[^"]+/g)).toEqual(["http://www.w3.org/2000/svg"]);
  });

  test("the map the phone drew stands for the route, with its attribution under it", () => {
    const { html } = tripDocument(input({ map: "data:image/png;base64,iVBO\r\nRw0K" }), PALETTE);
    expect(html).toContain('<img src="data:image/png;base64,iVBORw0K" width="600" height="280"');
    expect(html).toContain(
      '<p class="credit">OpenFreeMap © OpenMapTiles Data from OpenStreetMap</p>',
    );
    expect(html).not.toContain("<svg");
    // Still nothing to load: the one source is the picture inside the page.
    expect(html.match(/src="[^"]*"/g)).toEqual(['src="data:image/png;base64,iVBORw0K"']);
    expect(html).not.toMatch(/https?:/);
  });

  test("anything but a PNG inside the page is not taken: the route is drawn instead", () => {
    for (const map of [
      "https://tiles.example/a.png",
      'data:image/png;base64,AAAA" onerror="x',
      "data:image/svg+xml;base64,AAAA",
      "data:image/png;base64,",
    ]) {
      const { html } = tripDocument(input({ map }), PALETTE);
      expect(html, map).not.toContain("<img");
      expect(html, map).not.toContain('class="credit"');
      expect(html, map).toContain("<svg");
    }
  });

  test("takes every colour from the palette", () => {
    const { html } = tripDocument(input(), PALETTE);
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
    for (const key of ["paper", "ink", "accent", "route", "backdrop"]) {
      expect(html).toContain(key);
    }
  });

  test("its file is named after the trip and its day", () => {
    expect(tripDocument(input(), PALETTE).fileName).toBe(
      "Rutsa - Untitled trip 2 - 2026-12-22.pdf",
    );
    expect(tripDocument(input({ trip: { name: "Kund AB" } }), PALETTE).fileName).toBe(
      "Rutsa - Kund AB - 2026-12-22.pdf",
    );
  });
});

describe("the parts of the page", () => {
  test("escapes the five characters of HTML", () => {
    expect(escapeHtml(`a & b < c > d " e ' f`)).toBe("a &amp; b &lt; c &gt; d &quot; e &#39; f");
  });

  test("a file name holds no character a phone or a mail refuses, and is not too long", () => {
    expect(documentFileName('Office/Home: "A" <b>|c?*\\', "2026-12-22")).toBe(
      "Rutsa - Office Home A b c - 2026-12-22.pdf",
    );
    expect(documentFileName("x".repeat(100), "2026-12-22")).toBe(
      `Rutsa - ${"x".repeat(60)} - 2026-12-22.pdf`,
    );
    expect(documentFileName(" / ", "2026-12-22")).toBe("Rutsa - Trip - 2026-12-22.pdf");
  });

  test("a time in minutes, or hours and minutes", () => {
    expect(documentDuration(42 * 60_000)).toBe("42 min");
    expect(documentDuration(65 * 60_000)).toBe("1 h 5 min");
    expect(documentDuration(20_000)).toBe("0 min");
  });

  test("the route is fitted into its box, north up, with a dot at each end", () => {
    const svg = routeSvg([LINE], PALETTE)!;
    const points = svg
      .match(/points="([^"]+)"/)![1]!
      .split(" ")
      .map((p) => p.split(",").map(Number));
    for (const [x, y] of points) {
      expect(x).toBeGreaterThanOrEqual(28);
      expect(x).toBeLessThanOrEqual(572);
      expect(y).toBeGreaterThanOrEqual(28);
      expect(y).toBeLessThanOrEqual(252);
    }
    // East is to the right and north is up: the last point, east and north of the first.
    expect(points[2]![0]!).toBeGreaterThan(points[0]![0]!);
    expect(points[2]![1]!).toBeLessThan(points[0]![1]!);
    expect(svg.match(/<circle/g)).toHaveLength(2);
    // The start a hollow ring of the route's colour, the end a dot of it in a ring of the paper.
    expect(svg).toContain('fill="paper" stroke="route"');
    expect(svg).toContain('fill="route" stroke="paper"');
  });

  test("one line per segment; a segment of one position draws nothing", () => {
    const svg = routeSvg(
      [
        LINE,
        [[18.2, 59.4]],
        [
          [18.2, 59.4],
          [18.3, 59.41],
        ],
      ],
      PALETTE,
    )!;
    expect(svg.match(/<polyline/g)).toHaveLength(2);
  });

  test("a car that did not move is a dot in the middle, and no position is no drawing", () => {
    const svg = routeSvg(
      [
        [
          [18, 59],
          [18, 59],
        ],
      ],
      PALETTE,
    )!;
    expect(svg).toContain('points="300.0,140.0 300.0,140.0"');
    expect(routeSvg([], PALETTE)).toBeNull();
    expect(routeSvg([[[18, 59]]], PALETTE)).toBeNull();
  });
});
