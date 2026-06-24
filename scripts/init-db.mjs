#!/usr/bin/env node
/**
 * Inicjalizacja bazy SQLite dla systemu voucherów / kont klienta.
 *
 * Uruchamiane:
 *   - lokalnie:  node scripts/init-db.mjs
 *   - na vh.pl:  node /home/USER/public_html/scripts/init-db.mjs
 *
 * Idempotentne — tworzy tabele tylko gdy nie istnieją. Bezpieczne do
 * uruchamiania wielokrotnie.
 *
 * Wymagana zmienna środowiskowa:
 *   DB_PATH = ścieżka do pliku .db (domyślnie /home/vh15563/data/chillinlodz.db)
 *
 * WAŻNE: katalog wskazany w DB_PATH MUSI istnieć i być zapisywalny dla
 * usera, pod którym chodzi Node.js (CloudLinux LVE). Plik .db zostanie
 * utworzony automatycznie przy pierwszym uruchomieniu.
 */

import Database from "better-sqlite3";
import path from "node:path";
import fs from "node:fs";

const DB_PATH = process.env.DB_PATH || "/home/vh15563/data/chillinlodz.db";

// Upewnij się, że katalog rodzica istnieje.
const dir = path.dirname(DB_PATH);
if (!fs.existsSync(dir)) {
  fs.mkdirSync(dir, { recursive: true });
  console.log(`[init-db] Created directory: ${dir}`);
}

console.log(`[init-db] Opening database at: ${DB_PATH}`);
const db = new Database(DB_PATH);

// WAL mode = lepsze concurrency dla web workloadu (wielu czytelników, jeden pisarz).
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

// ── Tabela: users ─────────────────────────────────────────────────
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    email           TEXT UNIQUE NOT NULL COLLATE NOCASE,
    password_hash   TEXT NOT NULL,
    first_name      TEXT NOT NULL,
    last_name       TEXT NOT NULL,
    phone           TEXT,
    email_verified  INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
