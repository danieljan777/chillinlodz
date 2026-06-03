/**
 * Operacje na tabeli `bookings` — kanoniczna historia rezerwacji.
 *
 * Tabela uzupełniana przez webhook Stripe w momencie potwierdzenia płatności.
 * Dane są lokalną kopią Stripe metadata (schema v1.2) — odpytujemy SQLite,
 * nie Stripe API, co daje < 1ms zamiast ~200ms per page load.
 *
 * Import TYLKO po stronie serwera (better-sqlite3 używa `fs`).
 */

import { getDb } from "./db";

// ─── Typy ────────────────────────────────────────────────────────────────────

export interface BookingRow {
  booking_id: string;
  customer_email: string;
  customer_name: string;
  customer_phone: string | null;
  apartment_slug: string;
  apartment_name: string;
  apartment_id: string;
  checkin: string;         // YYYY-MM-DD
  checkout: string;        // YYYY-MM-DD
  nights: number;
  guests: number;
  total_gr: number;
  accommodation_gr: number;
  cleaning_fee_gr: number;
  city_tax_gr: number;
  discount_gr: number;
  early_hours: number;
  late_hours: number;
  early_gr: number;
  late_gr: number;
  actual_checkin: string | null;   // HH:MM lub null = standard 16:00
  actual_checkout: string | null;  // HH:MM lub null = standard 11:00
  voucher_code: string | null;
  voucher_discount_pct: number | null;
  invoice_requested: number;       // 0/1
  hostify_res_id: string | null;
  stripe_session_id: string | null;
  status: "paid" | "refunded" | "cancelled";
  created_at: number;              // unix ms
}

/** Wersja wystawiana do UI — bez surowych pól DB. */
export interface PublicBooking {
  bookingId: string;
  apartmentSlug: string;
  apartmentName: string;
  checkin: string;
  checkout: string;
  nights: number;
  guests: number;
  totalGr: number;
  accommodationGr: number;
  cleaningFeeGr: number;
  cityTaxGr: number;
  discountGr: number;
  earlyHours: number;
  lateHours: number;
  earlyGr: number;
  lateGr: number;
  actualCheckin: string | null;
  actualCheckout: string | null;
  voucherCode: string | null;
  voucherDiscountPct: number | null;
  invoiceRequested: boolean;
  status: "paid" | "refunded" | "cancelled";
  createdAt: number;
}

function toPublicBooking(row: BookingRow): PublicBooking {
  return {
    bookingId: row.booking_id,
    apartmentSlug: row.apartment_slug,
    apartmentName: row.apartment_name,
    checkin: row.checkin,
    checkout: row.checkout,
    nights: row.nights,
    guests: row.guests,
    totalGr: row.total_gr,
    accommodationGr: row.accommodation_gr,
    cleaningFeeGr: row.cleaning_fee_gr,
    cityTaxGr: row.city_tax_gr,
    discountGr: row.discount_gr,
    earlyHours: row.early_hours,
    lateHours: row.late_hours,
    earlyGr: row.early_gr,
    lateGr: row.late_gr,
    actualCheckin: row.actual_checkin,
    actualCheckout: row.actual_checkout,
    voucherCode: row.voucher_code,
    voucherDiscountPct: row.voucher_discount_pct,
    invoiceRequested: row.invoice_requested === 1,
    status: row.status,
    createdAt: row.created_at,
  };
}

// ─── Zapis ───────────────────────────────────────────────────────────────────

export interface InsertBookingParams {
  bookingId: string;
  customerEmail: string;
  customerName: string;
  customerPhone?: string;
  apartmentSlug: string;
  apartmentName: string;
  apartmentId: string;
  checkin: string;
  checkout: string;
  nights: number;
  guests: number;
  totalGr: number;
  accommodationGr: number;
  cleaningFeeGr: number;
  cityTaxGr: number;
  discountGr: number;
  earlyHours: number;
  lateHours: number;
  earlyGr: number;
  lateGr: number;
  actualCheckin: string | null;
  actualCheckout: string | null;
  voucherCode?: string;
  voucherDiscountPct?: number;
  invoiceRequested: boolean;
  hostifyResId?: string | null;
  stripeSessionId?: string | null;
}

