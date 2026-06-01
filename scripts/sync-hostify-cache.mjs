#!/usr/bin/env node
/**
 * Sync Hostify → lokalna SQLite cache.
 *
 * Łączy wszystkie sync targets w jednym skrypcie, jednym cron entry, jednym
 * log file. Skalowalne — żeby dodać nowy target (np. listings, calendar),
 * dopisz funkcję `syncXYZ()` i wywołaj w `main()`.
 *
 * Tło: Hostify API jest "dumb" — żadne filter query, field selector ani date
 * filter nie działa (zweryfikowane 2026-05-30). Każdy endpoint zwraca pełne
 * payload (~50-100 pól per item) per page. Konto chillinlodz ma 3030 rezerwacji
 * + 2655 gości — łącznie ~58 stron × ~1.5s = ~90s blokady przy każdym cache
 * miss. Bez lokalnej cache strony apartamentów ładowały się 125+ sekund.
 *
 * Sync targets (każdy idempotent, transactional):
 *   1. `cancelled_reservations` — IDs z status='cancelled' (~355 z 3030)
 *   2. `guest_names` — guest_id → first_name (~2655 imion)
 *
 * Uruchamiać:
 *   - Lokalnie (test):     DB_PATH=data/app.db node scripts/sync-hostify-cache.mjs
 *   - vh.pl cron (3:00 noc):
 *       0 3 * * * cd ~/chillinlodz && \
 *         source ~/nodevenv/chillinlodz/24/bin/activate && \
 *         DB_PATH=/home/vh15563/data/chillinlodz.db \
 *         node scripts/sync-hostify-cache.mjs \
 *         >> ~/logs/sync-hostify.log 2>&1
 *
 * Exit codes:
 *   0 = wszystkie sync targets OK
 *   1 = jakiś sync target failed (cron logger wychwyci, kolejny attempt jutro)
 *
 * Idempotent — bezpieczne do wielokrotnego uruchamiania w tym samym dniu.
 */

import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

// ════════════════════════════════════════════════════════════════
// CONFIG
// ════════════════════════════════════════════════════════════════

const __filename = fileURLToPath(import.meta.url);
const PROJECT_DIR = dirname(dirname(__filename));