`);

// ── Tabela: vouchers (schema v2) ──────────────────────────────────
//
// v2 (2026-06-12): rozszerzenie o vouchery admina (procentowe + kwotowe),
// numery sekwencyjne (V-2026-NNN), vouchery imienne bez user_id,
// status 'cancelled' i audit trail tworzenia.
//
// MIGRACJA IDEMPOTENTNA:
//   - Świeży install  → tabela tworzona od razu w v2
//   - Stary install v1 (brak kolumny sequential_number) → rename+recreate
//     z zachowaniem wszystkich istniejących wierszy
//
// Kolumny:
//   user_id               NULL = voucher dla każdego zalogowanego;
//                         NOT NULL = przypisany do konkretnego usera
//   type                  'percentage' (% zniżki) | 'fixed' (kwota PLN)
//   percentage            tylko dla type='percentage' (1–100)
//   amount_gr             tylko dla type='fixed' (grosze)
//   sequential_number     auto V-2026-NNN (generowany przez voucher_sequence)
//   recipient_name        imię/firma dla voucherów imiennych bez konta
//   note                  notatka admina
//   created_by_admin      1 gdy admin cockpit, 0 gdy system (welcome)
//   created_by_admin_email email admina który stworzył
//   used_for_pi           Stripe PaymentIntent ID (legacy compat)
//   used_for_booking_id   nasz wewnętrzny booking_id (nowe rezerwacje)
{
  const tableExists = db.prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name='vouchers'"
  ).get();

  if (!tableExists) {
    // Świeży install — stwórz od razu nowy schemat v2
    db.exec(`
      CREATE TABLE vouchers (
        id                      INTEGER PRIMARY KEY AUTOINCREMENT,
        sequential_number       INTEGER UNIQUE NOT NULL,
        user_id                 INTEGER,
        code                    TEXT UNIQUE NOT NULL COLLATE NOCASE,
        type                    TEXT NOT NULL DEFAULT 'percentage'
                                CHECK (type IN ('percentage', 'fixed')),
        percentage              INTEGER
                                CHECK (percentage IS NULL OR (percentage > 0 AND percentage <= 100)),
        amount_gr               INTEGER,
        status                  TEXT NOT NULL DEFAULT 'active'
                                CHECK (status IN ('active', 'used', 'expired', 'cancelled')),
        recipient_name          TEXT,
        note                    TEXT,
        created_by_admin        INTEGER NOT NULL DEFAULT 0,
        created_by_admin_email  TEXT,
        expires_at              TEXT,
        used_at                 TEXT,
        used_for_pi             TEXT,
        used_for_booking_id     TEXT,
        created_at              TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
      );
    `);
    console.log('[init-db] Created vouchers table (schema v2).');
  } else {
    // Tabela istnieje — sprawdź czy potrzebna migracja v1→v2
    const existingVoucherCols = new Set(
      db.pragma("table_info(vouchers)").map((c) => c.name)
    );

    if (!existingVoucherCols.has('sequential_number')) {
      console.log('[init-db] Migration: upgrading vouchers to schema v2...');
      db.exec(`
        ALTER TABLE vouchers RENAME TO vouchers_v1_backup;

        CREATE TABLE vouchers (
          id                      INTEGER PRIMARY KEY AUTOINCREMENT,
          sequential_number       INTEGER UNIQUE NOT NULL,
          user_id                 INTEGER,
          code                    TEXT UNIQUE NOT NULL COLLATE NOCASE,
          type                    TEXT NOT NULL DEFAULT 'percentage'
                                  CHECK (type IN ('percentage', 'fixed')),
          percentage              INTEGER
                                  CHECK (percentage IS NULL OR (percentage > 0 AND percentage <= 100)),
          amount_gr               INTEGER,
          status                  TEXT NOT NULL DEFAULT 'active'
                                  CHECK (status IN ('active', 'used', 'expired', 'cancelled')),
          recipient_name          TEXT,
          note                    TEXT,
          created_by_admin        INTEGER NOT NULL DEFAULT 0,
          created_by_admin_email  TEXT,
          expires_at              TEXT,
          used_at                 TEXT,
          used_for_pi             TEXT,
          used_for_booking_id     TEXT,
          created_at              TEXT NOT NULL DEFAULT (datetime('now')),
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
        );

        INSERT INTO vouchers (
          id, sequential_number, user_id, code,
          type, percentage, amount_gr,
          status, expires_at, used_at, used_for_pi, created_at
        )
        SELECT
          id, id, user_id, code,
          'percentage', percentage, NULL,
          status, expires_at, used_at, used_for_pi, created_at
        FROM vouchers_v1_backup;

        DROP TABLE vouchers_v1_backup;
      `);
      console.log('[init-db] Migration: vouchers upgraded to v2 OK.');
    }
  }
}

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_vouchers_user_id ON vouchers(user_id);
  CREATE INDEX IF NOT EXISTS idx_vouchers_code ON vouchers(code);
  CREATE INDEX IF NOT EXISTS idx_vouchers_status ON vouchers(status);
  CREATE INDEX IF NOT EXISTS idx_vouchers_seq ON vouchers(sequential_number);
`);

// ── Tabela: voucher_sequence ──────────────────────────────────────
//
// Atomowy generator numerów sekwencyjnych per rok (V-2026-NNN).
// Identyczny wzorzec jak booking_sequence. INSERT ON CONFLICT RETURNING
// w jednym statement = race-free pod wieloma Passenger workerami.
db.exec(`
  CREATE TABLE IF NOT EXISTS voucher_sequence (
    year     INTEGER PRIMARY KEY,
    last_seq INTEGER NOT NULL DEFAULT 0
  );
`);

// ── Tabela: password_resets ───────────────────────────────────────
//
// Reset hasła dwoma kanałami:
//  - SMS: 6-cyfrowy kod (method='sms')
//  - Email: 32-znakowy URL-safe token (method='email')
//
// Pole `code_or_token`:
//  - Dla SMS to "123456" (6 cyfr) — user wpisuje w formularzu
//  - Dla email to "abc123def456..." (32 znaki) — w URL: /reset-hasla/<token>
//
// `attempts` rośnie przy każdej nieudanej próbie SMS (>5 → invalid).
// `used_at` non-null po pomyślnej zmianie hasła — record jest jednorazowy.
// `expires_at` = created_at + 15 min.
db.exec(`
  CREATE TABLE IF NOT EXISTS password_resets (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id         INTEGER NOT NULL,
    method          TEXT NOT NULL CHECK (method IN ('sms', 'email')),
    code_or_token   TEXT UNIQUE NOT NULL,
    attempts        INTEGER NOT NULL DEFAULT 0,
    used_at         TEXT,
    expires_at      TEXT NOT NULL,
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id);
  CREATE INDEX IF NOT EXISTS idx_password_resets_token ON password_resets(code_or_token);
  CREATE INDEX IF NOT EXISTS idx_password_resets_expires ON password_resets(expires_at);
`);

