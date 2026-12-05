import { useEffect, useState } from "react";
import { watchPosition } from "../../native/position.ts";
import type { LngLat } from "../view/map-route.ts";

/**
 * The phone's position from the map's own updates (`native/position.ts`) while `watching`, `null`
 * before the first one and whenever it stops (G2). `watching` comes from `positionSource`: only
 * while the map is seen, the app is in front, location is allowed and no trip records.
 */
export function useWatchedPosition(watching: boolean): LngLat | null {
  const [position, setPosition] = useState<LngLat | null>(null);
  useEffect(() => {
    if (!watching) {
      setPosition(null);
      return;
    }
    return watchPosition(({ lon, lat }) =>
      setPosition((was) => (was !== null && was[0] === lon && was[1] === lat ? was : [lon, lat])),
    );
  }, [watching]);
  return position;
}
