import { foldName, placeName, PlaceNameTaken, type Place } from "./places.ts";
import type { SqlDb } from "./sql.ts";

/** The saved places in the table `place` of the encrypted file (`schema.ts`, migration 8). */
export interface PlaceRepository {
  /** Every place, by name. */
  listPlaces(): Promise<Place[]>;
  /**
   * Saves a place under `typed` (trimmed). Throws `PlaceNameInvalid` for an empty or too long name
   * and `PlaceNameTaken` when another place has it, whatever its capitals.
   */
  addPlace(typed: string, lat: number, lon: number): Promise<Place>;
  /** Deletes a place; one that is not there is no error. */
  deletePlace(id: string): Promise<void>;
}

interface PlaceRow {
  id: string;
  name: string;
  lat: number;
  lon: number;
  created_at: number;
}

const placeOf = (row: PlaceRow): Place => ({
  id: row.id,
  name: row.name,
  lat: row.lat,
  lon: row.lon,
  createdAt: row.created_at,
});

export function createPlaceStore(
  db: SqlDb,
  options: { newId: () => string; now: () => number },
): PlaceRepository {
  return {
    async listPlaces() {
      const rows = await db.all<PlaceRow>(
        "SELECT id, name, lat, lon, created_at FROM place ORDER BY folded, id",
      );
      return rows.map(placeOf);
    },

    addPlace(typed, lat, lon) {
      let name: string;
      try {
        name = placeName(typed);
      } catch (e) {
        return Promise.reject(e);
      }
      return db.transaction(async (tx) => {
        // Whatever its capitals, in every alphabet: "örebro" is taken by "Örebro" (issue #13).
        const folded = foldName(name);
        const taken = await tx.one<{ name: string }>("SELECT name FROM place WHERE folded = ?", [
          folded,
        ]);
        if (taken !== null) throw new PlaceNameTaken(taken.name);
        const row: PlaceRow = { id: options.newId(), name, lat, lon, created_at: options.now() };
        await tx.run(
          "INSERT INTO place (id, name, folded, lat, lon, created_at) VALUES (?, ?, ?, ?, ?, ?)",
          [row.id, row.name, folded, row.lat, row.lon, row.created_at],
        );
        return placeOf(row);
      });
    },

    async deletePlace(id) {
      await db.run("DELETE FROM place WHERE id = ?", [id]);
    },
  };
}
