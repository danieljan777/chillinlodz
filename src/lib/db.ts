import Database from "better-sqlite3";
import path from "node:path";
import fs from "node:fs";

/**
 * SQLite singleton.
 *
 * Konfiguracja przez env:
 *   DB_PATH = /home/vh15563/data/chillinlodz.db (domyślnie na vh.pl)
 *           = dowolna ścieżka podana jawnie w env
 *
 * Plik utworzy się automatycznie przy pierwszym połączeniu, ale schemat
 * tabel MUSI być zaaplikowany wcześniej przez `node scripts/init-db.mjs`.
 *
 * Używamy WAL mode dla lepszej wydajności pod współbieżnością — Next.js
 * często uruchamia kilka serverless workerów równolegle.
 */

const DB_PATH =
  process.env.DB_PATH || "/home/vh15563/data/chillinlodz.db";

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

// ── Typy współdzielone z całą aplikacją ────────────────────────────

export interface UserRow {
  id: number;
  email: string;
  password_hash: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  email_verified: number; // 0/1
  created_at: string;
  updated_at: string;
}

export interface VoucherRow {
  id: number;
  sequential_number: number;        // numer sekwencyjny V-2026-NNN
  user_id: number | null;           // NULL = każdy zalogowany może użyć
  code: string;
  type: "percentage" | "fixed";
  percentage: number | null;        // NULL dla type='fixed'
  amount_gr: number | null;         // NULL dla type='percentage', wartość w groszach
  status: "active" | "used" | "expired" | "cancelled";
  recipient_name: string | null;    // imię/firma dla vouchera imiennego bez konta
  note: string | null;              // notatka admina
  created_by_admin: number;         // 0 = system, 1 = admin cockpit
  created_by_admin_email: string | null;
  expires_at: string | null;
  used_at: string | null;
  used_for_pi: string | null;       // legacy Stripe PaymentIntent ID
  used_for_booking_id: string | null; // nasz wewnętrzny booking_id
  created_at: string;
}

/** Wersja Usera wystawiana na zewnątrz (bez password_hash). */
export interface PublicUser {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  emailVerified: boolean;
  createdAt: string;
}

export function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    email: row.email,
    firstName: row.first_name,
    lastName: row.last_name,
    phone: row.phone,
    emailVerified: row.email_verified === 1,
    createdAt: row.created_at,
  };
}
