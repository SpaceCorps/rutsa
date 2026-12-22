import * as Crypto from "expo-crypto";
import type { TripRepository } from "../core/repository.ts";
import { createPlaceStore, type PlaceRepository } from "../core/place-store.ts";
import { createSettings, type Settings } from "../core/settings.ts";
import { createSqlStore } from "../core/sql-store.ts";
import { openDatabase } from "./database.ts";

let store: Promise<TripRepository> | null = null;

/**
 * The trips over the encrypted database. The screens and the location task both call this: they
 * share one store and one connection in one process. A trip's id is a random UUID.
 *
 * After `mileage-app` (`src/native/store.ts`).
 */
export function getStore(): Promise<TripRepository> {
  store ??= openDatabase()
    .then(({ db }) => createSqlStore(db, { newId: () => Crypto.randomUUID() }))
    .catch((error: unknown) => {
      store = null;
      throw error;
    });
  return store;
}

/** The settings of the app, in the same database (`core/settings.ts`). */
export async function getSettings(): Promise<Settings> {
  return createSettings((await openDatabase()).db);
}

/** The saved places of the map, in the same database (`core/place-store.ts`, G4). */
export async function getPlaces(): Promise<PlaceRepository> {
  return createPlaceStore((await openDatabase()).db, {
    newId: () => Crypto.randomUUID(),
    now: Date.now,
  });
}

/** What the database says about itself: the SQLCipher version, and whether a stale file was replaced. */
export async function databaseInfo(): Promise<{
  cipherVersion: string;
  recoveredStaleFile: boolean;
}> {
  const { cipherVersion, recoveredStaleFile } = await openDatabase();
  return { cipherVersion, recoveredStaleFile };
}
