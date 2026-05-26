import Database from "better-sqlite3";
import path from "node:path";
import fs from "node:fs";

/**
 * SQLite — singleton.
 *
 * Cockpit DB jest CAŁKOWICIE oddzielne od chillinlodz.pl czy pietrynaapartments.
 * Trzymamy tu:
 *   - log akcji admina (audit trail)
 *   - cache odpowiedzi Hostify (żeby nie odbijać API przy każdym refreshu)
 *   - listę wysłanych SMS (gdy dojdzie etap 2)
 *
 * Konfiguracja: DB_PATH w .env.local
 */

const DB_PATH =
  process.env.DB_PATH || path.resolve(process.cwd(), "data/cockpit.db");

let _db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (_db) return _db;
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  _db = new Database(DB_PATH);
  _db.pragma("journal_mode = WAL");
  _db.pragma("foreign_keys = ON");
  return _db;
}

// ── Typy do audit log + przyszłej tabeli SMS ─────────────────────

export interface AuditLogRow {
  id: number;
  admin_email: string;
  action: string;
  details: string | null;
  ip: string | null;
  created_at: string;
}
