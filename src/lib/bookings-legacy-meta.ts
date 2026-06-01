/**
 * Audit log dla pól które dziś trzymaliśmy w pi.metadata, a giną w schemacie
 * v1.1 (voucher_user_id, original_amount przed rabatem).
 *
 * Tabela `bookings_legacy_meta` zdefiniowana w scripts/init-db.mjs.
 * Zapisujemy w `/api/booking/create-checkout-session` (nie w webhooku, który
 * może się powtórzyć przez Stripe retry).
 *
 * Tylko rezerwacje z voucherem trafiają tu (~10% wolumenu chillinlodz).
 */

import { getDb } from './db';

/**
 * Schemat DB pozwala na NULL w `voucher_user_id`, `voucher_code`,
 * `original_accommodation_gr` (zostawione na przyszłość, gdyby tabela
 * obsługiwała też rezerwacje bez vouchera). W #44 wstawiamy WYŁĄCZNIE
 * gdy voucher był użyty — wszystkie pola wymagane. Tight type =
 * świadome zawężenie zgodne z obecnym call site w `create-checkout-session`.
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

// ============================================================================
// Early/Late check-in (FAZA 7, feature 2026-05-27)
// ============================================================================

/**
 * Rekord danych Early/Late check-in dla rezerwacji.
 * Wszystkie pola wymagane (caller ma dane z Stripe metadata po fromStripeMetadata).
 */
export interface EarlyLateMetaRecord {
  bookingId: string;
  paymentIntentId: string;
  earlyHours: number;          // 0-3
  lateHours: number;           // 0-3
  earlyGr: number;             // groszy, suma za early
  lateGr: number;              // groszy, suma za late
  actualCheckin: string | null;  // "HH:MM" lub null = standard 16:00
  actualCheckout: string | null; // "HH:MM" lub null = standard 11:00
}

/**
 * UPSERT — wstaw early/late jeśli nie istnieje rekord dla bookingId,
 * inaczej zaktualizuj.
 *
 * Wywoływane przez webhook handler po payment_intent.succeeded.
 * Bezpieczne w obecności Stripe retry (idempotent przez `ON CONFLICT`).
 *
 * Pozwala na 2 scenariusze:
 *   A) Rezerwacja z voucherem + early/late: create-checkout-session już INSERT
 *      z voucher fields, webhook potem UPDATE early/late fields.
 *   B) Rezerwacja bez vouchera + early/late: webhook INSERT z early/late + zero
 *      voucher fields.
 *
 * Stripe może wysłać webhook 2x (timeout retry). Dzięki ON CONFLICT — drugi
 * call upsertuje te same wartości, bez błędów ani duplikatów.
 */
export function upsertEarlyLateMeta(rec: EarlyLateMetaRecord): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO bookings_legacy_meta
      (booking_id, payment_intent_id, early_hours, late_hours,
       early_gr, late_gr, actual_checkin, actual_checkout, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(booking_id) DO UPDATE SET
      payment_intent_id = excluded.payment_intent_id,
      early_hours       = excluded.early_hours,
      late_hours        = excluded.late_hours,
      early_gr          = excluded.early_gr,
      late_gr           = excluded.late_gr,
      actual_checkin    = excluded.actual_checkin,
      actual_checkout   = excluded.actual_checkout
  `).run(
    rec.bookingId,
    rec.paymentIntentId,
    rec.earlyHours,
    rec.lateHours,
    rec.earlyGr,
    rec.lateGr,
    rec.actualCheckin,
    rec.actualCheckout,
    Date.now(),
  );
}

/**
 * Odczyt Early/Late metadata po bookingId (cockpit display, refund logic).
 */
export function getEarlyLateMetaByBookingId(
  bookingId: string,
): EarlyLateMetaRecord | null {
  const db = getDb();
  const row = db.prepare(`
    SELECT booking_id, payment_intent_id, early_hours, late_hours,
           early_gr, late_gr, actual_checkin, actual_checkout
    FROM bookings_legacy_meta WHERE booking_id = ?
  `).get(bookingId) as {
    booking_id: string;
    payment_intent_id: string;
    early_hours: number | null;
    late_hours: number | null;
    early_gr: number | null;
    late_gr: number | null;
    actual_checkin: string | null;
    actual_checkout: string | null;
  } | undefined;
  if (!row) return null;
  return {
    bookingId: row.booking_id,
    paymentIntentId: row.payment_intent_id,
    earlyHours: row.early_hours ?? 0,
    lateHours: row.late_hours ?? 0,
    earlyGr: row.early_gr ?? 0,
    lateGr: row.late_gr ?? 0,
    actualCheckin: row.actual_checkin,
    actualCheckout: row.actual_checkout,
  };
}
