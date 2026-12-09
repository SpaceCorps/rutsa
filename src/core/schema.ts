import type { SqlDb, SqlTx } from "./sql.ts";

/**
 * The tables of the trip store and how a database on a phone is brought up to date.
 *
 * The version of the tables is SQLite's own `PRAGMA user_version`: 0 in a new file, then the
 * version of the last migration that ran. A newer build adds a migration with the next number; it
 * runs once, on the first start of that build, and keeps every trip already on the phone. A file
 * whose version is higher than this build knows (the app was downgraded) is refused rather than
 * written to.
 *
 * Every table is STRICT (a column only takes its own type) and the rules that keep a trip sound
 * are CHECK constraints, so a bug in the store cannot write a trip that makes no sense. Foreign
 * keys must be switched on for each connection (`PRAGMA foreign_keys = ON`, see
 * `test-support/memory-db.ts` and `native/database.ts`); without it deleting a trip would leave
 * its points behind.
 *
 * After the idea of `mileage-app` (`src/core/schema.ts`): a version and ordered migrations, without
 * its module manager, which serves several modules in one host database.
 */

export interface Migration {
  /** 1, 2, 3 ... with no gaps. */
  readonly version: number;
  readonly description: string;
  /** Runs inside the transaction of `migrate`; only the `tx` given may be used. */
  up(tx: SqlTx): Promise<void>;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    description: "trips and their points",
    up: async (tx) => {
      await tx.exec(`
        CREATE TABLE trip (
          id TEXT PRIMARY KEY NOT NULL,
          state TEXT NOT NULL CHECK (state IN ('recording', 'paused', 'ended')),
          source TEXT NOT NULL CHECK (source IN ('recorded', 'manual')),
          started_at INTEGER NOT NULL,
          ended_at INTEGER,
          distance_m REAL CHECK (distance_m IS NULL OR distance_m >= 0),
          segment INTEGER NOT NULL DEFAULT 1 CHECK (segment >= 1),
          from_text TEXT,
          to_text TEXT,
          note TEXT,
          -- An ended trip has an end, and only an ended trip has one.
          CHECK ((state = 'ended') = (ended_at IS NOT NULL)),
          CHECK (ended_at IS NULL OR ended_at >= started_at),
          -- A trip added by hand is ended when it is saved and has the distance the driver typed.
          CHECK (source = 'recorded' OR (state = 'ended' AND distance_m IS NOT NULL))
        ) STRICT
      `);
      // At most one trip is recording or paused. The indexed expression is true for every row the
      // index holds, so a second such row has the same key and is refused.
      await tx.exec(`
        CREATE UNIQUE INDEX trip_one_active ON trip ((state IN ('recording', 'paused')))
        WHERE state IN ('recording', 'paused')
      `);
      // The list by day and the totals of a day or a month read trips by their start.
      await tx.exec("CREATE INDEX trip_started ON trip (started_at)");
      await tx.exec(`
        CREATE TABLE point (
          trip_id TEXT NOT NULL REFERENCES trip (id) ON DELETE CASCADE,
          seq INTEGER NOT NULL CHECK (seq >= 1),
          segment INTEGER NOT NULL CHECK (segment >= 1),
          t INTEGER NOT NULL,
          lat REAL NOT NULL CHECK (lat BETWEEN -90 AND 90),
          lon REAL NOT NULL CHECK (lon BETWEEN -180 AND 180),
          accuracy_m REAL CHECK (accuracy_m IS NULL OR accuracy_m >= 0),
          speed_mps REAL CHECK (speed_mps IS NULL OR speed_mps >= 0),
          -- The same position cannot be stored twice in a trip.
          PRIMARY KEY (trip_id, seq)
        ) STRICT, WITHOUT ROWID
      `);
      // At Stop the distance is computed segment by segment.
      await tx.exec("CREATE INDEX point_segment ON point (trip_id, segment)");
    },
  },
  {
    version: 2,
    description: "the start of each segment of a recorded trip",
    up: async (tx) => {
      // A segment starts at Start or at a Resume. A position older than the start of its segment
      // (by more than `EARLY_FIX_MS`) is not stored: after Resume the phone often hands over first
      // the cached position of the place where the trip paused, and the jump from there would
      // count the road driven during the pause.
      await tx.exec(`
        CREATE TABLE segment (
          trip_id TEXT NOT NULL REFERENCES trip (id) ON DELETE CASCADE,
          segment INTEGER NOT NULL CHECK (segment >= 1),
          started_at INTEGER NOT NULL,
          PRIMARY KEY (trip_id, segment)
        ) STRICT, WITHOUT ROWID
      `);
      // The trips recorded before this version did not keep the time of a Resume: each of their
      // segments starts with the trip, which is the rule they were recorded under. A trip added by
      // hand has no positions and no segments.
      await tx.exec(`
        WITH RECURSIVE s (trip_id, n, segments, trip_start) AS (
          SELECT id, 1, segment, started_at FROM trip WHERE source = 'recorded'
          UNION ALL
          SELECT trip_id, n + 1, segments, trip_start FROM s WHERE n < segments
        )
        INSERT INTO segment (trip_id, segment, started_at) SELECT trip_id, n, trip_start FROM s
      `);
    },
  },
  {
    version: 3,
    description: "the settings of the app",
    up: async (tx) => {
      // What the app remembers about the driver's choices (`core/settings.ts`): for now when the
      // explanation of the location was read; later the app lock and the language. It is in the
      // encrypted file, and goes with the trips.
      await tx.exec(`
        CREATE TABLE meta (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        ) STRICT, WITHOUT ROWID
      `);
    },
  },
  {
    version: 4,
    description: "the end of each segment of a recorded trip",
    up: async (tx) => {
      // A segment ends at Pause or Stop; the time of a trip is the sum of its segments, so the
      // clock on the home screen stands while the trip is paused.
      await tx.exec(`
        ALTER TABLE segment ADD COLUMN ended_at INTEGER
          CHECK (ended_at IS NULL OR ended_at >= started_at)
      `);
      // Before this version the moment of a Pause was not kept. A segment the trip went on from
      // ends at its newest position (else at its start); the last segment of an ended trip ends
      // with the trip; the open segment of a trip that records stays open.
      await tx.exec(`
        UPDATE segment SET ended_at = MAX(started_at, COALESCE(
          (SELECT MAX(p.t) FROM point p WHERE p.trip_id = segment.trip_id AND p.segment = segment.segment),
          started_at))
        WHERE segment < (SELECT t.segment FROM trip t WHERE t.id = segment.trip_id)
      `);
      await tx.exec(`
        UPDATE segment SET ended_at = MAX(started_at, (SELECT t.ended_at FROM trip t WHERE t.id = segment.trip_id))
        WHERE ended_at IS NULL
          AND (SELECT t.state FROM trip t WHERE t.id = segment.trip_id) = 'ended'
      `);
      // A trip paused before this version: its current segment ends at its newest position.
      await tx.exec(`
        UPDATE segment SET ended_at = MAX(started_at, COALESCE(
          (SELECT MAX(p.t) FROM point p WHERE p.trip_id = segment.trip_id AND p.segment = segment.segment),
          started_at))
        WHERE ended_at IS NULL
          AND (SELECT t.state FROM trip t WHERE t.id = segment.trip_id) = 'paused'
      `);
    },
  },
  {
    version: 5,
    description: "the name of a trip",
    up: async (tx) => {
      // What the driver calls a trip ("Meeting with the customer"), typed at Stop or later; the
      // trips before this version have none.
      await tx.exec("ALTER TABLE trip ADD COLUMN name TEXT");
    },
  },
  {
    version: 6,
    description: "the number of a trip",
    up: async (tx) => {
      // A trip without a name is called by its number ("Untitled trip 12", D6). The number is
      // given once, when the trip is made, one more than the highest, and never changes, so a trip
      // keeps its name when others are added or deleted. The trips before this version are
      // numbered in the order of their start.
      await tx.exec(
        "ALTER TABLE trip ADD COLUMN number INTEGER CHECK (number IS NULL OR number >= 1)",
      );
      await tx.exec(`
        UPDATE trip SET number = (
          SELECT COUNT(*) FROM trip AS earlier
          WHERE earlier.started_at < trip.started_at
             OR (earlier.started_at = trip.started_at AND earlier.id <= trip.id)
        )
      `);
      await tx.exec("CREATE UNIQUE INDEX trip_number ON trip (number)");
    },
  },
  {
    version: 7,
    description: "numbers only for trips without a name",
    up: async (tx) => {
      // The number of version 6 counted every trip; the driver counts the untitled ones only
      // ("Untitled trip 31" after 30, whatever trips with a name lie between). A trip that gets a
      // name gives its number up; a new trip without one, or one whose name is cleared, gets one
      // more than the highest number held (`sql-store.ts`). The untitled trips of version 6 are
      // numbered again in the order of their start.
      await tx.exec("DROP INDEX IF EXISTS trip_number");
      await tx.exec("UPDATE trip SET number = NULL WHERE name IS NOT NULL");
      await tx.exec(`
        UPDATE trip SET number = (
          SELECT COUNT(*) FROM trip AS earlier
          WHERE earlier.name IS NULL
            AND (earlier.started_at < trip.started_at
              OR (earlier.started_at = trip.started_at AND earlier.id <= trip.id))
        )
        WHERE name IS NULL
      `);
      await tx.exec("CREATE UNIQUE INDEX trip_number ON trip (number) WHERE number IS NOT NULL");
    },
  },
  {
    version: 8,
    description: "saved places",
    up: async (tx) => {
      // The places the driver saved on the map (G4, docs/spec.md 15.4): a name and where it is. A
      // name is held once whatever its capitals ("Office" and "office" are one place), so a trip's
      // From and To can be matched to a place later. In the same encrypted file as the trips.
      await tx.exec(`
        CREATE TABLE place (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80 AND name = trim(name)),
          lat REAL NOT NULL CHECK (lat BETWEEN -90 AND 90),
          lon REAL NOT NULL CHECK (lon BETWEEN -180 AND 180),
          created_at INTEGER NOT NULL
        ) STRICT
      `);
      await tx.exec("CREATE UNIQUE INDEX place_name ON place (name COLLATE NOCASE)");
    },
  },
  {
    version: 9,
    description: "the route marked by hand for a trip added by hand",
    up: async (tx) => {
      // The points of the route a trip added by hand was marked with on the map (G4c, docs/spec.md
      // 15.4), in order: From first, To last, the points on the way between. Its km are the length
      // of the line through them. Not positions of a recording: no time, no segment, no accuracy,
      // so not in `point`. They go with their trip.
      await tx.exec(`
        CREATE TABLE trip_mark (
          trip_id TEXT NOT NULL REFERENCES trip (id) ON DELETE CASCADE,
          seq INTEGER NOT NULL CHECK (seq >= 1),
          lat REAL NOT NULL CHECK (lat BETWEEN -90 AND 90),
          lon REAL NOT NULL CHECK (lon BETWEEN -180 AND 180),
          PRIMARY KEY (trip_id, seq)
        ) STRICT, WITHOUT ROWID
      `);
    },
  },
  {
    version: 10,
    description: "the restarts of a recording and the gaps they leave",
    up: async (tx) => {
      // Each time the app started the recording of a trip again after the phone had ended it
      // (`Recording.ensure` answers `restarted`; G6, docs/spec.md 15.4): in which segment, when, and
      // the last position the segment had then (`before_seq`, none when it had none). It waits for
      // the next position: when that is `GAP_M` or more from `before_seq` (`core/gaps.ts`) it is
      // kept as `after_seq` and the row is a gap, which the distance does not cross and the driver
      // answers (`answer`); nearer, the row is deleted. A row still waiting at Pause or Stop goes.
      await tx.exec(`
        CREATE TABLE recovery (
          trip_id TEXT NOT NULL REFERENCES trip (id) ON DELETE CASCADE,
          seq INTEGER NOT NULL CHECK (seq >= 1),
          segment INTEGER NOT NULL CHECK (segment >= 1),
          restarted_at INTEGER NOT NULL,
          before_seq INTEGER CHECK (before_seq IS NULL OR before_seq >= 1),
          after_seq INTEGER,
          answer TEXT CHECK (answer IS NULL OR answer IN ('skip')),
          -- A gap lies between two positions, the second stored after the first.
          CHECK (after_seq IS NULL OR (before_seq IS NOT NULL AND after_seq > before_seq)),
          -- Only a gap is answered.
          CHECK (answer IS NULL OR after_seq IS NOT NULL),
          PRIMARY KEY (trip_id, seq)
        ) STRICT, WITHOUT ROWID
      `);
    },
  },
  {
    version: 11,
    description: "the way marked across a gap in a recording",
    up: async (tx) => {
      // The second answer to a gap (G6b, docs/spec.md 15.4): the way the driver marked on the map
      // across it, counted in the trip. SQLite cannot change a CHECK, so `recovery` is built again
      // with `marked` among its answers, its rows kept. The points marked between the two
      // positions of a gap, in order, go in `gap_mark`, with their gap and with their trip.
      await tx.exec(`
        CREATE TABLE recovery_11 (
          trip_id TEXT NOT NULL REFERENCES trip (id) ON DELETE CASCADE,
          seq INTEGER NOT NULL CHECK (seq >= 1),
          segment INTEGER NOT NULL CHECK (segment >= 1),
          restarted_at INTEGER NOT NULL,
          before_seq INTEGER CHECK (before_seq IS NULL OR before_seq >= 1),
          after_seq INTEGER,
          answer TEXT CHECK (answer IS NULL OR answer IN ('skip', 'marked')),
          CHECK (after_seq IS NULL OR (before_seq IS NOT NULL AND after_seq > before_seq)),
          CHECK (answer IS NULL OR after_seq IS NOT NULL),
          PRIMARY KEY (trip_id, seq)
        ) STRICT, WITHOUT ROWID
      `);
      await tx.exec(`
        INSERT INTO recovery_11 (trip_id, seq, segment, restarted_at, before_seq, after_seq, answer)
          SELECT trip_id, seq, segment, restarted_at, before_seq, after_seq, answer FROM recovery
      `);
      await tx.exec("DROP TABLE recovery");
      await tx.exec("ALTER TABLE recovery_11 RENAME TO recovery");
      await tx.exec(`
        CREATE TABLE gap_mark (
          trip_id TEXT NOT NULL,
          gap_seq INTEGER NOT NULL,
          seq INTEGER NOT NULL CHECK (seq >= 1),
          lat REAL NOT NULL CHECK (lat BETWEEN -90 AND 90),
          lon REAL NOT NULL CHECK (lon BETWEEN -180 AND 180),
          PRIMARY KEY (trip_id, gap_seq, seq),
          FOREIGN KEY (trip_id, gap_seq) REFERENCES recovery (trip_id, seq) ON DELETE CASCADE
        ) STRICT, WITHOUT ROWID
      `);
    },
  },
];

