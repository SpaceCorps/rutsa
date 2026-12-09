import type { LatLon } from "@obop/trip-core";
import { useEffect, useRef, useState } from "react";
import type { Gap } from "../../core/gaps.ts";
import type { TripProgress } from "../../core/progress.ts";
import { startProgressReader } from "../../core/progress-reader.ts";
import type { TripRepository } from "../../core/repository.ts";
import type { Trip } from "../../core/types.ts";
import { onChange } from "../../native/bus.ts";
import { lastPosition, type LngLat, type RoutePoint } from "../view/map-route.ts";
import { useActive } from "./phone.ts";

export interface Trips {
  /** Newest first. */
  trips: Trip[];
  /** The trip that records or is paused. */
  active: Trip | null;
  /** The trips have been read at least once. */
  loaded: boolean;
}

/**
 * The trips last read, by store: a screen that opens shows them at once and the fresh read
 * replaces them, so it never flashes empty (a trip's screen showed its bare frame while the list
 * was read again).
 */
const lastRead = new WeakMap<TripRepository, Trips>();

/**
 * The trips on this phone; read again whenever the bus says that a trip changed (`trips`), not for
 * the positions the location task stores (`fixes`), which change no list.
 */
export function useTrips(store: TripRepository): Trips {
  const [state, setState] = useState<Trips>(
    () => lastRead.get(store) ?? { trips: [], active: null, loaded: false },
  );
  useEffect(() => {
    let alive = true;
    const load = () => {
      Promise.all([store.listTrips(), store.activeTrip()]).then(
        ([trips, active]) => {
          const read = { trips, active, loaded: true };
          lastRead.set(store, read);
          if (alive) setState(read);
        },
        () => alive && setState((s) => ({ ...s, loaded: true })),
      );
    };
    load();
    const off = onChange((change) => {
      if (change === "trips") load();
    });
    return () => {
      alive = false;
      off();
    };
  }, [store]);
  return state;
}

/**
 * The count of the open trip (`TripRepository.progress`): read at once and when positions are
 * stored, at most every few seconds (`core/progress-reader.ts`), and at once again when the state
 * of the trip changes (Pause, Resume), whose time it changes. Not read while the app is in the
 * background (the reads of every position of a long trip would run all through a drive with the
 * screen off), and read at once on the return. `null` until it was read, and without a trip; the
 * count of the same trip stays on screen while it is read again.
 */
export function useProgress(
  store: TripRepository,
  tripId: string | null,
  state: string | null,
): TripProgress | null {
  const active = useActive();
  const [progress, setProgress] = useState<TripProgress | null>(null);
  const shownFor = useRef<string | null>(null);
  useEffect(() => {
    if (shownFor.current !== tripId) setProgress(null);
    shownFor.current = tripId;
    return startProgressReader<TripProgress | null>({
      id: active ? tripId : null,
      read: (id) => store.progress(id),
      subscribe: onChange,
      clock: () => Date.now(),
      set: setProgress,
      setTimeout: (run, ms) => setTimeout(run, ms),
      clearTimeout: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
    });
  }, [store, tripId, state, active]);
  return progress;
}

/**
 * The stored positions of the open trip, for its route on the map (G2): read as its count is, at
 * once and when positions are stored, at most every few seconds (`core/progress-reader.ts`), and
 * not while the app is in the background. Empty without an open trip; the positions of the same
 * trip stay on the map while they are read again.
 */
export function useRoute(
  store: TripRepository,
  tripId: string | null,
  state: string | null,
): readonly RoutePoint[] {
  const active = useActive();
  const [points, setPoints] = useState<readonly RoutePoint[]>([]);
  const shownFor = useRef<string | null>(null);
  useEffect(() => {
    if (shownFor.current !== tripId) setPoints([]);
    shownFor.current = tripId;
    return startProgressReader<readonly RoutePoint[]>({
      id: active ? tripId : null,
      read: (id) => store.points(id),
      subscribe: onChange,
      clock: () => Date.now(),
      set: setPoints,
      setTimeout: (run, ms) => setTimeout(run, ms),
      clearTimeout: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
    });
  }, [store, tripId, state, active]);
  return points;
}

/**
 * The gaps in the recording of a trip (G6, `core/gaps.ts`), read as its route is: at once and when
 * positions are stored or an answer is given, at most every few seconds, not in the background. A
 * gap is found by the first position after a restart, so the open trip gets one while it records.
 * Empty without a trip and until they were read.
 */
export function useGaps(
  store: TripRepository,
  tripId: string | null,
  state: string | null,
): readonly Gap[] {
  const active = useActive();
  const [gaps, setGaps] = useState<readonly Gap[]>([]);
  const shownFor = useRef<string | null>(null);
  useEffect(() => {
    if (shownFor.current !== tripId) setGaps([]);
    shownFor.current = tripId;
    return startProgressReader<readonly Gap[]>({
      id: active ? tripId : null,
      read: (id) => store.gaps(id),
      subscribe: onChange,
      clock: () => Date.now(),
      set: setGaps,
      setTimeout: (run, ms) => setTimeout(run, ms),
      clearTimeout: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
    });
  }, [store, tripId, state, active]);
  return gaps;
}

/**
 * The route a trip added by hand was marked with (G4c), read once for each trip: it does not
 * change once the trip is saved. Empty for a recorded trip, for one added by hand before G4c, and
 * until it was read.
 */
export function useMarks(store: TripRepository, tripId: string | null): readonly LatLon[] {
  const [marks, setMarks] = useState<readonly LatLon[]>([]);
  useEffect(() => {
    let alive = true;
    setMarks([]);
    if (tripId === null) return;
    store.marks(tripId).then(
      (read) => alive && setMarks(read),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [store, tripId]);
  return marks;
}

/**
 * The newest stored position of a trip that ended, read once for each trip: where the map opens
 * when the phone's own position is not known (`openingView`). `null` for a trip added by hand, which
 * has no positions, and until it was read.
 */
export function useLastPlace(store: TripRepository, tripId: string | null): LngLat | null {
  const [place, setPlace] = useState<LngLat | null>(null);
  useEffect(() => {
    let alive = true;
    if (tripId === null) {
      setPlace(null);
      return;
    }
    store.points(tripId).then(
      (points) => alive && setPlace(lastPosition(points)),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [store, tripId]);
  return place;
}
