#!/usr/bin/env node
/**
 * Import historycznych rezerwacji ze Stripe → tabela `bookings` w SQLite.
 *
 * Źródła danych (w kolejności priorytetu):
 *   1. Checkout Sessions (checkout.session.completed, od 2026-05-28)
 *      → metadata w session.metadata
 *   2. PaymentIntents (payment_intent.succeeded, przed migracją)
 *      → metadata w pi.metadata
 *
 * Filtr: tylko rezerwacje z metadata.site = 'chillinlodz.pl'.
 * Duplikaty (ten sam bookingId) są bezpiecznie ignorowane (INSERT OR IGNORE).
 *
 * Uruchomienie:
 *   Lokalnie (test mode):
 *     node scripts/import-stripe-bookings.mjs
 *
 *   Na vh.pl (produkcja, przez SSH):
 *     ssh vhpl
 *     cd /home/vh15563/chillinlodz
 *     source ~/nodevenv/chillinlodz/24/bin/activate
 *     DB_PATH=/home/vh15563/data/chillinlodz.db \
 *       node scripts/import-stripe-bookings.mjs
 *
 * Zmienne środowiskowe (ładowane z .env.local jeśli nie ustawione):
 *   STRIPE_SECRET_KEY  — klucz live (sk_live_...) lub test (sk_test_...)
 *   DB_PATH            — ścieżka do pliku .db (domyślnie /home/vh15563/data/chillinlodz.db)
 *
 * Skrypt jest idempotentny — można go uruchomić wiele razy bez konsekwencji.
 * Już zaimportowane bookingId są pomijane (INSERT OR IGNORE).
 *
 * Exit codes:
 *   0 = OK (lub OK z ostrzeżeniami)
 *   1 = krytyczny błąd (brak klucza Stripe, brak dostępu do DB)
 */

import Database from "better-sqlite3";
import path from "node:path";
import fs from "node:fs";
import { createRequire } from "node:module";

// ── Ładowanie .env.local jeśli zmienne nie są jeszcze ustawione ──────────────
function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split("\n");
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx < 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}
loadEnvLocal();

// ── Konfiguracja ──────────────────────────────────────────────────────────────
const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY;
const DB_PATH = process.env.DB_PATH || "/home/vh15563/data/chillinlodz.db";
const SITE_ID = "chillinlodz.pl";
const DRY_RUN = process.argv.includes("--dry-run");

if (!STRIPE_SECRET_KEY) {
  console.error("[import-stripe] BŁĄD: brak STRIPE_SECRET_KEY w .env.local lub zmiennych środowiskowych");
  process.exit(1);
}

const isLive = STRIPE_SECRET_KEY.startsWith("sk_live_");
console.log(`[import-stripe] Tryb: ${isLive ? "🟢 LIVE" : "🔵 TEST"}`);
console.log(`[import-stripe] DB:   ${DB_PATH}`);
console.log(`[import-stripe] Dry run: ${DRY_RUN ? "TAK (brak zapisu)" : "NIE (zapis do DB)"}`);
console.log("");

// ── Stripe SDK (dynamic import, CommonJS compat) ──────────────────────────────
const require = createRequire(import.meta.url);
let Stripe;
try {
  Stripe = require("stripe");
  // Obsługa esm default export
  if (Stripe.default) Stripe = Stripe.default;
} catch {
  console.error("[import-stripe] BŁĄD: pakiet 'stripe' nie zainstalowany. Uruchom: npm install");
  process.exit(1);
}
const stripe = new Stripe(STRIPE_SECRET_KEY, { apiVersion: "2025-03-31.basil" });

// ── SQLite ────────────────────────────────────────────────────────────────────
const dir = path.dirname(DB_PATH);
if (!fs.existsSync(dir)) {
  console.error(`[import-stripe] BŁĄD: katalog ${dir} nie istnieje. Uruchom najpierw init-db.mjs`);
  process.exit(1);
}
const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

// Sprawdź czy tabela bookings istnieje
const tableExists = db
  .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='bookings'")
  .get();
if (!tableExists) {
  console.error("[import-stripe] BŁĄD: tabela 'bookings' nie istnieje. Uruchom najpierw init-db.mjs");
  process.exit(1);
}

// ── Prepared statements ───────────────────────────────────────────────────────
const insertStmt = db.prepare(`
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
    ?, ?
  )
`);

// ── Parser metadata ───────────────────────────────────────────────────────────
/**
 * Parsuje płaskie Stripe metadata → obiekt domenowy.
 * Tolerancyjny: brakujące opcjonalne pola = undefined/null.
 */