// ── Tabela: webhook_events ────────────────────────────────────────
//
// Idempotencja webhooków Stripe. Stripe gwarantuje at-least-once delivery —
// ten sam event może przyjść kilka razy (retry po naszym 5xx, ręczny replay
// z Dashboardu, race condition po restart procesu Passenger).
//
// Logika w `src/lib/webhook-dedup.ts`:
//   - INSERT OR IGNORE z status='received' przed business logic
//   - Po zakończeniu UPDATE na 'ok' | 'error' | 'skipped'
//   - 'ok'/'skipped' = terminalny sukces → kolejne wywołania pomijane
//   - 'received'/'error' = w trakcie lub porażka → kolejne wywołanie procesuje ponownie
//     (poprawna obsługa retry po naszym 500)
//
// `payload` przechowuje JSON event.data (do debugowania, max ~100KB).
// `error_msg` non-null gdy status='error'.
db.exec(`
  CREATE TABLE IF NOT EXISTS webhook_events (
    event_id       TEXT PRIMARY KEY,
    event_type     TEXT NOT NULL,
    received_at    INTEGER NOT NULL,
    processed_at   INTEGER,
    status         TEXT NOT NULL DEFAULT 'received'
                   CHECK (status IN ('received', 'ok', 'error', 'skipped')),
    payload        TEXT,
    error_msg      TEXT
  );
`);

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_webhook_events_received_at ON webhook_events(received_at);
  CREATE INDEX IF NOT EXISTS idx_webhook_events_status ON webhook_events(status);
  CREATE INDEX IF NOT EXISTS idx_webhook_events_type ON webhook_events(event_type);
`);


// ── Tabela: booking_sequence ──────────────────────────────────────
//
// Atomowy generator sekwencji per rok dla bookingId (schema v1.1, format
// CHILL-2026-NNNNN). Generowanie w src/lib/booking-id.ts używa
//   INSERT OR UPDATE RETURNING last_seq
// co w SQLite 3.35+ jest jednym atomic statement — race-free pod wieloma
// Passenger workerami na vh.pl.
//
// Sekwencja "marnuje się" przy porzuconych rezerwacjach (klient zamyka kartę
// przed opłaceniem) — to akceptowane, alternatywą byłby update po webhook
// success (komplikuje idempotencję + klient nie widziałby ID na sukces page).
db.exec(`
  CREATE TABLE IF NOT EXISTS booking_sequence (
    year      INTEGER PRIMARY KEY,
    last_seq  INTEGER NOT NULL DEFAULT 0
  );
`);

// ── Tabela: bookings_legacy_meta ──────────────────────────────────
//
// Audit log dla pól które dziś (przed bumpem schematu v1.1) były w
// pi.metadata, a giną w kanonicznym schemacie:
//   - voucher_user_id  (który user dostał rabat)
//   - original_amount  (cena przed rabatem)
//
// Te dane przydadzą się przy księgowości / debugowaniu. Schemat v1.0 ich nie
// ma (są chillinlodz-only, Pietryna nie ma userów ani voucherów), więc trzymamy
// lokalnie. Pełen audit wszystkich rezerwacji (tabela `bookings`) wejdzie w #47.
//
// Zapisujemy w `create-checkout-session` (NIE w webhook) — webhook może się
// powtórzyć przez Stripe retry, a utworzenie sesji jest jednokrotne per próba.
// Tylko rezerwacje z voucherem trafiają tu (~10% wolumenu).
//
// Konwencje pól:
//   - `_gr` suffix = wartość w groszach (1/100 PLN), integer. Spójne z
//     PaymentIntent.amount i `*Gr` polami w `stripe-metadata.ts`.
//   - `created_at` jest INTEGER (unix ms, jak w `webhook_events.received_at`)
//     a nie TEXT/datetime('now') jak w `users`/`vouchers` — celowo, by
//     audit logi (webhook_events + bookings_legacy_meta) miały spójny format
//     czasu. App warstwa zawsze wstrzykuje `Date.now()` w `insertLegacyMeta`.
db.exec(`
  CREATE TABLE IF NOT EXISTS bookings_legacy_meta (
    booking_id              TEXT PRIMARY KEY,
    payment_intent_id       TEXT NOT NULL,
    voucher_user_id         INTEGER,
    voucher_code            TEXT,
    original_accommodation_gr INTEGER,   -- cena pobytu PRZED rabatem (grosze)
    created_at              INTEGER NOT NULL   -- unix ms
  );
