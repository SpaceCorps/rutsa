import type { LatLon } from "@obop/trip-core";
import { readPhoton, reverseUrl, searchUrl, type GeoResult } from "../core/geocode.ts";

/**
 * The geocoder of the map (G5, docs/spec.md 15.4): the public Photon server of komoot, free and
 * without a key, for search as one types and the address of a dropped pin. It asks for fair use
 * and may throttle or stop without notice, so its address is here only; before the public release
 * it moves to a Photon server of our own, which answers the same. What is sent: the typed text,
 * the middle of the map and the language for a search, the point of a pin for its address. Never a
 * position of a trip.
 */
export const PHOTON_URL = "https://photon.komoot.io";

/** How long an answer is waited for. */
export const GEOCODER_TIMEOUT_MS = 8000;

/** The app, named for the server; nothing about the driver or the phone. */
const HEADERS = {
  Accept: "application/json",
  "User-Agent": "Rutsa (https://github.com/SpaceCorps/rutsa)",
};

/**
 * What the geocoder answered: results, no network (or no answer in time), or an answer it could
 * not give (a refusal, a server error). A request cancelled by the caller answers `aborted`.
 */
export type GeoAnswer =
  | { kind: "ok"; results: GeoResult[] }
  | { kind: "offline" }
  | { kind: "failed" }
  | { kind: "aborted" };

async function ask(url: string, signal: AbortSignal): Promise<GeoAnswer> {
  if (signal.aborted) return { kind: "aborted" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GEOCODER_TIMEOUT_MS);
  const cancel = () => controller.abort();
  signal.addEventListener("abort", cancel);
  try {
    const response = await fetch(url, { headers: HEADERS, signal: controller.signal });
    // Cancelled while the answer came: the caller has moved on, and its newer request must not be
    // overwritten by this one (issue #8). An answer already read is not cancelled by `fetch`.
    if (signal.aborted) return { kind: "aborted" };
    if (!response.ok) return { kind: "failed" };
    const body: unknown = await response.json();
    if (signal.aborted) return { kind: "aborted" };
    return { kind: "ok", results: readPhoton(body) };
  } catch {
    if (signal.aborted) return { kind: "aborted" };
    // No network, or no answer in time: the same for the driver.
    return { kind: "offline" };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}

/** A search for what the driver typed, the places near `near` first. */
export function searchPlaces(
  typed: string,
  near: LatLon | null,
  language: string,
  signal: AbortSignal,
): Promise<GeoAnswer> {
  return ask(searchUrl(PHOTON_URL, typed, near, language), signal);
}

/** The address at a point the driver dropped a pin on. */
export function addressAt(at: LatLon, language: string, signal: AbortSignal): Promise<GeoAnswer> {
  return ask(reverseUrl(PHOTON_URL, at, language), signal);
}
