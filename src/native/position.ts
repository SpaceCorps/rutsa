import * as Location from "expo-location";

/**
 * The phone's position while the map is on the screen and no trip records (G2, docs/spec.md
 * 15.4): expo-location's updates in the foreground, at a high accuracy (a map in front of the driver
 * shows where they are, as other maps do; a balanced accuracy gives only the place of the network
 * on many phones and none on the emulator), every few seconds or metres. They stop when the map is left, the app goes to the background or a trip starts (whose
 * own updates give the position then, `ui/view/map-camera.ts`). The position is only drawn: it is
 * not stored and goes nowhere. Called only where location is already allowed; it never asks.
 */

/** A position for the map: longitude and latitude, and its radius in metres when known. */
export interface Position {
  lon: number;
  lat: number;
  accuracyM: number | null;
}

/** The options of the updates: the phone where it is, only while the map is seen. */
export const WATCH_OPTIONS = {
  accuracy: Location.Accuracy.High,
  timeInterval: 5000,
  distanceInterval: 10,
  // On Android expo-location would otherwise show the system's "Turn on location" dialog when the
  // updates start with location off: the map never asks, the status banner says what is off.
  mayShowUserSettingsDialog: false,
} as const;

/**
 * Starts the updates; each position goes to `onPosition`. Answers the function that stops them,
 * also before they have started. An error of the system (location switched off meanwhile) only
 * ends the updates: the map then shows no position, and the status banner says why.
 */
export function watchPosition(onPosition: (position: Position) => void): () => void {
  let stopped = false;
  let subscription: Location.LocationSubscription | null = null;
  Location.watchPositionAsync(
    WATCH_OPTIONS,
    (location) => {
      if (stopped) return;
      const { longitude, latitude, accuracy } = location.coords;
      onPosition({ lon: longitude, lat: latitude, accuracyM: accuracy ?? null });
    },
    () => undefined,
  ).then(
    (started) => {
      if (stopped) started.remove();
      else subscription = started;
    },
    () => undefined,
  );
  return () => {
    stopped = true;
    subscription?.remove();
    subscription = null;
  };
}
