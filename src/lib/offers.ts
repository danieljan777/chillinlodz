/**
 * Oferty indywidualne — warstwa odczytu po stronie chillinlodz.pl.
 *
 * Oferty są TWORZONE w panelu cockpit (lib/chillin-offers.ts, zapis do tego
 * samego pliku SQLite). Tutaj chillinlodz tylko CZYTA ofertę po tokenie
 * (publiczna strona /oferta/[token] + endpoint checkout) oraz oznacza ją
 * jako opłaconą po sukcesie płatności (webhook Stripe).
 *
 * Cena w ofercie jest ŹRÓDŁEM PRAWDY — endpoint checkout nigdy nie ufa
 * danym z przeglądarki klienta, tylko czyta promo_total_gr z tej tabeli.
 *
 * Import TYLKO po stronie serwera (better-sqlite3 używa `fs`).
 */

import { getDb } from "./db";

// ─── DDL (idempotentne) ────────────────────────────────────────────────────
// Powielone z scripts/init-db.mjs — gwarantuje że tabela istnieje nawet gdy
// init-db nie zostało jeszcze uruchomione na danym środowisku. CREATE ... IF
// NOT EXISTS jest no-op gdy tabela już jest.
const OFFERS_DDL = `
  CREATE TABLE IF NOT EXISTS offers (
    id                       INTEGER PRIMARY KEY AUTOINCREMENT,
    token                    TEXT UNIQUE NOT NULL,
    sequential_number        INTEGER NOT NULL,
    status                   TEXT NOT NULL DEFAULT 'active'
                             CHECK (status IN ('active','paid','expired','cancelled')),
    apartment_id             TEXT NOT NULL,
    apartment_slug           TEXT NOT NULL,
    apartment_name           TEXT NOT NULL,
    checkin                  TEXT NOT NULL,
    checkout                 TEXT NOT NULL,
    nights                   INTEGER NOT NULL,
    guests                   INTEGER NOT NULL,
    regular_nightly_avg_gr   INTEGER NOT NULL DEFAULT 0,
    regular_accommodation_gr INTEGER NOT NULL DEFAULT 0,
    promo_nightly_gr         INTEGER NOT NULL DEFAULT 0,
    promo_accommodation_gr   INTEGER NOT NULL DEFAULT 0,
    cleaning_fee_gr          INTEGER NOT NULL DEFAULT 0,
    extras_json              TEXT,
    extras_total_gr          INTEGER NOT NULL DEFAULT 0,
    regular_total_gr         INTEGER NOT NULL DEFAULT 0,
    promo_total_gr           INTEGER NOT NULL,
    currency                 TEXT NOT NULL DEFAULT 'PLN',
    customer_first_name      TEXT NOT NULL DEFAULT '',
    customer_last_name       TEXT NOT NULL DEFAULT '',
    customer_email           TEXT NOT NULL DEFAULT '',
    customer_phone           TEXT,
    company_name             TEXT,
    nip                      TEXT,
    address_line1            TEXT,
    address_line2            TEXT,
    postal_code              TEXT,
    city                     TEXT,
    country                  TEXT DEFAULT 'PL',
    invoice_requested        INTEGER NOT NULL DEFAULT 0,
    note                     TEXT,
    blocked                  INTEGER NOT NULL DEFAULT 0,
    expires_at               TEXT,
    booking_id               TEXT,
    stripe_session_id        TEXT,
    paid_at                  TEXT,
    paid_by_name             TEXT,
    paid_by_email            TEXT,
    created_by_admin_email   TEXT,
    created_at               TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at               TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_offers_token ON offers(token);
  CREATE INDEX IF NOT EXISTS idx_offers_status ON offers(status);
  CREATE INDEX IF NOT EXISTS idx_offers_created ON offers(created_at);
  CREATE INDEX IF NOT EXISTS idx_offers_booking ON offers(booking_id);
  CREATE TABLE IF NOT EXISTS offer_sequence (
    year     INTEGER PRIMARY KEY,
    last_seq INTEGER NOT NULL DEFAULT 0
  );
`;

let _ensured = false;
export function ensureOffersSchema(): void {
  if (_ensured) return;
  const db = getDb();
  db.exec(OFFERS_DDL);
  // Migracja kolumn dla istniejącej tabeli (ADD COLUMN IF NOT EXISTS brak w SQLite).
  const cols = new Set(
    (db.pragma("table_info(offers)") as { name: string }[]).map((c) => c.name),
  );
  for (const [name, ddl] of [
    ["paid_at", "paid_at TEXT"],
    ["paid_by_name", "paid_by_name TEXT"],
    ["paid_by_email", "paid_by_email TEXT"],
  ] as const) {
    if (!cols.has(name)) db.exec(`ALTER TABLE offers ADD COLUMN ${ddl}`);
  }
  _ensured = true;
}

// ─── Typy ──────────────────────────────────────────────────────────────────

export interface OfferExtra {
  name: string;
  amountGr: number;
}

export interface OfferRow {
  id: number;
  token: string;
  sequential_number: number;
  status: "active" | "paid" | "expired" | "cancelled";
  apartment_id: string;
  apartment_slug: string;
  apartment_name: string;
  checkin: string;
  checkout: string;
  nights: number;
  guests: number;
  regular_nightly_avg_gr: number;
  regular_accommodation_gr: number;
  promo_nightly_gr: number;
  promo_accommodation_gr: number;
  cleaning_fee_gr: number;
  extras_json: string | null;
  extras_total_gr: number;
  regular_total_gr: number;
  promo_total_gr: number;
  currency: string;
  customer_first_name: string;
  customer_last_name: string;
  customer_email: string;
  customer_phone: string | null;
  company_name: string | null;
  nip: string | null;
  address_line1: string | null;
  address_line2: string | null;
  postal_code: string | null;
  city: string | null;
  country: string | null;
  invoice_requested: number;
  note: string | null;
  blocked: number;
  expires_at: string | null;
  booking_id: string | null;
  stripe_session_id: string | null;
  paid_at: string | null;
  paid_by_name: string | null;
  paid_by_email: string | null;
  created_by_admin_email: string | null;
  created_at: string;
  updated_at: string;
}

