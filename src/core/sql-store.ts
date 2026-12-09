import { distanceMeters, type LatLon } from "@obop/trip-core";
import { cleanDetails, type StoredDetails } from "./details.ts";
import { gapCuts, isGap, markedMeters, wayTooLong, type Gap } from "./gaps.ts";
import { analyseRecorded, progressOf, type SegmentTimes } from "./progress.ts";
import {
  TripAlreadyActive,
  TripNotFound,
  TripStateError,
  type ManualTrip,
  type TripRepository,
} from "./repository.ts";
import type { SqlDb, SqlTx } from "./sql.ts";
import { RECORDING_THINNING, acceptFixes, type Thinning } from "./thin.ts";
import {
  TRIP_SOURCES,
  TRIP_STATES,
  type NewFix,
  type StoredPoint,
  type Trip,
  type TripSource,
  type TripState,
} from "./types.ts";

/**
 * The trips in SQLite on the phone: `TripRepository` over the tables of `schema.ts`. The database
 * it is given is already migrated (`migrate` runs when the phone opens it, `native/database.ts`).
 * Every change runs in one transaction of `sql.ts`, so a failure leaves nothing half written, and
 * the location task and the screens cannot interleave inside one.
 *
 * After `createSqlStore` of `mileage-app` (`src/core/sql-store.ts`), without its upload state; the
 * distance is computed here, where `mileage-app` leaves it to its server.
 */
export interface SqlStoreOptions {
  /** A new trip id: a random UUID on the phone (`expo-crypto`), a counter in the tests. */
  newId: () => string;
  /** The thinning of stored fixes; `RECORDING_THINNING` unless a test gives another. */
  thinning?: Thinning;
}

interface TripRow {
  id: string;
  state: string;
  source: string;
  started_at: number;
  ended_at: number | null;
  distance_m: number | null;
  segment: number;
  /** `null` for a trip added by hand, which has no segments. */
  segment_started_at: number | null;
  name: string | null;
  from_text: string | null;
  to_text: string | null;
  note: string | null;
  number: number | null;
  open_gaps: number;
}

interface PointRow {
  trip_id: string;
  seq: number;
  segment: number;
  t: number;
  lat: number;
  lon: number;
  accuracy_m: number | null;
  speed_mps: number | null;
}

const TRIP_COLUMNS = `id, state, source, started_at, ended_at, distance_m, segment,
  (SELECT s.started_at FROM segment s WHERE s.trip_id = trip.id AND s.segment = trip.segment)
    AS segment_started_at,
  name, from_text, to_text, note, number,
  (SELECT COUNT(*) FROM recovery r
    WHERE r.trip_id = trip.id AND r.after_seq IS NOT NULL AND r.answer IS NULL) AS open_gaps`;
const POINT_COLUMNS = "trip_id, seq, segment, t, lat, lon, accuracy_m, speed_mps";
/** The number of a new trip without a name: one more than the highest held (migrations 6 and 7). */
const NEXT_NUMBER = "SELECT COALESCE(MAX(number), 0) + 1 FROM trip";

/**
 * The details of a trip, with its number (migration 7): a trip with a name has none, so a name
 * gives the number up; a trip without one keeps its number, or gets the next one when it had none
 * (its name was cleared).
 */
function writeDetails(tx: SqlTx, tripId: string, typed: StoredDetails): Promise<void> {
  return tx.run(
    `UPDATE trip SET name = ?, from_text = ?, to_text = ?, note = ?,
      number = CASE WHEN ? IS NOT NULL THEN NULL ELSE COALESCE(number, (${NEXT_NUMBER})) END
    WHERE id = ?`,
    [typed.name, typed.from, typed.to, typed.note, typed.name, tripId],
  );
}
const ACTIVE = "state IN ('recording', 'paused')";

function isState(value: string): value is TripState {
  return (TRIP_STATES as readonly string[]).includes(value);
}

function isSource(value: string): value is TripSource {
  return (TRIP_SOURCES as readonly string[]).includes(value);
}

function toTrip(row: TripRow): Trip {
  // The tables only hold these values (schema.ts); a file that holds others is not ours to guess at.
  if (!isState(row.state) || !isSource(row.source)) {
    throw new Error(`trip ${row.id} has a state or source this version does not know`);
  }
  return {
    id: row.id,
    state: row.state,
    source: row.source,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    distanceM: row.distance_m,
    segment: row.segment,
    segmentStartedAt: row.segment_started_at ?? row.started_at,
    name: row.name,
    from: row.from_text,
    to: row.to_text,
    note: row.note,
    number: row.number,
    openGaps: row.open_gaps,
  };
}