`);

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_bookings_legacy_pi ON bookings_legacy_meta(payment_intent_id);
`);

// ── Tabela: processed_bookings ────────────────────────────────────
//
// Atomowa blokada cross-event dla Hostify reservation create.
//
// Problem: Stripe wysyła dwa eventy jednocześnie dla każdej udanej płatności
// Embedded Checkout: checkout.session.completed + payment_intent.succeeded.
// Oba mają różne event.id → markEventReceived() ich nie deduplikuje.
// Jeśli oba dotrą zanim którykolwiek handler skończy pracę (okno = czas
// trwania createHostifyReservation, ~1-3s), oba workery Passengera mogą
// wywołać Hostify → dwie rezerwacje dla tego samego klienta.
//
// Rozwiązanie: INSERT OR IGNORE na booking_id (PRIMARY KEY) przed
// wywołaniem Hostify. SQLite serializuje zapisy — tylko jeden INSERT wygrywa,
// drugi dostaje changes=0 i pomija Hostify. Race-free pod wieloma workerami.
//
// Kolumny event_id + event_type = audit trail: który event faktycznie
// stworzył rezerwację (przydatne do debugowania duplikatów).
// hostify_res_id uzupełniany po sukcesie createHostifyReservation().
db.exec(`
  CREATE TABLE IF NOT EXISTS processed_bookings (
    booking_id      TEXT PRIMARY KEY,
    hostify_res_id  TEXT,
    event_id        TEXT NOT NULL,
    event_type      TEXT NOT NULL,
    processed_at    INTEGER NOT NULL
  );
`);

// ── Tabela: checkout_attempts ─────────────────────────────────────
//
// Deterministyczna idempotencja tworzenia Stripe Checkout Session.
// `attempt_key` jest hashem koszyka + danych gościa + dodatków. Przy retry lub
// double-click w krótkim oknie API zwraca tę samą session/client_secret albo
// blokuje równoległy request zanim powstaną dwie płatności.
db.exec(`
  CREATE TABLE IF NOT EXISTS checkout_attempts (
    attempt_key      TEXT PRIMARY KEY,
    booking_id       TEXT NOT NULL,
    stripe_session_id TEXT,
    client_secret    TEXT,
    status           TEXT NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending', 'ready', 'error')),
    error_msg        TEXT,
    created_at       INTEGER NOT NULL,
    updated_at       INTEGER NOT NULL
  );
`);

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_checkout_attempts_created_at ON checkout_attempts(created_at);
  CREATE INDEX IF NOT EXISTS idx_checkout_attempts_status ON checkout_attempts(status);
`);

// ────────────────────────────────────────────────────────────────────────
// CANCELLED RESERVATIONS — lokalny cache ID anulowanych rezerwacji z Hostify
// ────────────────────────────────────────────────────────────────────────
//
// Background: Hostify API jest "dumb" — nie wspiera filtrów query, field
// selectorów, ani daty filter. /reservations zwraca PEŁNE 100 rezerwacji × 88
// pól (~225 KB) per page niezależnie od parametrów. Konto chillinlodz ma 3030
// rezerwacji = 31 pages × 1.8s = ~56s samego downloadu na każdy cache miss.
// Cache 5min → ~150 fetchy/dzień × 31 calls = ~4500 API calls/dzień, czas
// build strony ~125s (zweryfikowane 2026-05-30 przez Daniela).
//
// Rozwiązanie: cron sync raz dziennie pobiera wszystkie reservations,
// ekstraktuje TYLKO IDs cancelled, zapisuje do tej tabeli. fetchAllBcomRatings
// w lib/hostify.ts czyta z tej tabeli (1 SQL query, < 1ms) zamiast 31 API calls.
//
// Daily lag akceptowalny — recenzje z anulowanych rezerwacji pojawiają się
// w API Hostify z opóźnieniem, więc 24h sync interval nie wpływa na user
// experience.
//
// Cron sync: scripts/sync-hostify-cache.mjs (run via vh.pl cron 0 3 * * *)
db.exec(`
  CREATE TABLE IF NOT EXISTS cancelled_reservations (
    id          INTEGER PRIMARY KEY,
    synced_at   INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
  );