/**
 * Wstawia rezerwację do tabeli `bookings`.
 * INSERT OR IGNORE — bezpieczne przy Stripe webhook retry (idempotent).
 * Jeśli bookingId już istnieje, rekord pozostaje niezmieniony.
 */
export function insertBooking(p: InsertBookingParams): void {
  const db = getDb();
  db.prepare(`
    INSERT OR IGNORE INTO bookings (
      booking_id, customer_email, customer_name, customer_phone,
      apartment_slug, apartment_name, apartment_id,
      checkin, checkout, nights, guests,
      total_gr, accommodation_gr, cleaning_fee_gr, city_tax_gr, discount_gr,
      early_hours, late_hours, early_gr, late_gr,
      actual_checkin, actual_checkout,
      voucher_code, voucher_discount_pct,
      invoice_requested, hostify_res_id, stripe_session_id,
      status, created_at
    ) VALUES (
      ?, ?, ?, ?,
      ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?,
      ?, ?,
      ?, ?, ?,
      'paid', ?
    )
  `).run(
    p.bookingId,
    p.customerEmail.toLowerCase(),
    p.customerName,
    p.customerPhone ?? null,
    p.apartmentSlug,
    p.apartmentName,
    p.apartmentId,
    p.checkin,
    p.checkout,
    p.nights,
    p.guests,
    p.totalGr,
    p.accommodationGr,
    p.cleaningFeeGr,
    p.cityTaxGr,
    p.discountGr,
    p.earlyHours,
    p.lateHours,
    p.earlyGr,
    p.lateGr,
    p.actualCheckin,
    p.actualCheckout,
    p.voucherCode ?? null,
    p.voucherDiscountPct ?? null,
    p.invoiceRequested ? 1 : 0,
    p.hostifyResId ?? null,
    p.stripeSessionId ?? null,
    Date.now(),
  );
}

/**
 * Aktualizuje status rezerwacji na 'refunded'.
 * Wywoływane z webhook handlera po charge.refunded.
 */
export function markBookingRefunded(bookingId: string): void {
  const db = getDb();
  db.prepare(
    `UPDATE bookings SET status = 'refunded' WHERE booking_id = ?`
  ).run(bookingId);
}

/**
 * Aktualizuje hostify_res_id jeśli jeszcze nie ustawiony.
 * Wywoływane po pomyślnym createHostifyReservation().
 */
export function updateBookingHostifyId(
  bookingId: string,
  hostifyResId: string | null
): void {
  const db = getDb();
  db.prepare(
    `UPDATE bookings SET hostify_res_id = ? WHERE booking_id = ? AND hostify_res_id IS NULL`
  ).run(hostifyResId, bookingId);
}

// ─── Odczyt ──────────────────────────────────────────────────────────────────

/**
 * Pobiera wszystkie rezerwacje danego użytkownika (po emailu),
 * posortowane od najnowszej.
 *
 * COLLATE NOCASE na kolumnie zapewnia case-insensitive match.
 */
export function getBookingsByEmail(email: string): PublicBooking[] {
  const db = getDb();
  const rows = db.prepare(`
    SELECT * FROM bookings
    WHERE customer_email = ?
    ORDER BY checkin DESC, created_at DESC
  `).all(email.toLowerCase()) as BookingRow[];
  return rows.map(toPublicBooking);
}

/**
 * Pobiera pojedynczą rezerwację po bookingId.
 * Używane do weryfikacji (np. strona sukcesu, refund).
 */
export function getBookingById(bookingId: string): PublicBooking | null {
  const db = getDb();
  const row = db.prepare(
    `SELECT * FROM bookings WHERE booking_id = ?`
  ).get(bookingId) as BookingRow | undefined;
  return row ? toPublicBooking(row) : null;
}