function toPoint(row: PointRow): StoredPoint {
  return {
    tripId: row.trip_id,
    seq: row.seq,
    segment: row.segment,
    t: row.t,
    lat: row.lat,
    lon: row.lon,
    accuracyM: row.accuracy_m,
    speedMps: row.speed_mps,
  };
}

export function createSqlStore(db: SqlDb, options: SqlStoreOptions): TripRepository {
  const thinning = options.thinning ?? RECORDING_THINNING;

  const readTrip = async (q: SqlTx, tripId: string): Promise<Trip | null> => {
    const row = await q.one<TripRow>(`SELECT ${TRIP_COLUMNS} FROM trip WHERE id = ?`, [tripId]);
    return row ? toTrip(row) : null;
  };

  const mustRead = async (q: SqlTx, tripId: string): Promise<Trip> => {
    const trip = await readTrip(q, tripId);
    if (!trip) throw new TripNotFound(tripId);
    return trip;
  };

  const readPoints = async (q: SqlTx, tripId: string): Promise<StoredPoint[]> =>
    (
      await q.all<PointRow>(`SELECT ${POINT_COLUMNS} FROM point WHERE trip_id = ? ORDER BY seq`, [
        tripId,
      ])
    ).map(toPoint);

  /** The segments of a trip: their starts by segment number, and their ends (`null` while open). */
  const readSegments = async (q: SqlTx, tripId: string): Promise<SegmentTimes[]> =>
    (
      await q.all<{ segment: number; started_at: number; ended_at: number | null }>(
        "SELECT segment, started_at, ended_at FROM segment WHERE trip_id = ? ORDER BY segment",
        [tripId],
      )
    ).map((s) => ({ segment: s.segment, startedAt: s.started_at, endedAt: s.ended_at }));

  const readStarts = async (q: SqlTx, tripId: string): Promise<Map<number, number>> =>
    new Map((await readSegments(q, tripId)).map((s) => [s.segment, s.startedAt]));

  /**
   * The gaps in the recording of a trip (G6), with the way marked across each (G6b). Their two
   * positions are taken from `points` when the caller has read them all, else read one by one.
   */
  const readGaps = async (
    q: SqlTx,
    tripId: string,
    points?: readonly StoredPoint[],
  ): Promise<Gap[]> => {
    const rows = await q.all<{
      seq: number;
      segment: number;
      restarted_at: number;
      before_seq: number;
      after_seq: number;
      answer: string | null;
    }>(
      `SELECT seq, segment, restarted_at, before_seq, after_seq, answer FROM recovery
        WHERE trip_id = ? AND after_seq IS NOT NULL ORDER BY seq`,
      [tripId],
    );
    if (rows.length === 0) return [];
    const bySeq = points === undefined ? null : new Map(points.map((p) => [p.seq, p]));
    const point = async (seq: number): Promise<StoredPoint | null> => {
      if (bySeq !== null) return bySeq.get(seq) ?? null;
      const row = await q.one<PointRow>(
        `SELECT ${POINT_COLUMNS} FROM point WHERE trip_id = ? AND seq = ?`,
        [tripId, seq],
      );
      return row ? toPoint(row) : null;
    };
    const marks = await q.all<{ gap_seq: number; lat: number; lon: number }>(
      "SELECT gap_seq, lat, lon FROM gap_mark WHERE trip_id = ? ORDER BY gap_seq, seq",
      [tripId],
    );
    const gaps: Gap[] = [];
    for (const row of rows) {
      const before = await point(row.before_seq);
      const after = await point(row.after_seq);
      if (before === null || after === null) continue;
      gaps.push({
        seq: row.seq,
        segment: row.segment,
        restartedAt: row.restarted_at,
        before,
        after,
        metres: distanceMeters(before, after),
        answer: row.answer === "skip" || row.answer === "marked" ? row.answer : null,
        way: marks.filter((m) => m.gap_seq === row.seq).map(({ lat, lon }) => ({ lat, lon })),
      });
    }
    return gaps;
  };

  /**
   * The distance of a recorded trip: its pieces, not across a gap (G6), whose straight line is not
   * the road, plus the ways marked across gaps (G6b). Stop and the count while it records agree.
   */
  const countRecorded = async (q: SqlTx, trip: Trip): Promise<number> => {
    const points = await readPoints(q, trip.id);
    const gaps = await readGaps(q, trip.id, points);
    const { distanceM } = analyseRecorded(
      points,
      await readStarts(q, trip.id),
      trip.startedAt,
      gapCuts(gaps),
    );
    return distanceM + markedMeters(gaps);
  };

  /** A restart still waiting for its next position is no gap once the segment ends (G6). */
  const dropWaiting = (q: SqlTx, tripId: string) =>
    q.run("DELETE FROM recovery WHERE trip_id = ? AND after_seq IS NULL", [tripId]);

  /** Ends the open segment of a trip at `at` (not before its start); a closed one is left as it is. */
  const endSegment = (q: SqlTx, trip: Trip, at: number) =>
    q.run(
      "UPDATE segment SET ended_at = MAX(started_at, ?) WHERE trip_id = ? AND segment = ? AND ended_at IS NULL",
      [at, trip.id, trip.segment],
    );

  return {
    startTrip: (at) =>
      db.transaction(async (tx) => {
        const active = await tx.one<{ id: string }>(`SELECT id FROM trip WHERE ${ACTIVE}`);
        if (active) throw new TripAlreadyActive(active.id);
        const id = options.newId();
        await tx.run(
          `INSERT INTO trip (id, state, source, started_at, segment, number)
            VALUES (?, 'recording', 'recorded', ?, 1, (${NEXT_NUMBER}))`,
          [id, at],
        );
        await tx.run("INSERT INTO segment (trip_id, segment, started_at) VALUES (?, 1, ?)", [
          id,
          at,
        ]);
        return mustRead(tx, id);
      }),

    activeTrip: async () => {
      const row = await db.one<TripRow>(`SELECT ${TRIP_COLUMNS} FROM trip WHERE ${ACTIVE}`);
      return row ? toTrip(row) : null;
    },

    appendFixes: async (tripId, fixes: readonly NewFix[]) => {
      if (fixes.length === 0) return 0;
      return db.transaction(async (tx) => {
        const trip = await readTrip(tx, tripId);
        // A delivery that arrives after Pause or Stop, or for a deleted trip, is dropped quietly.
        if (!trip || trip.state !== "recording") return 0;
        // The last stored fix is read in the same transaction as the write, so two runs of the
        // location task cannot both build on the same one.
        const last = await tx.one<{ seq: number; t: number; lat: number; lon: number }>(
          "SELECT seq, t, lat, lon FROM point WHERE trip_id = ? ORDER BY seq DESC LIMIT 1",
          [tripId],
        );
        // A restart of the recording that waits for its next position (G6): a fix taken before it
        // (a cached one, often from before the phone ended the app) is not stored, as at Resume.
        const waiting = await tx.one<{
          seq: number;
          restarted_at: number;
          before_seq: number | null;
        }>(
          `SELECT seq, restarted_at, before_seq FROM recovery
            WHERE trip_id = ? AND segment = ? AND after_seq IS NULL ORDER BY seq DESC LIMIT 1`,
          [tripId, trip.segment],
        );
        const since = Math.max(trip.segmentStartedAt, waiting?.restarted_at ?? 0);
        const kept = acceptFixes(last ?? null, since, fixes, thinning);
        const firstSeq = (last?.seq ?? 0) + 1;
        let seq = firstSeq;
        for (const fix of kept) {
          await tx.run(
            "INSERT INTO point (trip_id, seq, segment, t, lat, lon, accuracy_m, speed_mps) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            [tripId, seq, trip.segment, fix.t, fix.lat, fix.lon, fix.accuracyM, fix.speedMps],
          );
          seq += 1;
        }
        // The first position after the restart decides: far from the last before it, a gap;
        // near, or with none before it, the car stood and the restart is forgotten.
        const first = kept[0];
        if (waiting && first) {
          const before =
            waiting.before_seq === null
              ? undefined
              : await tx.one<{ lat: number; lon: number }>(
                  "SELECT lat, lon FROM point WHERE trip_id = ? AND seq = ?",
                  [tripId, waiting.before_seq],
                );
          if (before && isGap(before, first)) {
            await tx.run("UPDATE recovery SET after_seq = ? WHERE trip_id = ? AND seq = ?", [
              firstSeq,
              tripId,
              waiting.seq,
            ]);
          } else {
            await tx.run("DELETE FROM recovery WHERE trip_id = ? AND seq = ?", [
              tripId,
              waiting.seq,
            ]);
          }
        }
        return kept.length;
      });
    },

    pauseTrip: (tripId, at) =>
      db.transaction(async (tx) => {
        const trip = await mustRead(tx, tripId);
        if (trip.state !== "recording") throw new TripStateError(tripId, trip.state, "paused");
        await tx.run("UPDATE trip SET state = 'paused' WHERE id = ?", [tripId]);
        await endSegment(tx, trip, at);
        await dropWaiting(tx, tripId);
        return mustRead(tx, tripId);
      }),

    resumeTrip: (tripId, at) =>
      db.transaction(async (tx) => {
        const trip = await mustRead(tx, tripId);
        if (trip.state !== "paused") throw new TripStateError(tripId, trip.state, "resumed");
        const segment = trip.segment + 1;
        // A clock set back during the pause must not start a segment before the one before it.
        const startedAt = Math.max(at, trip.segmentStartedAt);
        await tx.run("UPDATE trip SET state = 'recording', segment = ? WHERE id = ?", [
          segment,
          tripId,
        ]);
        await tx.run("INSERT INTO segment (trip_id, segment, started_at) VALUES (?, ?, ?)", [
          tripId,
          segment,
          startedAt,
        ]);
        return mustRead(tx, tripId);
      }),

    stopTrip: (tripId, at, details) =>
      db.transaction(async (tx) => {
        const trip = await mustRead(tx, tripId);
        if (trip.state === "ended") throw new TripStateError(tripId, trip.state, "stopped");
        // Checked before anything is written: a detail that is too long stops nothing.
        const typed = details === undefined ? null : cleanDetails(details);
        const distanceM = await countRecorded(tx, trip);
        await dropWaiting(tx, tripId);
        // A clock set back during the trip must not leave an end before the start.
        const endedAt = Math.max(at, trip.startedAt);
        await tx.run("UPDATE trip SET state = 'ended', ended_at = ?, distance_m = ? WHERE id = ?", [
          endedAt,
          distanceM,
          tripId,
        ]);
        // A trip stopped while it records ends its segment now; one stopped from a pause has it
        // ended at the Pause already.
        await endSegment(tx, trip, endedAt);
        // The details typed at Stop, in the same transaction: a trip is never ended without them.
        if (typed !== null) {
          await writeDetails(tx, tripId, typed);
        }
        return mustRead(tx, tripId);
      }),

    restartTrip: (tripId, at) =>
      db.transaction(async (tx) => {
        const trip = await mustRead(tx, tripId);
        if (trip.state === "ended") throw new TripStateError(tripId, trip.state, "restarted");
        await tx.run("DELETE FROM point WHERE trip_id = ?", [tripId]);
        await tx.run("DELETE FROM segment WHERE trip_id = ?", [tripId]);
        await tx.run("DELETE FROM recovery WHERE trip_id = ?", [tripId]);
        // The same row: its number and details stay; it records from `at` as a trip just started.
        await tx.run(
          "UPDATE trip SET state = 'recording', started_at = ?, segment = 1 WHERE id = ?",
          [at, tripId],
        );
        await tx.run("INSERT INTO segment (trip_id, segment, started_at) VALUES (?, 1, ?)", [
          tripId,
          at,
        ]);
        return mustRead(tx, tripId);
      }),

    updateDetails: (tripId, details) =>
      db.transaction(async (tx) => {
        // Any trip, the open one too: it can be named while it records (D6).
        await mustRead(tx, tripId);
        const typed = cleanDetails(details);
        await writeDetails(tx, tripId, typed);
        return mustRead(tx, tripId);
      }),

    addManualTrip: (input: ManualTrip) => {
      const { startedAt, endedAt, distanceM } = input;
      if (!Number.isFinite(startedAt) || !Number.isFinite(endedAt) || endedAt < startedAt) {
        return Promise.reject(new RangeError("The end of the trip must not be before its start"));
      }
      if (!Number.isFinite(distanceM) || distanceM < 0) {
        return Promise.reject(new RangeError("The distance must be 0 or more"));
      }
      const route = input.route ?? [];
      if (route.length === 1) {
        return Promise.reject(new RangeError("A route needs a start and an end"));
      }
      // The rules of the details typed at Stop (`details.ts`): a text that is too long is refused.
      let typed: ReturnType<typeof cleanDetails>;
      try {
        typed = cleanDetails(input);
      } catch (e) {
        return Promise.reject(e);
      }
      return db.transaction(async (tx) => {
        const id = options.newId();
        // An untitled trip gets the next number; one with a name has none (migration 7).
        await tx.run(
          `INSERT INTO trip (id, state, source, started_at, ended_at, distance_m, segment, name, from_text, to_text, note, number)
            VALUES (?, 'ended', 'manual', ?, ?, ?, 1, ?, ?, ?, ?,
              CASE WHEN ? IS NULL THEN (${NEXT_NUMBER}) ELSE NULL END)`,
          [
            id,
            startedAt,
            endedAt,
            distanceM,
            typed.name,
            typed.from,
            typed.to,
            typed.note,
            typed.name,
          ],
        );
        // A point off the Earth is refused by the table (schema.ts), and the trip with it.
        for (const [i, at] of route.entries()) {
          await tx.run("INSERT INTO trip_mark (trip_id, seq, lat, lon) VALUES (?, ?, ?, ?)", [
            id,
            i + 1,
            at.lat,
            at.lon,
          ]);
        }
        return mustRead(tx, id);
      });
    },

    marks: async (tripId) =>
      (
        await db.all<LatLon>("SELECT lat, lon FROM trip_mark WHERE trip_id = ? ORDER BY seq", [
          tripId,
        ])
      ).map(({ lat, lon }) => ({ lat, lon })),

    getTrip: (tripId) => readTrip(db, tripId),

    listTrips: async (range = {}) => {
      const where: string[] = [];
      const params: number[] = [];
      if (range.from !== undefined) {
        where.push("started_at >= ?");
        params.push(range.from);
      }
      if (range.to !== undefined) {
        where.push("started_at < ?");
        params.push(range.to);
      }
      const filter = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
      const rows = await db.all<TripRow>(
        `SELECT ${TRIP_COLUMNS} FROM trip ${filter} ORDER BY started_at DESC, id DESC`,
        params,
      );
      return rows.map(toTrip);
    },

    points: (tripId) => readPoints(db, tripId),

    progress: (tripId) =>
      db.transaction(async (tx) => {
        const trip = await readTrip(tx, tripId);
        if (!trip) return null;
        const points = await readPoints(tx, tripId);
        return progressOf(
          trip,
          points,
          await readSegments(tx, tripId),
          await readGaps(tx, tripId, points),
        );
      }),

    noteRestart: (tripId, at) =>
      db.transaction(async (tx) => {
        const trip = await readTrip(tx, tripId);
        if (!trip || trip.state !== "recording") return;
        // An earlier restart that no position followed is replaced by this one.
        await dropWaiting(tx, tripId);
        const before = await tx.one<{ seq: number | null }>(
          "SELECT MAX(seq) AS seq FROM point WHERE trip_id = ? AND segment = ?",
          [tripId, trip.segment],
        );
        await tx.run(
          `INSERT INTO recovery (trip_id, seq, segment, restarted_at, before_seq)
            VALUES (?, (SELECT COALESCE(MAX(seq), 0) + 1 FROM recovery WHERE trip_id = ?), ?, ?, ?)`,
          [tripId, tripId, trip.segment, at, before?.seq ?? null],
        );
      }),

    gaps: (tripId) => db.transaction((tx) => readGaps(tx, tripId)),

    answerGap: (tripId, seq, answer, way = []) =>
      db.transaction(async (tx) => {
        const trip = await mustRead(tx, tripId);
        const gap = (await readGaps(tx, tripId)).find((g) => g.seq === seq);
        if (!gap) throw new TripNotFound(tripId);
        const marked = answer === "marked" ? way : [];
        if (wayTooLong({ ...gap, way: marked })) {
          throw new RangeError("The way across a gap is longer than a trip may be");
        }
        await tx.run("UPDATE recovery SET answer = ? WHERE trip_id = ? AND seq = ?", [
          answer,
          tripId,
          seq,
        ]);
        // The way marked before, if any, is replaced; a point off the Earth is refused by the
        // table (schema.ts), and the answer with it.
        await tx.run("DELETE FROM gap_mark WHERE trip_id = ? AND gap_seq = ?", [tripId, seq]);
        for (const [i, at] of marked.entries()) {
          await tx.run(
            "INSERT INTO gap_mark (trip_id, gap_seq, seq, lat, lon) VALUES (?, ?, ?, ?, ?)",
            [tripId, seq, i + 1, at.lat, at.lon],
          );
        }
        // A trip that ended keeps its distance: counted again with the answer (G6b).
        if (trip.state === "ended") {
          await tx.run("UPDATE trip SET distance_m = ? WHERE id = ?", [
            await countRecorded(tx, trip),
            tripId,
          ]);
        }
      }),

    deleteTrip: (tripId) =>
      db.transaction(async (tx) => {
        const trip = await mustRead(tx, tripId);
        if (trip.state !== "ended") throw new TripStateError(tripId, trip.state, "deleted");
        // The points, the segments and the marked route go with it (ON DELETE CASCADE, schema.ts).
        await tx.run("DELETE FROM trip WHERE id = ?", [tripId]);
      }),
  };
}