`);
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_cancelled_synced_at ON cancelled_reservations(synced_at);
`);

// ────────────────────────────────────────────────────────────────────────
// GUEST NAMES — lokalny cache imion gości z Hostify
// ────────────────────────────────────────────────────────────────────────
//
// Background: identycznie jak cancelled_reservations. Hostify ma 2655 gości
// (2026-05-30, konto chillinlodz). /guests endpoint zwraca pełne payload
// (~50 pól per guest: email, telefon, adres, dokumenty...) — my używamy
// TYLKO first_name. To 27 stron × ~1-2s = ~30-50s SAMEGO downloadu per
// cache miss. Wszystkie filtry Hostify ignorowane (sprawdzone 2026-05-30).
//
// Tabela synchronizowana przez scripts/sync-hostify-cache.mjs raz dziennie
// (vh.pl cron 0 3 * * *). fetchGuestNames w lib/hostify.ts czyta z tej
// tabeli (1 SQL query, < 1ms) zamiast 27 API calls.
db.exec(`
  CREATE TABLE IF NOT EXISTS guest_names (
    id          INTEGER PRIMARY KEY,
    first_name  TEXT    NOT NULL,
    synced_at   INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
  );
`);
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_guest_names_synced_at ON guest_names(synced_at);
`);

// ── Migracja: 6 kolumn dla Early/Late check-in (FAZA 7, 2026-05-27) ─
//
// SQLite NIE wspiera `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`. Sprawdzamy
// przez `pragma table_info(...)` i robimy ALTER tylko gdy kolumna nie istnieje.
// Idempotent — bezpieczne do wielokrotnego uruchomienia.
//
// Kolumny zapisywane w webhook handler po payment_intent.succeeded gdy klient
// wybrał early/late w formularzu rezerwacji. Cena per godzina (early_gr/late_gr)
// w groszach — TIER A (5000) lub TIER B (10000) w zależności od pojemności apt.
// actual_checkin/checkout w formacie "HH:MM" — display dla cockpit + email.
const existingCols = new Set(
  db.pragma("table_info(bookings_legacy_meta)").map((c) => c.name)
);
const earlyLateCols = [
  { name: "early_hours",     ddl: "early_hours INTEGER DEFAULT 0" },
  { name: "late_hours",      ddl: "late_hours INTEGER DEFAULT 0" },
  { name: "early_gr",        ddl: "early_gr INTEGER DEFAULT 0" },
  { name: "late_gr",         ddl: "late_gr INTEGER DEFAULT 0" },
  { name: "actual_checkin",  ddl: "actual_checkin TEXT" },   // HH:MM, NULL = standard 16:00
  { name: "actual_checkout", ddl: "actual_checkout TEXT" },  // HH:MM, NULL = standard 11:00
];
for (const col of earlyLateCols) {
  if (!existingCols.has(col.name)) {
    db.exec(`ALTER TABLE bookings_legacy_meta ADD COLUMN ${col.ddl}`);
    console.log(`[init-db] Migration: added column bookings_legacy_meta.${col.name}`);
  }
}

// ── Tabela: processed_bookings ────────────────────────────────────
//
// Atomowa blokada cross-event dla Hostify reservation create.
// Race condition: checkout.session.completed + payment_intent.succeeded
// docierają jednocześnie → oba workery Passenger mogą wejść do Hostify
// zanim którykolwiek ustawi webhook_events.status='ok'.
//
// INSERT OR IGNORE na booking_id — tylko jeden INSERT wygra (SQLite serial writes).
// Drugi dostanie changes=0 → pomija createHostifyReservation().
//
// Kolumna `event_id` + `event_type` to audit — który event faktycznie
// stworzył rezerwację w Hostify (przydatne do debugowania).
db.exec(`
  CREATE TABLE IF NOT EXISTS processed_bookings (
    booking_id      TEXT PRIMARY KEY,
    hostify_res_id  TEXT,
    event_id        TEXT NOT NULL,
    event_type      TEXT NOT NULL,
    processed_at    INTEGER NOT NULL
  );
