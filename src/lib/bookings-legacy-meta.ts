/**
 * Audit log dla pól które dziś trzymaliśmy w pi.metadata, a giną w schemacie
 * v1.1 (voucher_user_id, original_amount przed rabatem).
 *
 * Tabela `bookings_legacy_meta` zdefiniowana w scripts/init-db.mjs.
 * Zapisujemy w `/api/booking/create-intent` (idempotentny per próba — nie
 * w webhooku, który może się powtórzyć przez Stripe retry).
 *
 * Tylko rezerwacje z voucherem trafiają tu (~10% wolumenu chillinlodz).
 */

import { getDb } from './db';

/**
 * Schemat DB pozwala na NULL w `voucher_user_id`, `voucher_code`,
 * `original_accommodation_gr` (zostawione na przyszłość, gdyby tabela
 * obsługiwała też rezerwacje bez vouchera). W #44 wstawiamy WYŁĄCZNIE
 * gdy voucher był użyty — wszystkie pola wymagane. Tight type =
 * świadome zawężenie zgodne z obecnym call site w `create-intent`.
 * Gdy zakres rozszerzy się o non-voucher logging — zrelaksuj do nullable.
 */
export interface LegacyMetaRecord {
  bookingId: string;
  paymentIntentId: string;
  voucherUserId: number;
  voucherCode: string;
  /** Cena za nocleg PRZED zniżką, w groszach. */
  originalAccommodationGr: number;
}

export function insertLegacyMeta(rec: LegacyMetaRecord): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO bookings_legacy_meta
      (booking_id, payment_intent_id, voucher_user_id, voucher_code,
       original_accommodation_gr, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    rec.bookingId,
    rec.paymentIntentId,
    rec.voucherUserId,
    rec.voucherCode,
    rec.originalAccommodationGr,
    Date.now(),
  );
}

/**
 * Helper do debugowania / księgowości — odczyt rekordu po bookingId.
 * Niewykorzystywany w #44, ale przyda się w #47 admin panel.
 */
export function getLegacyMetaByBookingId(bookingId: string): LegacyMetaRecord | null {
  const db = getDb();
  const row = db.prepare(`
    SELECT booking_id, payment_intent_id, voucher_user_id, voucher_code,
           original_accommodation_gr
    FROM bookings_legacy_meta WHERE booking_id = ?
  `).get(bookingId) as {
    booking_id: string;
    payment_intent_id: string;
    voucher_user_id: number;
    voucher_code: string;
    original_accommodation_gr: number;
  } | undefined;
  if (!row) return null;
  return {
    bookingId: row.booking_id,
    paymentIntentId: row.payment_intent_id,
    voucherUserId: row.voucher_user_id,
    voucherCode: row.voucher_code,
    originalAccommodationGr: row.original_accommodation_gr,
  };
}