/** The version of the tables this build works with. */
export const SCHEMA_VERSION = latestVersion(MIGRATIONS);

/** A database this build cannot use, or a list of migrations that is not in order. */
export class SchemaError extends Error {
  override name = "SchemaError";
}

function latestVersion(migrations: readonly Migration[]): number {
  return migrations.length === 0 ? 0 : (migrations[migrations.length - 1]?.version ?? 0);
}

function checkOrder(migrations: readonly Migration[]): void {
  migrations.forEach((m, i) => {
    if (m.version !== i + 1) {
      throw new SchemaError(
        `migration ${i + 1} has version ${m.version}; versions must be 1, 2, 3 ... in order`,
      );
    }
  });
}

/** `PRAGMA user_version` of the file. */
export async function schemaVersion(q: SqlTx): Promise<number> {
  return (await q.one<{ user_version: number }>("PRAGMA user_version"))?.user_version ?? 0;
}

/**
 * Brings the file to the latest version: all missing migrations run in one transaction, so a
 * failure leaves the file as it was. Running it on a file that is up to date changes nothing.
 */
export async function migrate(
  db: SqlDb,
  migrations: readonly Migration[] = MIGRATIONS,
): Promise<{ from: number; to: number }> {
  checkOrder(migrations);
  const latest = latestVersion(migrations);
  return db.transaction(async (tx) => {
    const from = await schemaVersion(tx);
    if (from > latest) {
      throw new SchemaError(
        `the trips on this phone were saved by a newer version of Rutsa (tables version ${from}); this version knows up to ${latest}`,
      );
    }
    for (const m of migrations.slice(from)) {
      await m.up(tx);
      // A whole number from the list above, never text from outside.
      await tx.exec(`PRAGMA user_version = ${m.version}`);
    }
    return { from, to: latest };
  });
}
