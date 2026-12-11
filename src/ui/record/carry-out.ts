import {
  CannotRecord,
  ensureRecording,
  restartTrip,
  resumeTrip,
  startTrip,
} from "../../native/actions.ts";
import { getStore } from "../../native/store.ts";
import type { Route } from "../view/router.ts";

export type Next = Extract<Route, { name: "permissions" }>["next"];

/**
 * What the driver was doing when the way led to the permissions, done once the phone can record: a
 * new trip, the paused one going on, the recording of the open trip started again (the warning's
 * Restart, the trip kept), or the open trip started again from now (the small Restart, confirmed,
 * its positions and km cleared). A phone that still cannot record throws `CannotRecord` in each
 * case, and the screen shows what stands in the way. A trip that was stopped meanwhile is left as
 * it is.
 */
export async function carryOut(next: Next): Promise<void> {
  switch (next) {
    case "start":
      await startTrip();
      return;
    case "resume": {
      const active = await (await getStore()).activeTrip();
      if (active?.state === "paused") await resumeTrip(active.id);
      return;
    }
    case "restart": {
      const ensured = await ensureRecording({ force: true });
      if (ensured.kind === "blocked") throw new CannotRecord(ensured.reason);
      return;
    }
    case "restart_trip": {
      const active = await (await getStore()).activeTrip();
      if (active !== null) await restartTrip(active.id);
      return;
    }
    case "locate":
      // Nothing to start: the map shows the position once location is allowed (G2b).
      return;
  }
}