function parseMeta(meta) {
  if (!meta || !meta.bookingId || !meta.apartmentId) return null;
  if (meta.site !== SITE_ID) return null;

  return {
    bookingId:          meta.bookingId,
    customerEmail:      (meta.customerEmail || "").toLowerCase(),
    customerName:       meta.customerName || "",
    customerPhone:      meta.customerPhone || null,
    apartmentSlug:      meta.apartmentSlug || "",
    apartmentName:      meta.apartmentName || "",
    apartmentId:        meta.apartmentId || "",
    checkin:            meta.checkin || "",
    checkout:           meta.checkout || "",
    nights:             parseInt(meta.nights, 10) || 0,
    guests:             parseInt(meta.guests, 10) || 1,
    totalGr:            parseInt(meta.totalGr, 10) || 0,
    accommodationGr:    parseInt(meta.accommodationPriceGr, 10) || 0,
    cleaningFeeGr:      parseInt(meta.cleaningFeeGr, 10) || 0,
    cityTaxGr:          parseInt(meta.cityTaxGr, 10) || 0,
    discountGr:         parseInt(meta.discountGr, 10) || 0,
    earlyHours:         parseInt(meta.earlyCheckinHours, 10) || 0,
    lateHours:          parseInt(meta.lateCheckoutHours, 10) || 0,
    earlyGr:            parseInt(meta.earlyCheckinGr, 10) || 0,
    lateGr:             parseInt(meta.lateCheckoutGr, 10) || 0,
    actualCheckin:      meta.actualCheckinTime || null,
    actualCheckout:     meta.actualCheckoutTime || null,
    voucherCode:        meta.voucherCode || null,
    voucherDiscountPct: meta.voucherDiscountPercent ? parseInt(meta.voucherDiscountPercent, 10) : null,
    invoiceRequested:   meta.invoiceRequested === "true" ? 1 : 0,
  };
}

// ── Zapis do DB ───────────────────────────────────────────────────────────────
function insertBooking({ parsed, hostifyResId, stripeSessionId, createdAt, status }) {
  if (DRY_RUN) return { changes: 1 }; // symulacja w dry run
  return insertStmt.run(
    parsed.bookingId,
    parsed.customerEmail,
    parsed.customerName,
    parsed.customerPhone,
    parsed.apartmentSlug,
    parsed.apartmentName,
    parsed.apartmentId,
    parsed.checkin,
    parsed.checkout,
    parsed.nights,
    parsed.guests,
    parsed.totalGr,
    parsed.accommodationGr,
    parsed.cleaningFeeGr,
    parsed.cityTaxGr,
    parsed.discountGr,
    parsed.earlyHours,
    parsed.lateHours,
    parsed.earlyGr,
    parsed.lateGr,
    parsed.actualCheckin,
    parsed.actualCheckout,
    parsed.voucherCode,
    parsed.voucherDiscountPct,
    parsed.invoiceRequested,
    hostifyResId || null,
    stripeSessionId || null,
    status,
    createdAt,
  );
}

// ── Pobierz processed_bookings → hostify_res_id lookup ───────────────────────
// Tabela processed_bookings ma mapowanie bookingId → hostify_res_id zapisane
// przez webhook handler. Używamy go by uzupełnić hostify_res_id w imporcie.
const hostifyLookup = new Map();
const processedRows = db.prepare("SELECT booking_id, hostify_res_id FROM processed_bookings").all();
for (const row of processedRows) {
  if (row.hostify_res_id) hostifyLookup.set(row.booking_id, row.hostify_res_id);
}
console.log(`[import-stripe] Załadowano ${hostifyLookup.size} hostify_res_id z processed_bookings`);

// ── Statystyki ────────────────────────────────────────────────────────────────
const stats = {
  sessions:       { scanned: 0, parsed: 0, inserted: 0, skipped: 0, ignored: 0 },
  paymentIntents: { scanned: 0, parsed: 0, inserted: 0, skipped: 0, ignored: 0 },
  errors: [],
};

// ── FAZA 1: Checkout Sessions ─────────────────────────────────────────────────
console.log("=== FAZA 1: Checkout Sessions ===");
console.log("[import-stripe] Pobieranie zakończonych sesji (checkout.session = completed + paid)...");

let sessionCursor = null;
do {
  const params = {
    limit: 100,
    expand: ["data.payment_intent"],
  };
  if (sessionCursor) params.starting_after = sessionCursor;

  let page;
  try {
    page = await stripe.checkout.sessions.list(params);
  } catch (e) {
    console.error("[import-stripe] BŁĄD pobierania Checkout Sessions:", e.message);
    stats.errors.push(`Sessions API: ${e.message}`);
    break;
  }

  for (const session of page.data) {
    stats.sessions.scanned++;

    // Tylko opłacone i zakończone
    if (session.status !== "complete" || session.payment_status !== "paid") {
      stats.sessions.ignored++;
      continue;
    }

    const meta = session.metadata || {};
    const parsed = parseMeta(meta);
    if (!parsed) {
      stats.sessions.ignored++;
      continue;
    }

    stats.sessions.parsed++;

    // Pobierz hostify_res_id z lokalnej cache
    const hostifyResId = hostifyLookup.get(parsed.bookingId) || null;

    // Ustal status: sprawdź charge refund przez payment_intent
    let status = "paid";
    try {
      const pi = typeof session.payment_intent === "string"
        ? await stripe.paymentIntents.retrieve(session.payment_intent, { expand: ["latest_charge"] })
        : session.payment_intent;
      const charge = pi?.latest_charge;
      if (charge && typeof charge === "object") {
        if (charge.refunded || charge.amount_refunded >= charge.amount) {
          status = "refunded";
        }
      }
    } catch {
      // Nie przerywamy — status zostaje 'paid'
    }

    const createdAt = session.created ? session.created * 1000 : Date.now();
    const result = insertBooking({
      parsed,
      hostifyResId,
      stripeSessionId: session.id,
      createdAt,
      status,
    });

    if (result.changes > 0) {
      stats.sessions.inserted++;
      console.log(`  ✓ ${parsed.bookingId}  ${parsed.checkin}→${parsed.checkout}  ${parsed.customerName}  ${(parsed.totalGr / 100).toFixed(2)} PLN${status === "refunded" ? "  [REFUND]" : ""}`);
    } else {
      stats.sessions.skipped++;
    }
  }

  sessionCursor = page.has_more ? page.data[page.data.length - 1]?.id : null;
} while (sessionCursor);

