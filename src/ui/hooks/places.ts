import { useEffect, useState } from "react";
import type { Place } from "../../core/places.ts";
import { onChange } from "../../native/bus.ts";
import { getPlaces } from "../../native/store.ts";

/** The saved places (G4), read at once and again whenever one is added or deleted. */
export function usePlaces(): readonly Place[] {
  const [places, setPlaces] = useState<readonly Place[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () => {
      getPlaces()
        .then((repository) => repository.listPlaces())
        .then(
          (read) => alive && setPlaces(read),
          () => undefined,
        );
    };
    load();
    const off = onChange((change) => {
      if (change === "places") load();
    });
    return () => {
      alive = false;
      off();
    };
  }, []);
  return places;
}
