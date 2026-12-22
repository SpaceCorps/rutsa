import * as Location from "expo-location";
import { LOCATION_TASK } from "./config.ts";

/**
 * Whether the updates are registered with the system. `false` while a trip records means they
 * were stopped. `true` does not mean that positions arrive: after a restart of the app the task
 * stays registered without its service; `recordingHealth` (`core/liveness.ts`) is the proof.
 */
export function updatesRegistered(): Promise<boolean> {
  return Location.hasStartedLocationUpdatesAsync(LOCATION_TASK);
}

/**
 * Stops the location updates when they are registered; nothing happens when they are not. Without
 * the texts of the notification (`recorder.ts`), so the headless task and the opening of the
 * database can reach it (`task-closure.test.ts`): the task stops the updates when no trip is open,
 * and the trips are erased only after they are stopped (issue #7).
 */
export async function stopUpdates(): Promise<void> {
  if (await updatesRegistered()) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  }
}
