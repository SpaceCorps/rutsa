import { dayKey, formatClock, formatDay, formatKm } from "../../core/present.ts";
import type { Trip } from "../../core/types.ts";
import { t, tp } from "../../i18n/index.ts";
import { tripDurationMs } from "./home.ts";
import { PICTURE, pictureSrc } from "./map-picture.ts";
import type { LngLat } from "./map-route.ts";
import { MAP_CREDIT } from "./map-style.ts";
import { tripName } from "./trip-label.ts";
import { tripTimes } from "./trip-view.ts";

/**
 * The PDF of one trip (Export on its screen): one A4 page in HTML, which the phone prints into a
 * PDF (`native/document.ts`) and the screen of the export shows as its preview, so the two are the
 * same. On top Rutsa and what the page is, then the trip's name, its day and times, its km and
 * its time in two figures, its route on the map (a picture the phone drew, `view/map-picture.ts`,
 * with the map's attribution under it; without one, offline, its line on squared paper), From, To
 * and the rest in rows, its note, and at the foot when the page was made and what its km are
 * measured from. Pure, so it is tested.
 *
 * The page holds no script and loads nothing: the map is a PNG inside it, the preview shows it with
 * scripts off, and every text the driver typed (the name, From, To, the note) is escaped.
 */

/** The colours of the page, from `ui/look.ts` (no colour is written anywhere else). */
export interface DocumentPalette {
  paper: string;
  ink: string;
  muted: string;
  line: string;
  /** The ground of the route's box and of the figures. */
  soft: string;
  /** The squares on the ground of the route, as on squared paper. */
  grid: string;
  accent: string;
  /** The route, its line and its ends; its start a hollow ring of it, its end a dot of it (M3b). */
  route: string;
  /** Round the page in its preview, on the screen only. */
  backdrop: string;
  shadow: string;
}

export interface TripDocumentInput {
  trip: Trip;
  /**
   * Its route: one line per segment of a recorded trip (`routeLines`), or the line a trip added by
   * hand was marked with (`planLine`). Empty when there is none.
   */
  lines: readonly (readonly LngLat[])[];
  /**
   * The route on the map, as the phone drew it (`data:image/png;base64,…`); `null` when it could
   * not (offline), and the page draws `lines` on squared paper.
   */
  map: string | null;
  /** The time of a recorded trip without its pauses (`closedMs` of its count), `null` when not read. */
  closedMs: number | null;
  /** How many positions a recorded trip has, `null` for one added by hand or when not read. */
  positions: number | null;
  /** When the page is made. */
  made: number;
  locale: string;
  timeZone: string;
}

export interface TripDocument {
  html: string;
  /** The name of the PDF file, as the one it is sent to sees it: `Rutsa - Untitled trip 2 - 2026-12-22.pdf`. */
  fileName: string;
}

/** The width of the preview, in CSS pixels: the page (210 mm, 794 px) and a narrow margin. */
export const PREVIEW_WIDTH = 820;

/** The page in points, as the printer takes it: A4. */
export const PAGE_POINTS = { width: 595, height: 842 } as const;

/** Text the driver typed, made safe to put in HTML. */
export function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * The name of the file: what a phone, a mail or a chat cannot hold in a file name taken out, at
 * most 60 characters of the trip's name, and the day it started.
 */
export function documentFileName(name: string, day: string): string {
  const safe =
    Array.from(name, (c) => (c.charCodeAt(0) < 32 || '\\/:*?"<>|'.includes(c) ? " " : c))
      .join("")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 60)
      .trim() || t("trip.title");
  return `Rutsa - ${safe} - ${day}.pdf`;
}

/** A time as the page says it: `42 min`, `1 h 5 min`. */
export function documentDuration(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 60) return t("duration.minutes", { minutes });
  return t("duration.hoursMinutes", { hours: Math.floor(minutes / 60), minutes: minutes % 60 });
}

/**
 * The size of the drawing of the route, in its own units: the shape of the map's picture, so the
 * box is the same with a map or without.
 */
const BOX = { width: PICTURE.width, height: PICTURE.height, margin: 28 } as const;

/**
 * The route as an SVG: the lines fitted into the box, east to the right and north up, a degree of
 * longitude shortened by the latitude so the shape is true; its start as a hollow ring and its end
 * as a dot, as on the map. `null` when it has no two positions to join.
 */
