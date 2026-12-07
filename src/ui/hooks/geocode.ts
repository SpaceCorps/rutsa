import type { LatLon } from "@obop/trip-core";
import { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard } from "react-native";
import { SEARCH_MIN_CHARS, type GeoResult } from "../../core/geocode.ts";
import type { Place } from "../../core/places.ts";
import { formatKm } from "../../core/present.ts";
import { LANGUAGE, t } from "../../i18n/index.ts";
import { searchNote, searchRows, type MapSearch } from "../view/search-view.ts";
import { addressAt, searchPlaces } from "../../native/geocoder.ts";

/** How long the typing must rest before a search goes out: one search for a word, not a letter. */
export const SEARCH_PAUSE_MS = 350;

/** Where a search stands. */
export type SearchState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "done"; results: GeoResult[] }
  | { status: "offline" }
  | { status: "failed" };

/**
 * The search of the map as the driver types (G5): once the text has `SEARCH_MIN_CHARS` and the
 * typing rests for `SEARCH_PAUSE_MS`, one request near the middle of the map; a newer text cancels
 * the request before it. The middle is read when the request goes out, so moving the map does not
 * search again.
 */
export function useSearch(typed: string, near: () => LatLon | null): SearchState {
  const [state, setState] = useState<SearchState>({ status: "idle" });
  const nearRef = useRef(near);
  nearRef.current = near;
  useEffect(() => {
    const text = typed.trim();
    if (text.length < SEARCH_MIN_CHARS) {
      setState({ status: "idle" });
      return;
    }
    const controller = new AbortController();
    setState({ status: "loading" });
    const timer = setTimeout(() => {
      void searchPlaces(text, nearRef.current(), LANGUAGE, controller.signal).then((answer) => {
        if (answer.kind === "aborted") return;
        setState(
          answer.kind === "ok"
            ? { status: "done", results: answer.results }
            : answer.kind === "offline"
              ? { status: "offline" }
              : { status: "failed" },
        );
      });
    }, SEARCH_PAUSE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [typed]);
  return state;
}

/** Where the address of a pin stands. */
export type AddressState =
  | { status: "none" }
  | { status: "loading" }
  | { status: "done"; result: GeoResult | null };

/**
 * The address of a pin dropped by a long press (G5), asked for at once; `none` without a pin, and
 * when it could not be had (no network, a refusal): the card then just shows no address.
 */
export function useAddress(at: LatLon | null): AddressState {
  const [state, setState] = useState<AddressState>({ status: "none" });
  const lat = at?.lat;
  const lon = at?.lon;
  useEffect(() => {
    if (lat === undefined || lon === undefined) {
      setState({ status: "none" });
      return;
    }
    const controller = new AbortController();
    setState({ status: "loading" });
    void addressAt({ lat, lon }, LANGUAGE, controller.signal).then((answer) => {
      if (answer.kind === "aborted") return;
      setState(
        answer.kind === "ok"
          ? { status: "done", result: answer.results[0] ?? null }
          : { status: "none" },
      );
    });
    return () => controller.abort();
  }, [lat, lon]);
  return state;
}

/**
 * The search of a map (G5, and on the map of Manual add, G5b): open or folded, what is typed, the
 * middle of the map near which it looks (kept by `onCameraChange`), and the rows: the saved places
 * whose name holds the text, then what the geocoder found. Closing it folds the keyboard and
 * forgets the text.
 */
export function useMapSearch(places: readonly Place[]): MapSearch {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const middle = useRef<readonly [number, number] | null>(null);
  const near = () =>
    middle.current === null ? null : { lat: middle.current[1], lon: middle.current[0] };
  const search = useSearch(typed, near);
  const words = {
    saved: t("search.saved"),
    km: (metres: number) => formatKm(metres, LANGUAGE),
    searching: t("search.searching"),
    offline: t("search.offline"),
    failed: t("search.failed"),
    nothing: t("search.nothing"),
  };
  const rows = open ? searchRows(typed, places, search, near(), words) : [];
  const close = useCallback(() => {
    Keyboard.dismiss();
    setOpen(false);
    setTyped("");
  }, []);
  const show = useCallback(() => setOpen(true), []);
  const onCameraChange = useCallback((center: readonly [number, number]) => {
    middle.current = center;
  }, []);
  return {
    open,
    show,
    close,
    typed,
    type: setTyped,
    rows,
    note: searchNote(search, rows, words),
    onCameraChange,
  };
}