console.log(`\n[import-stripe] Sessions: przeskanowano=${stats.sessions.scanned}, ` +
  `sparsowanych=${stats.sessions.parsed}, wstawionych=${stats.sessions.inserted}, ` +
  `pominięto (duplikat)=${stats.sessions.skipped}, ignorowanych=${stats.sessions.ignored}`);

// ── FAZA 2: PaymentIntents (legacy — przed migracją 2026-05-28) ───────────────
console.log("\n=== FAZA 2: PaymentIntents (legacy) ===");
console.log("[import-stripe] Pobieranie zakończonych PaymentIntentów...");

let piCursor = null;
do {
  const params = {
    limit: 100,
    expand: ["data.latest_charge"],
  };
  if (piCursor) params.starting_after = piCursor;

  let page;
  try {
    page = await stripe.paymentIntents.list(params);
  } catch (e) {
    console.error("[import-stripe] BŁĄD pobierania PaymentIntents:", e.message);
    stats.errors.push(`PaymentIntents API: ${e.message}`);
    break;
  }

  for (const pi of page.data) {
    stats.paymentIntents.scanned++;

    // Tylko zakończone sukcesem
    if (pi.status !== "succeeded") {
      stats.paymentIntents.ignored++;
      continue;
    }

    const meta = pi.metadata || {};
    const parsed = parseMeta(meta);
    if (!parsed) {
      stats.paymentIntents.ignored++;
      continue;
    }

    stats.paymentIntents.parsed++;

    // Pobierz hostify_res_id
    const hostifyResId = hostifyLookup.get(parsed.bookingId) || null;

    // Ustal status z charge
    let status = "paid";
    const charge = pi.latest_charge;
    if (charge && typeof charge === "object") {
      if (charge.refunded || charge.amount_refunded >= charge.amount) {
        status = "refunded";
      }
    }

    const createdAt = pi.created ? pi.created * 1000 : Date.now();
    const result = insertBooking({
      parsed,
      hostifyResId,
      stripeSessionId: null,
      createdAt,
      status,
    });

    if (result.changes > 0) {
      stats.paymentIntents.inserted++;
      console.log(`  ✓ ${parsed.bookingId}  ${parsed.checkin}→${parsed.checkout}  ${parsed.customerName}  ${(parsed.totalGr / 100).toFixed(2)} PLN${status === "refunded" ? "  [REFUND]" : ""}`);
    } else {
      stats.paymentIntents.skipped++;
    }
  }

  piCursor = page.has_more ? page.data[page.data.length - 1]?.id : null;
} while (piCursor);

console.log(`\n[import-stripe] PaymentIntents: przeskanowano=${stats.paymentIntents.scanned}, ` +
  `sparsowanych=${stats.paymentIntents.parsed}, wstawionych=${stats.paymentIntents.inserted}, ` +
  `pominięto (duplikat)=${stats.paymentIntents.skipped}, ignorowanych=${stats.paymentIntents.ignored}`);

// ── Podsumowanie ──────────────────────────────────────────────────────────────
const totalInserted = stats.sessions.inserted + stats.paymentIntents.inserted;
const totalSkipped  = stats.sessions.skipped  + stats.paymentIntents.skipped;

console.log(`
════════════════════════════════════════════════════════
  IMPORT ZAKOŃCZONY${DRY_RUN ? " (DRY RUN — nic nie zapisano)" : ""}
  Łącznie wstawionych: ${totalInserted}
  Pominięto duplikatów: ${totalSkipped}
  Błędów: ${stats.errors.length}
════════════════════════════════════════════════════════`);

if (stats.errors.length > 0) {
  console.error("\nBŁĘDY:");
  for (const e of stats.errors) console.error("  -", e);
}

// Weryfikacja końcowa
const bookingCount = db.prepare("SELECT COUNT(*) AS n FROM bookings").get().n;
console.log(`\n[import-stripe] Tabela bookings ma teraz ${bookingCount} rekordów.`);

db.close();
process.exit(stats.errors.length > 0 ? 1 : 0);