export function routeSvg(lines: readonly (readonly LngLat[])[], palette: DocumentPalette) {
  const drawn = lines.filter((line) => line.length >= 2);
  if (drawn.length === 0) return null;
  const all = drawn.flat();
  const lats = all.map(([, lat]) => lat);
  const middle = (Math.min(...lats) + Math.max(...lats)) / 2;
  const squeeze = Math.cos((middle * Math.PI) / 180);
  const flat = drawn.map((line) => line.map(([lon, lat]) => [lon * squeeze, -lat] as const));
  const xs = flat.flat().map(([x]) => x);
  const ys = flat.flat().map(([, y]) => y);
  const west = Math.min(...xs);
  const north = Math.min(...ys);
  const wide = Math.max(...xs) - west;
  const high = Math.max(...ys) - north;
  const room = { width: BOX.width - 2 * BOX.margin, height: BOX.height - 2 * BOX.margin };
  // A route of one place (a car that did not move) is a dot in the middle.
  const scale =
    wide === 0 && high === 0
      ? 0
      : Math.min(room.width / (wide || 1e-12), room.height / (high || 1e-12));
  const left = BOX.margin + (room.width - wide * scale) / 2;
  const top = BOX.margin + (room.height - high * scale) / 2;
  const at = ([x, y]: readonly [number, number]) =>
    [left + (x - west) * scale, top + (y - north) * scale] as const;
  const points = (line: readonly (readonly [number, number])[]) =>
    line
      .map(at)
      .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
      .join(" ");
  const first = at(flat[0]![0]!);
  const lastLine = flat[flat.length - 1]!;
  const last = at(lastLine[lastLine.length - 1]!);
  const dot = ([x, y]: readonly [number, number], fill: string, stroke: string) =>
    `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="8" fill="${fill}" stroke="${stroke}" stroke-width="3"/>`;
  return [
    `<svg viewBox="0 0 ${BOX.width} ${BOX.height}" xmlns="http://www.w3.org/2000/svg" role="img">`,
    `<defs><pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse">`,
    `<path d="M 24 0 L 0 0 0 24" fill="none" stroke="${palette.grid}" stroke-width="1"/></pattern></defs>`,
    `<rect width="${BOX.width}" height="${BOX.height}" fill="${palette.soft}"/>`,
    `<rect width="${BOX.width}" height="${BOX.height}" fill="url(#grid)"/>`,
    ...flat.map(
      (line) =>
        `<polyline points="${points(line)}" fill="none" stroke="${palette.route}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`,
    ),
    dot(first, palette.paper, palette.route),
    dot(last, palette.route, palette.paper),
    `</svg>`,
  ].join("");
}