`);

// ── Tabela: bookings ─────────────────────────────────────────────
//
// Kanoniczna tabela rezerwacji — uzupełniana przez webhook Stripe
// (checkout.session.completed / payment_intent.succeeded).
//
// Dane są odpisem Stripe metadata (schema v1.2) zapisanym lokalnie,
// co pozwala na odpytywanie historii rezerwacji użytkownika po emailu
// BEZ wywoływania Stripe API przy każdym page loadzie.
//
// `status`:
//   'paid'      — opłacona (domyślna po webhook)
//   'refunded'  — zwrócona (UPDATE po charge.refunded)
//   'cancelled' — anulowana manualnie (nieużywane, na przyszłość)
//
// `customer_email` — indeksowany, bo getBookingsByEmail() filtruje po nim.
// Wszystkie kwoty w groszach (integer), jak w Stripe i stripe-metadata.ts.
db.exec(`
  CREATE TABLE IF NOT EXISTS bookings (
    booking_id          TEXT PRIMARY KEY,
    customer_email      TEXT NOT NULL COLLATE NOCASE,
    customer_name       TEXT NOT NULL,
    customer_phone      TEXT,
    apartment_slug      TEXT NOT NULL,
    apartment_name      TEXT NOT NULL,
    apartment_id        TEXT NOT NULL,
    checkin             TEXT NOT NULL,
    checkout            TEXT NOT NULL,
    nights              INTEGER NOT NULL,
    guests              INTEGER NOT NULL,
    total_gr            INTEGER NOT NULL,
    accommodation_gr    INTEGER NOT NULL,
    cleaning_fee_gr     INTEGER NOT NULL DEFAULT 0,
    city_tax_gr         INTEGER NOT NULL DEFAULT 0,
    discount_gr         INTEGER NOT NULL DEFAULT 0,
    early_hours         INTEGER NOT NULL DEFAULT 0,
    late_hours          INTEGER NOT NULL DEFAULT 0,
    early_gr            INTEGER NOT NULL DEFAULT 0,
    late_gr             INTEGER NOT NULL DEFAULT 0,
    actual_checkin      TEXT,
    actual_checkout     TEXT,
    voucher_code        TEXT,
    voucher_discount_pct INTEGER,
    invoice_requested   INTEGER NOT NULL DEFAULT 0,
    hostify_res_id      TEXT,
    stripe_session_id   TEXT,
    status              TEXT NOT NULL DEFAULT 'paid'
                        CHECK (status IN ('paid', 'refunded', 'cancelled')),
    created_at          INTEGER NOT NULL
  );
`);

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_bookings_email ON bookings(customer_email);
  CREATE INDEX IF NOT EXISTS idx_bookings_checkin ON bookings(checkin);
  CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);
  CREATE INDEX IF NOT EXISTS idx_bookings_created_at ON bookings(created_at);
`);

// ── Migracja: tabela bookings może już istnieć na vh.pl bez nowych kolumn ─
// Dodajemy brakujące kolumny idempotentnie (SQLite nie ma ADD COLUMN IF NOT EXISTS).
const existingBookingCols = new Set(
  db.pragma("table_info(bookings)").map((c) => c.name)
);
const bookingExtraCols = [
  { name: "actual_checkin",       ddl: "actual_checkin TEXT" },
  { name: "actual_checkout",      ddl: "actual_checkout TEXT" },
  { name: "early_hours",          ddl: "early_hours INTEGER NOT NULL DEFAULT 0" },
  { name: "late_hours",           ddl: "late_hours INTEGER NOT NULL DEFAULT 0" },
  { name: "early_gr",             ddl: "early_gr INTEGER NOT NULL DEFAULT 0" },
  { name: "late_gr",              ddl: "late_gr INTEGER NOT NULL DEFAULT 0" },
  { name: "stripe_session_id",    ddl: "stripe_session_id TEXT" },
];
for (const col of bookingExtraCols) {
  if (!existingBookingCols.has(col.name)) {
    db.exec(`ALTER TABLE bookings ADD COLUMN ${col.ddl}`);
    console.log(`[init-db] Migration: added column bookings.${col.name}`);
  }
}

