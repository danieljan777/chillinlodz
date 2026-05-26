#!/usr/bin/env node
/**
 * Inicjalizacja bazy SQLite dla Cockpit.
 *
 * Trzymamy tu:
 *   - audit log akcji admina (kto, kiedy, co)
 *   - przyszły tracking wysłanych SMS (gdy etap 2)
 *
 * Uruchom raz przy pierwszym deployu:
 *   DB_PATH=/home/USER/cockpit-data/cockpit.db node scripts/init-db.mjs
 */

import Database from "better-sqlite3";
import path from "node:path";
import fs from "node:fs";

const DB_PATH =
  process.env.DB_PATH || path.resolve(process.cwd(), "data/cockpit.db");

const dir = path.dirname(DB_PATH);
if (!fs.existsSync(dir)) {
  fs.mkdirSync(dir, { recursive: true });
  console.log(`[init-db] Created directory: ${dir}`);
}

console.log(`[init-db] Opening database at: ${DB_PATH}`);
const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS audit_log (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    admin_email  TEXT NOT NULL,
    action       TEXT NOT NULL,
    details      TEXT,
    ip           TEXT,
    created_at   TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at);
`);

// Pre-allocated table for next phase: SMS tracking.
db.exec(`
  CREATE TABLE IF NOT EXISTS sms_log (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    brand_key    TEXT NOT NULL,
    phone        TEXT NOT NULL,
    body         TEXT NOT NULL,
    status       TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'sent', 'failed', 'delivered')),
    provider_id  TEXT,
    error        TEXT,
    sent_at      TEXT,
    created_at   TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_sms_brand ON sms_log(brand_key);
  CREATE INDEX IF NOT EXISTS idx_sms_phone ON sms_log(phone);
  CREATE INDEX IF NOT EXISTS idx_sms_status ON sms_log(status);
`);

console.log("[init-db] Schema verified. Tables:");
const tables = db
  .prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
  )
  .all();
tables.forEach((t) => console.log("  -", t.name));

db.close();
console.log("[init-db] Done.");