/** The page of a trip, and the name of its file. */
export function tripDocument(input: TripDocumentInput, palette: DocumentPalette): TripDocument {
  const { trip, locale, timeZone } = input;
  const name = tripName(trip, (number) =>
    number === null ? t("trip.title") : t("trip.untitled", { number }),
  );
  const day = formatDay(trip.startedAt, locale, timeZone, true);
  const times = tripTimes(trip, locale, timeZone);
  const km = formatKm(trip.distanceM ?? 0, locale);
  const durationMs = tripDurationMs(trip, input.closedMs);
  const recorded = trip.source === "recorded";
  const map = pictureSrc(input.map);
  const route =
    map === null
      ? routeSvg(input.lines, palette)
      : `<img src="${map}" width="${PICTURE.width}" height="${PICTURE.height}" alt="">`;
  const given = (value: string | null) =>
    value === null || value.trim() === ""
      ? `<td class="none">${escapeHtml(t("trip.none"))}</td>`
      : `<td>${escapeHtml(value)}</td>`;
  const row = (label: string, cell: string) => `<tr><th>${escapeHtml(label)}</th>${cell}</tr>`;
  const rows = [
    row(t("details.from"), given(trip.from)),
    row(t("details.to"), given(trip.to)),
    row(t("trip.date"), `<td>${escapeHtml(day)}</td>`),
    row(t("trip.time"), `<td>${escapeHtml(times)}</td>`),
    row(t("doc.source"), `<td>${escapeHtml(t(recorded ? "doc.recorded" : "doc.manual"))}</td>`),
    ...(recorded && input.positions !== null
      ? [
          row(
            t("trip.positions"),
            `<td>${escapeHtml(tp("trip.positions.count", input.positions))}</td>`,
          ),
        ]
      : []),
  ];
  const figure = (label: string, value: string, accent = false) =>
    `<div class="figure${accent ? " accent" : ""}"><div class="label">${escapeHtml(label)}</div><div class="value">${escapeHtml(value)}</div></div>`;
  const note = trip.note?.trim() ?? "";
  const made = t("doc.made", {
    date: formatDay(input.made, locale, timeZone, true),
    time: formatClock(input.made, locale, timeZone),
  });
  const measured = t(recorded ? "doc.measured.recorded" : "doc.measured.manual");

  const html = `<!DOCTYPE html>
<html lang="${escapeHtml(locale)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=${PREVIEW_WIDTH}">
<title>${escapeHtml(name)}</title>
<style>
@page { size: A4; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body {
  font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", Roboto, Arial, sans-serif;
  color: ${palette.ink};
  background: ${palette.paper};
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
.page { width: 210mm; padding: 16mm 16mm 12mm; background: ${palette.paper}; }
@media screen {
  body { background: ${palette.backdrop}; padding: 13px 0; }
  .page { margin: 0 auto; min-height: 297mm; box-shadow: 0 2px 14px ${palette.shadow}; }
}
/* Printed, the page is as wide as the paper: the width of the preview is not kept. */
@media print {
  .page { width: auto; }
}
.top { display: flex; justify-content: space-between; align-items: center; padding-bottom: 5mm; border-bottom: 1px solid ${palette.line}; }
.brand { display: flex; align-items: center; gap: 8px; font-weight: 700; font-size: 15pt; letter-spacing: 0.2px; }
.mark { width: 18px; height: 18px; border-radius: 6px; background: ${palette.accent}; }
.kind { color: ${palette.muted}; font-size: 10pt; text-transform: uppercase; letter-spacing: 1.2px; }
h1 { font-size: 24pt; line-height: 1.15; margin: 8mm 0 1.5mm; word-wrap: break-word; }
.when { color: ${palette.muted}; font-size: 12pt; margin: 0 0 7mm; }
.figures { display: flex; gap: 4mm; margin-bottom: 6mm; }
.figure { flex: 1; background: ${palette.soft}; border-radius: 4mm; padding: 4mm 5mm; }
.label { color: ${palette.muted}; font-size: 9pt; text-transform: uppercase; letter-spacing: 0.8px; }
.value { font-size: 20pt; font-weight: 700; margin-top: 1mm; }
.figure.accent .value { color: ${palette.accent}; }
.route { border-radius: 4mm; overflow: hidden; margin-bottom: 7mm; border: 1px solid ${palette.line}; }
.route svg, .route img { display: block; width: 100%; height: auto; }
.route.map { margin-bottom: 1.5mm; }
.credit { color: ${palette.muted}; font-size: 7.5pt; text-align: right; margin: 0 0 6mm; }
table { width: 100%; border-collapse: collapse; font-size: 11.5pt; }
th, td { text-align: left; vertical-align: top; padding: 3mm 0; border-bottom: 1px solid ${palette.line}; }
th { width: 38mm; color: ${palette.muted}; font-weight: 500; }
td.none { color: ${palette.muted}; }
h2 { font-size: 10pt; color: ${palette.muted}; text-transform: uppercase; letter-spacing: 0.8px; font-weight: 600; margin: 7mm 0 2mm; }
.note { white-space: pre-wrap; font-size: 11.5pt; line-height: 1.45; margin: 0; word-wrap: break-word; }
.foot { margin-top: 10mm; padding-top: 4mm; border-top: 1px solid ${palette.line}; color: ${palette.muted}; font-size: 9pt; line-height: 1.5; }
</style>
</head>
<body>
<div class="page">
<div class="top"><div class="brand"><div class="mark"></div>Rutsa</div><div class="kind">${escapeHtml(t("doc.kind"))}</div></div>
<h1>${escapeHtml(name)}</h1>
<p class="when">${escapeHtml(day)} · ${escapeHtml(times)}</p>
<div class="figures">
${figure(t("doc.distance"), km, true)}
${figure(t("doc.duration"), durationMs === null ? "–" : documentDuration(durationMs))}
</div>
${route === null ? "" : map === null ? `<div class="route">${route}</div>` : `<div class="route map">${route}</div><p class="credit">${escapeHtml(MAP_CREDIT)}</p>`}
<table>${rows.join("")}</table>
${note === "" ? "" : `<h2>${escapeHtml(t("details.note"))}</h2><p class="note">${escapeHtml(note)}</p>`}
<div class="foot">${escapeHtml(made)}<br>${escapeHtml(measured)}</div>
</div>
</body>
</html>
`;
  return { html, fileName: documentFileName(name, dayKey(trip.startedAt, timeZone)) };
}
