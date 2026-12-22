import * as Crypto from "expo-crypto";
import * as SQLite from "expo-sqlite";
import { identity } from "../../config/identity.ts";
import {
  createDatabaseGate,
  eraseDatabaseAndKey,
  openDatabase as openWith,
  type FileHandle,
  type Opened,
  type OpenPorts,
} from "../core/open-db.ts";
import type { SqlValue } from "../core/sql.ts";
import { keychain } from "./keychain.ts";
import { stopUpdates } from "./updates.ts";

const hex = (bytes: Uint8Array): string =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

const { databaseFile, databaseKey } = identity.storage;

/**
 * The parts of the phone that `openDatabase` (`core/open-db.ts`, where the procedure and its tests
 * are) needs: expo-sqlite with SQLCipher (`app.config.ts`), the secure store, and 32 random bytes
 * from expo-crypto. The key is never logged.
 *
 * After `mileage-app` (`src/native/database.ts`).
 */
const ports: OpenPorts = {
  secrets: keychain,
  randomKey: async () => hex(await Crypto.getRandomBytesAsync(32)),
  openFile: async (): Promise<FileHandle> => {
    const sqlite = await SQLite.openDatabaseAsync(databaseFile);
    return {
      exec: (sql) => sqlite.execAsync(sql),
      run: async (sql, params) => {
        await sqlite.runAsync(sql, params as SqlValue[]);
      },
      all: (sql, params) => sqlite.getAllAsync<Record<string, SqlValue>>(sql, params as SqlValue[]),
      close: () => sqlite.closeAsync(),
    };
  },
  deleteFile: () => SQLite.deleteDatabaseAsync(databaseFile),
};

// The location updates are stopped before an erase, so no delivery opens the file meanwhile
// (`createDatabaseGate`, issue #7).
const gate = createDatabaseGate({
  open: () => openWith(ports, databaseKey),
  erase: () =>
    eraseDatabaseAndKey(
      { deleteFile: () => SQLite.deleteDatabaseAsync(databaseFile), secrets: keychain },
      databaseKey,
    ),
  stopUpdates,
});

/**
 * The one connection of this process, opened on first use and opened again after a failed try. The
 * location task and the screens share it; while the trips are erased it waits.
 */
export function openDatabase(): Promise<Opened> {
  return gate.open();
}

/**
 * Erases the database file and its key after an open failed (the screen of the failure): the next
 * `openDatabase` makes a new key and an empty file. The trips on this phone are gone for good.
 *
 * After `eraseDatabase` of `mileage-app` (`src/native/database.ts`), with the updates stopped
 * first and the opens held until it is done.
 */
export function eraseDatabase(): Promise<void> {
  return gate.erase();
}
