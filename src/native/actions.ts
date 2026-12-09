import type { LatLon } from "@obop/trip-core";
import type { TripDetails } from "../core/details.ts";
import type { GapAnswer } from "../core/gaps.ts";
import { fillFromPlaces, type Place } from "../core/places.ts";
import { createRecording, type Ensured, type Recording } from "../core/recording.ts";
import type { ManualTrip, TripRepository } from "../core/repository.ts";
import { createSerial } from "../core/serial.ts";
import type { Trip } from "../core/types.ts";
import { emitChange } from "./bus.ts";
import { locationReadiness } from "./permissions.ts";
import { recordingLive, startRecording, stopRecording } from "./recorder.ts";
import { getPlaces, getStore } from "./store.ts";

export { CannotRecord } from "../core/recording.ts";

/**
 * What the buttons Start, Pause, Resume and Stop call, and the check of a recording when the app
 * opens: `core/recording.ts` over the store of the
 * phone, the location updates and the clock. After each action the open screens are told, also
 * when it failed, since a rollback changes the trips too.
 *
 * After `mileage-app` (`src/native/actions.ts`), without what talks to its server.
 */
// The actions run one after another (`core/serial.ts`): the check of a recording and a Start that
// goes on by itself both run when the app comes back to the front.
const serial = createSerial();

function run<T>(action: (recording: Recording) => Promise<T>): Promise<T> {
  return serial(async () => {
    try {
      const recording = createRecording({
        store: await getStore(),
        location: {
          readiness: locationReadiness,
          start: startRecording,
          stop: stopRecording,
          live: recordingLive,
        },
        now: Date.now,
      });
      return await action(recording);
    } finally {
      emitChange();
    }
  });
}

export function startTrip(): Promise<Trip> {
  return run((r) => r.start());
}

export function pauseTrip(tripId: string): Promise<Trip> {
  return run((r) => r.pause(tripId));
}

export function resumeTrip(tripId: string): Promise<Trip> {
  return run((r) => r.resume(tripId));
}

/**
 * Ends the trip, with the details typed at Stop when given (D4b). A start or an end near a saved
 * place fills From or To where they are empty (G4, `fillFromPlaces`); a failure there leaves the
 * trip ended as it is.
 */
export function stopTrip(tripId: string, details?: TripDetails): Promise<Trip> {
  return run(async (r) => {
    const ended = await r.stop(tripId, details);
    try {
      return await fillFromPlaces(await getStore(), await (await getPlaces()).listPlaces(), ended);
    } catch {
      return ended;
    }
  });
}

/** Starts the open trip again from now: the same trip and number, its positions cleared. */
export function restartTrip(tripId: string): Promise<Trip> {
  return run((r) => r.restart(tripId));
}

/** A change of the store alone, in the same queue, after which the open screens are told. */
function change<T>(work: (store: TripRepository) => Promise<T>): Promise<T> {
  return serial(async () => {
    try {
      return await work(await getStore());
    } finally {
      emitChange();
    }
  });
}

/** Changes the details of a trip that ended, from its screen (D6). */
export function updateTripDetails(tripId: string, details: TripDetails): Promise<Trip> {
  return change((store) => store.updateDetails(tripId, details));
}

/** Adds a trip typed by hand (D7), checked before (`core/manual.ts`). */
export function addManualTrip(input: ManualTrip): Promise<Trip> {
  return change((store) => store.addManualTrip(input));
}

/**
 * The driver's answer to a gap in a recording: Don't count (G6), or the way marked across it
 * (G6b), whose km then count in the trip.
 */
export function answerGap(
  tripId: string,
  seq: number,
  answer: GapAnswer,
  way?: readonly LatLon[],
): Promise<void> {
  return change((store) => store.answerGap(tripId, seq, answer, way));
}

/** Deletes a trip that ended, with its positions, from its screen (D6). */
export function deleteTrip(tripId: string): Promise<void> {
  return change((store) => store.deleteTrip(tripId));
}

/**
 * Starts the recording of the open trip again after the app's process was ended, or stops updates
 * that run without a recording trip (`Recording.ensure`). Called when the app opens and whenever
 * it comes back to the front, where updates that still run are left alone; `force` is the
 * driver's Restart of a recording that seems stuck, which starts them again in any case.
 */
export function ensureRecording(options: { force?: boolean } = {}): Promise<Ensured> {
  return run((r) => r.ensure(options));
}

/** A change of the saved places, in the same queue, after which the open screens are told (G4). */
function placeChange<T>(work: () => Promise<T>): Promise<T> {
  return serial(async () => {
    try {
      return await work();
    } finally {
      emitChange("places");
    }
  });
}

/** Saves a place picked on the map under the name typed (`core/place-store.ts`). */
export function savePlace(name: string, lat: number, lon: number): Promise<Place> {
  return placeChange(async () => (await getPlaces()).addPlace(name, lat, lon));
}

/** Deletes a saved place. */
export function deletePlace(id: string): Promise<void> {
  return placeChange(async () => (await getPlaces()).deletePlace(id));
}
