/**
 * Atomowy generator bookingId dla chillinlodz.
 *
 * Wykorzystuje tabelę `booking_sequence(year, last_seq)` (stworzoną w
 * scripts/init-db.mjs) oraz `generateBookingId` z kanonu schematu v1.1.
 *
 * Atomowość: `INSERT OR UPDATE RETURNING` w SQLite 3.35+ jest jednym
 * statement → race-free pod wieloma Passenger workerami.
 *
 * Tylko chillinlodz dziś — Pietryna dostanie własną kopię tego helpera
 * (z `site = 'pietrynaapartments.pl'`) razem ze swoją SQLite w #45/#46.
 */

import { getDb } from './db';
import { generateBookingId, type Site } from './stripe-metadata';

interface SequenceRow {
  last_seq: number;
}

const SITE: Site = 'chillinlodz.pl';

/**
 * Generuje następny bookingId w sekwencji per rok. Atomowy względem
 * concurrent calls (RETURNING w jednym statement).
 *
 * @param year — rok 4-cyfrowy; domyślnie bieżący UTC.
 * @returns format `CHILL-YYYY-NNNNN` (zgodny ze schemą v1.1).
 */
export function nextBookingId(year: number = new Date().getUTCFullYear()): string {
  const db = getDb();
  const row = db
    .prepare(`
      INSERT INTO booking_sequence(year, last_seq) VALUES(?, 1)
      ON CONFLICT(year) DO UPDATE SET last_seq = last_seq + 1
      RETURNING last_seq
    `)
    .get(year) as SequenceRow;
  return generateBookingId(SITE, row.last_seq, year);
}