/** Wynik sprawdzenia czy oferta nadaje się do opłacenia. */
export type OfferRedeemability =
  | { ok: true }
  | { ok: false; reason: "paid" | "cancelled" | "expired"; message: string };

// ─── Helpery ────────────────────────────────────────────────────────────────

export function parseOfferExtras(row: Pick<OfferRow, "extras_json">): OfferExtra[] {
  if (!row.extras_json) return [];
  try {
    const arr = JSON.parse(row.extras_json) as unknown;
    if (!Array.isArray(arr)) return [];
    return arr
      .map((e) => ({
        name: String((e as OfferExtra)?.name ?? "").trim(),
        amountGr: Math.round(Number((e as OfferExtra)?.amountGr ?? 0)),
      }))
      .filter((e) => e.name.length > 0 && Number.isFinite(e.amountGr) && e.amountGr > 0);
  } catch {
    return [];
  }
}

/** Czy oferta wygasła wg expires_at (data włącznie z całym dniem). */
export function isOfferExpired(row: Pick<OfferRow, "expires_at">): boolean {
  if (!row.expires_at) return false;
  // expires_at to 'YYYY-MM-DD' — oferta ważna do końca tego dnia.
  const end = new Date(row.expires_at + "T23:59:59");
  if (Number.isNaN(end.getTime())) return false;
  return Date.now() > end.getTime();
}

/**
 * Czy ofertę można jeszcze opłacić. Sprawdza status + wygaśnięcie.
 * Wywoływane przez stronę /oferta/[token] i endpoint checkout.
 */
export function getOfferRedeemability(row: OfferRow): OfferRedeemability {
  if (row.status === "paid") {
    return {
      ok: false,
      reason: "paid",
      message: "Ta oferta została już opłacona.",
    };
  }
  if (row.status === "cancelled") {
    return {
      ok: false,
      reason: "cancelled",
      message: "Ta oferta została anulowana. Skontaktuj się z nami, aby otrzymać nową.",
    };
  }
  if (row.status === "expired" || isOfferExpired(row)) {
    return {
      ok: false,
      reason: "expired",
      message: "Ważność tej oferty wygasła. Skontaktuj się z nami, aby otrzymać nową.",
    };
  }
  return { ok: true };
}

// ─── Odczyt ──────────────────────────────────────────────────────────────────

export function getOfferByToken(token: string): OfferRow | null {
  ensureOffersSchema();
  const db = getDb();
  const row = db
    .prepare<[string], OfferRow>("SELECT * FROM offers WHERE token = ?")
    .get(token);
  return row ?? null;
}

// ─── Zapis (lifecycle) ─────────────────────────────────────────────────────

/**
 * Nadaje booking_id ofercie przy pierwszym tworzeniu sesji checkout, ale tylko
 * gdy jeszcze nie ma. Zwraca obowiązujący booking_id (cudzy gdy równoległy
 * request zdążył pierwszy). Stabilny booking_id pozwala użyć Stripe
 * idempotency key bez błędu "same key, different params".
 */
export function setOfferBookingIdIfNull(token: string, bookingId: string): string | null {
  ensureOffersSchema();
  const db = getDb();
  db.prepare(
    `UPDATE offers SET booking_id = ?, updated_at = datetime('now')
     WHERE token = ? AND booking_id IS NULL`
  ).run(bookingId, token);
  const row = db
    .prepare<[string], { booking_id: string | null }>(
      "SELECT booking_id FROM offers WHERE token = ?"
    )
    .get(token);
  return row?.booking_id ?? null;
}

/** Zapisuje stripe_session_id na ofercie (informacyjnie, do cockpitu). */
export function setOfferSessionId(token: string, sessionId: string): void {
  ensureOffersSchema();
  getDb()
    .prepare(
      `UPDATE offers SET stripe_session_id = ?, updated_at = datetime('now')
       WHERE token = ?`
    )
    .run(sessionId, token);
}

/**
 * Oznacza ofertę jako opłaconą. Wywoływane z webhooka Stripe po sukcesie
 * (i utworzeniu rezerwacji Hostify). Idempotentne — ustawia paid tylko gdy
 * jeszcze nie była paid.
 */
export function markOfferPaid(
  token: string,
  bookingId?: string | null,
  sessionId?: string | null,
  paidByName?: string | null,
  paidByEmail?: string | null
): void {
  ensureOffersSchema();
  getDb()
    .prepare(
      `UPDATE offers
         SET status = 'paid',
             booking_id = COALESCE(booking_id, ?),
             stripe_session_id = COALESCE(?, stripe_session_id),
             paid_at = COALESCE(paid_at, datetime('now')),
             paid_by_name = COALESCE(paid_by_name, ?),
             paid_by_email = COALESCE(paid_by_email, ?),
             updated_at = datetime('now')
       WHERE token = ? AND status != 'paid'`
    )
    .run(
      bookingId ?? null,
      sessionId ?? null,
      paidByName ?? null,
      paidByEmail ?? null,
      token
    );
}