// ── Tabela: offers ───────────────────────────────────────────────
//
// Oferty indywidualne tworzone w panelu cockpit (moduł „Oferty").
// Administrator składa ofertę z wybranym apartamentem, zakresem dat,
// ceną promocyjną i danymi klienta; generuje link /oferta/[token],
// który klient otwiera i płaci przez Stripe Embedded Checkout (BLIK).
// Po płatności webhook tworzy rezerwację w Hostify (source=direct_admin)
// i oznacza ofertę jako 'paid'.
//
// Współdzielona z cockpitem przez ten sam plik SQLite (CHILLIN_DB_PATH
// w cockpicie == DB_PATH tutaj). Cockpit ZAPISUJE (lib/chillin-offers.ts),
// chillinlodz CZYTA (lib/offers.ts) + oznacza paid w webhooku.
//
// Wszystkie kwoty w groszach (integer), spójnie ze stripe-metadata.ts.
// `token` = URL-safe losowy identyfikator w linku oferty.
// `sequential_number` = OFF-YYYY-NNN (generator offer_sequence).
// `status`:
//   'active'    — oferta wysłana, czeka na płatność
//   'paid'      — opłacona (rezerwacja utworzona w Hostify)
//   'expired'   — minęła data ważności (expires_at)
//   'cancelled' — anulowana ręcznie w cockpicie
// `blocked`     — 1 gdy termin został ręcznie zablokowany w Hostify
//                 (kalendarz status=unavailable); webhook zdejmuje blokadę
//                 przed utworzeniem rezerwacji.
// `booking_id`  — CHILL-YYYY-NNNNN; nadawany przy pierwszym checkout
//                 (stabilny → Stripe idempotency key działa).
db.exec(`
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
`);

// ── Migracja: kolumny paid_at / paid_by_* dla istniejącej tabeli offers ──
// (SQLite nie ma ADD COLUMN IF NOT EXISTS — sprawdzamy przez pragma).
{
  const offerCols = new Set(db.pragma("table_info(offers)").map((c) => c.name));
  const offerExtra = [
    { name: "paid_at", ddl: "paid_at TEXT" },
    { name: "paid_by_name", ddl: "paid_by_name TEXT" },
    { name: "paid_by_email", ddl: "paid_by_email TEXT" },
  ];
  for (const col of offerExtra) {
    if (!offerCols.has(col.name)) {
      db.exec(`ALTER TABLE offers ADD COLUMN ${col.ddl}`);
      console.log(`[init-db] Migration: added column offers.${col.name}`);
    }
  }
}

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_offers_token ON offers(token);
  CREATE INDEX IF NOT EXISTS idx_offers_status ON offers(status);
  CREATE INDEX IF NOT EXISTS idx_offers_created ON offers(created_at);
  CREATE INDEX IF NOT EXISTS idx_offers_booking ON offers(booking_id);
`);

// ── Tabela: offer_sequence ────────────────────────────────────────
// Atomowy generator numerów ofert per rok (OFF-2026-NNN). Identyczny
// wzorzec jak voucher_sequence / booking_sequence (INSERT ON CONFLICT
// RETURNING — race-free pod wieloma workerami).
db.exec(`
  CREATE TABLE IF NOT EXISTS offer_sequence (
    year     INTEGER PRIMARY KEY,
    last_seq INTEGER NOT NULL DEFAULT 0
  );
`);

console.log("[init-db] Schema verified. Tables:");
const tables = db
  .prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
  )
  .all();
tables.forEach((t) => console.log("  -", t.name));

const userCount = db.prepare("SELECT COUNT(*) AS n FROM users").get().n;
const voucherCount = db.prepare("SELECT COUNT(*) AS n FROM vouchers").get().n;
const resetCount = db.prepare("SELECT COUNT(*) AS n FROM password_resets").get().n;
const webhookCount = db.prepare("SELECT COUNT(*) AS n FROM webhook_events").get().n;
const bookingSeq = db.prepare("SELECT year, last_seq FROM booking_sequence ORDER BY year").all();
const voucherSeq = db.prepare("SELECT year, last_seq FROM voucher_sequence ORDER BY year").all();
const legacyCount = db.prepare("SELECT COUNT(*) AS n FROM bookings_legacy_meta").get().n;
const processedBookingsCount = db.prepare("SELECT COUNT(*) AS n FROM processed_bookings").get().n;
console.log(
  `[init-db] Current state: ${userCount} users, ${voucherCount} vouchers, ` +
    `${resetCount} active resets, ${webhookCount} webhook events, ` +
    `${legacyCount} legacy booking meta records, ${processedBookingsCount} processed bookings`
);
if (bookingSeq.length > 0) {
  bookingSeq.forEach(b => console.log(`[init-db]   booking_sequence ${b.year}: last_seq=${b.last_seq}`));
}
if (voucherSeq.length > 0) {
  voucherSeq.forEach(v => console.log(`[init-db]   voucher_sequence ${v.year}: last_seq=${v.last_seq}`));
}

db.close();
console.log("[init-db] Done.");