function loadEnvLocal() {
  const envPath = resolve(PROJECT_DIR, ".env.local");
  const env = {};
  try {
    const content = readFileSync(envPath, "utf8");
    for (const line of content.split("\n")) {
      const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
      if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  } catch (e) {
    console.warn(`[sync] Cannot read .env.local: ${e.message}`);
  }
  return env;
}

const env = { ...loadEnvLocal(), ...process.env };

const HOSTIFY_API_URL = env.HOSTIFY_API_URL || "https://api-rms.hostify.com";
const HOSTIFY_API_KEY = env.HOSTIFY_API_KEY || "";
const DB_PATH = env.DB_PATH || "/home/vh15563/data/chillinlodz.db";

if (!HOSTIFY_API_KEY) {
  console.error("[sync] ❌ HOSTIFY_API_KEY not set");
  process.exit(1);
}

const PER_PAGE = 100; // Hostify ignoruje > 100
const MAX_PAGES = 50; // 50 × 100 = 5000 — buffer dla wzrostu

// ════════════════════════════════════════════════════════════════
// HTTP CLIENT
// ════════════════════════════════════════════════════════════════

async function hostifyGet(path) {
  const res = await fetch(`${HOSTIFY_API_URL}${path}`, {
    method: "GET",
    headers: {
      "x-api-key": HOSTIFY_API_KEY,
      Accept: "application/json",
    },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Hostify ${res.status} ${path}: ${body.slice(0, 200)}`);
  }
  return res.json();
}

/**
 * Generic paginated fetcher — pobiera wszystkie strony z endpointu,
 * stop gdy strona zwróci < PER_PAGE items.
 *
 * @param {string} basePath np. "/reservations" lub "/guests"
 * @param {string} responseKey np. "reservations" lub "guests"
 * @returns {Promise<{items: any[], pages: number, ms: number}>}
 */
async function fetchAllPaginated(basePath, responseKey) {
  const t0 = Date.now();
  const items = [];
  let page = 1;
  while (page <= MAX_PAGES) {
    const data = await hostifyGet(
      `${basePath}?per_page=${PER_PAGE}&page=${page}`,
    );
    const pageItems = data[responseKey] || [];
    items.push(...pageItems);
    if (pageItems.length < PER_PAGE) break;
    page += 1;
  }
  return { items, pages: page, ms: Date.now() - t0 };
}

// ════════════════════════════════════════════════════════════════
// DB CLIENT — open once, share across sync targets
// ════════════════════════════════════════════════════════════════

function openDb() {
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");

  // Ensure tables (idempotent — działa nawet jeśli init-db.mjs nie był uruchomiony)
  db.exec(`
    CREATE TABLE IF NOT EXISTS cancelled_reservations (
      id          INTEGER PRIMARY KEY,
      synced_at   INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
    );
    CREATE INDEX IF NOT EXISTS idx_cancelled_synced_at ON cancelled_reservations(synced_at);

    CREATE TABLE IF NOT EXISTS guest_names (
      id          INTEGER PRIMARY KEY,
      first_name  TEXT    NOT NULL,
      synced_at   INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
    );
    CREATE INDEX IF NOT EXISTS idx_guest_names_synced_at ON guest_names(synced_at);
  `);

  return db;
}

// ════════════════════════════════════════════════════════════════
// SYNC TARGET 1 — cancelled_reservations
// ════════════════════════════════════════════════════════════════

async function syncCancelledReservations(db) {
  console.log("[sync] ─ Cancelled reservations ─");
  const { items, pages, ms } = await fetchAllPaginated(
    "/reservations",
    "reservations",
  );
  const cancelledIds = items
    .filter((r) => typeof r.id === "number" && r.status === "cancelled")
    .map((r) => r.id);
  console.log(
    `[sync]   Hostify: ${items.length} reservations / ${pages} pages / ${ms}ms → ${cancelledIds.length} cancelled`,
  );

  if (items.length === 0) {
    console.warn(
      "[sync]   ⚠ Hostify zwrócił 0 reservations — pomijam DB update (defensywnie)",
    );
    return;
  }

  const now = Date.now();
  const txn = db.transaction((ids) => {
    const before = db
      .prepare("SELECT COUNT(*) AS n FROM cancelled_reservations")
      .get().n;
    const upsert = db.prepare(`
      INSERT INTO cancelled_reservations (id, synced_at)
      VALUES (?, ?)
      ON CONFLICT(id) DO UPDATE SET synced_at = excluded.synced_at
    `);
    for (const id of ids) upsert.run(id, now);
    const removed = db
      .prepare(`DELETE FROM cancelled_reservations WHERE synced_at < ?`)
      .run(now).changes;
    const after = db
      .prepare("SELECT COUNT(*) AS n FROM cancelled_reservations")
      .get().n;
    return { before, after, upserted: ids.length, removed };
  });
  const stats = txn(cancelledIds);
  console.log(
    `[sync]   DB: before=${stats.before}, upserted=${stats.upserted}, removed=${stats.removed}, after=${stats.after}`,
  );
}

// ════════════════════════════════════════════════════════════════
// SYNC TARGET 2 — guest_names
// ════════════════════════════════════════════════════════════════

function extractFirstName(guest) {
  // Hostify czasem zwraca pole `name` jako obiekt {first, last} a nie string.
  // Defensywnie sprawdzamy typeof i bierzemy pierwszy string z fallback chain.
  const asString = (v) => (typeof v === "string" ? v : "");
  const full = (
    asString(guest.first_name) ||
    asString(guest.name) ||
    asString(guest.full_name) ||
    asString(guest.display_name) ||
    ""
  ).trim();
  return full.split(/\s+/)[0] || null;
}

async function syncGuestNames(db) {
  console.log("[sync] ─ Guest names ─");
  const { items, pages, ms } = await fetchAllPaginated("/guests", "guests");

  // Wyciągnij {id, firstName} pary
  const guestNames = [];
  for (const g of items) {
    if (typeof g.id !== "number" || g.id <= 0) continue;
    const firstName = extractFirstName(g);
    if (firstName) guestNames.push({ id: g.id, firstName });
  }
  console.log(
    `[sync]   Hostify: ${items.length} guests / ${pages} pages / ${ms}ms → ${guestNames.length} z first_name`,
  );

  if (items.length === 0) {
    console.warn(
      "[sync]   ⚠ Hostify zwrócił 0 guests — pomijam DB update (defensywnie)",
    );
    return;
  }

  const now = Date.now();
  const txn = db.transaction((rows) => {
    const before = db
      .prepare("SELECT COUNT(*) AS n FROM guest_names")
      .get().n;
    const upsert = db.prepare(`
      INSERT INTO guest_names (id, first_name, synced_at)
      VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        first_name = excluded.first_name,
        synced_at  = excluded.synced_at
    `);
    for (const r of rows) upsert.run(r.id, r.firstName, now);
    // NIE usuwamy starszych guests — guest mógł nie być w aktualnym fetch
    // przez paginację/timing, a my nie chcemy stracić jego nazwy dla historycznej
    // recenzji. Każdy guest jest immutable (nie zmienia ID/imienia).
    const after = db
      .prepare("SELECT COUNT(*) AS n FROM guest_names")
      .get().n;
    return { before, after, upserted: rows.length };
  });
  const stats = txn(guestNames);
  console.log(
    `[sync]   DB: before=${stats.before}, upserted=${stats.upserted}, after=${stats.after}`,
  );
}

// ════════════════════════════════════════════════════════════════
// MAIN
// ════════════════════════════════════════════════════════════════

async function main() {
  const startedAt = new Date().toISOString();
  console.log(`[sync] ════ START ${startedAt} ════`);
  console.log(`[sync] DB: ${DB_PATH}`);
  console.log(`[sync] Hostify: ${HOSTIFY_API_URL}`);

  const db = openDb();
  let exitCode = 0;

  // Target 1 — cancelled reservations
  try {
    await syncCancelledReservations(db);
  } catch (e) {
    console.error(`[sync] ❌ cancelled_reservations FAIL: ${e.message}`);
    exitCode = 1;
  }

  // Target 2 — guest names
  try {
    await syncGuestNames(db);
  } catch (e) {
    console.error(`[sync] ❌ guest_names FAIL: ${e.message}`);
    exitCode = 1;
  }

  db.close();

  if (exitCode === 0) {
    console.log("[sync] ✓ All sync targets OK");
  } else {
    console.error(
      "[sync] ⚠ Some sync targets failed — see logs above. Cron retry jutro.",
    );
  }
  process.exit(exitCode);
}

main();
