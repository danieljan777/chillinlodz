import { getDb, type VoucherRow } from "../lib/db";

/**
 * Voucher logic.
 *
 * Reguła nadrzędna: voucher jest jednorazowy, przypisany na sztywno do
 * user_id, walidowany ZAWSZE po stronie serwera. Klient nigdy nie
 * decyduje o procencie zniżki — tylko podaje kod, serwer go wzbogaca
 * o procent z DB.
 *
 * Kod vouchera ma format `WELCOME-XXXXXX` (6 znaków [A-Z0-9]).
 * Dłuższy = trudniej zgadnąć, więc nawet dostęp do listy emaili nie
 * pozwala odgadnąć kodów innych userów.
 */

export const WELCOME_VOUCHER_PERCENTAGE = 5;

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // bez 0/O i 1/I (czytelność)

function randomCode(prefix = "WELCOME", len = 6): string {
  let s = "";
  for (let i = 0; i < len; i++) {
    s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  }
  return `${prefix}-${s}`;
}

/**
 * Tworzy welcome voucher dla nowego użytkownika. Wywoływane przez
 * /api/auth/register tuż po INSERT users.
 *
 * Idempotencja: jeśli user już ma aktywny welcome voucher, zwraca go
 * bez tworzenia nowego (chroni przed double-registration).
 */
export function createWelcomeVoucherForUser(userId: number): VoucherRow {
  const db = getDb();

  const existing = db
    .prepare<[number], VoucherRow>(
      `SELECT * FROM vouchers
       WHERE user_id = ? AND status = 'active'
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(userId);
  if (existing) return existing;

  // Try kilka razy — collisions na 6-znakowym kodzie są bardzo rzadkie,
  // ale UNIQUE constraint daje nam pewność.
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomCode("WELCOME", 6);
    try {
      const result = db
        .prepare(
          `INSERT INTO vouchers (user_id, code, percentage, status)
           VALUES (?, ?, ?, 'active')`
        )
        .run(userId, code, WELCOME_VOUCHER_PERCENTAGE);
      return db
        .prepare<[number | bigint], VoucherRow>(
          "SELECT * FROM vouchers WHERE id = ?"
        )
        .get(result.lastInsertRowid)!;
    } catch (e) {
      // UNIQUE collision — try again
      if (attempt === 4) throw e;
    }
  }
  throw new Error("Failed to generate unique voucher code after 5 attempts");
}

/**
 * Wszystkie vouchery użytkownika (do panelu /konto/vouchers).
 */
export function listVouchersForUser(userId: number): VoucherRow[] {
  return getDb()
    .prepare<[number], VoucherRow>(
      "SELECT * FROM vouchers WHERE user_id = ? ORDER BY created_at DESC"
    )
    .all(userId);
}

/** Aktywny voucher użytkownika (najnowszy nieuzyty). */
export function getActiveVoucherForUser(userId: number): VoucherRow | null {
  const row = getDb()
    .prepare<[number], VoucherRow>(
      `SELECT * FROM vouchers
       WHERE user_id = ? AND status = 'active'
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(userId);
  return row ?? null;
}

/** Voucher po kodzie (nie sprawdza statusu — to robi caller). */
export function findVoucherByCode(code: string): VoucherRow | null {
  const row = getDb()
    .prepare<[string], VoucherRow>(
      "SELECT * FROM vouchers WHERE code = ? COLLATE NOCASE"
    )
    .get(code.trim());
  return row ?? null;
}

export interface VoucherValidation {
  valid: boolean;
  reason?:
    | "not_found"
    | "wrong_user"
    | "already_used"
    | "expired"
    | "amount_too_low";
  voucher?: VoucherRow;
  /** Procent zniżki — z bazy, nie z requestu. */
  percentage?: number;
  /** Kwota zniżki w PLN (zaokrąglona do groszy → liczba całkowita PLN dla nas). */
  discountAmount?: number;
  /** Kwota końcowa po zniżce. */
  finalAmount?: number;
}

/**
 * Server-side walidacja vouchera dla danego usera + kwoty.
 *
 * Sprawdza KOLEJNO:
 *   1. Czy kod istnieje
 *   2. Czy należy do tego usera
 *   3. Czy nie jest już użyty
 *   4. Czy nie wygasł
 *   5. Czy kwota jest sensowna (>0)
 *
 * Wartość discount = round(amount * percentage / 100).
 */
export function validateVoucher(
  code: string,
  userId: number,
  amount: number
): VoucherValidation {
  const voucher = findVoucherByCode(code);
  if (!voucher) return { valid: false, reason: "not_found" };

  if (voucher.user_id !== userId) {
    return { valid: false, reason: "wrong_user" };
  }
  if (voucher.status === "used") {
    return { valid: false, reason: "already_used", voucher };
  }
  if (voucher.status === "expired") {
    return { valid: false, reason: "expired", voucher };
  }
  if (voucher.expires_at) {
    const exp = new Date(voucher.expires_at).getTime();
    if (Number.isFinite(exp) && exp < Date.now()) {
      return { valid: false, reason: "expired", voucher };
    }
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return { valid: false, reason: "amount_too_low", voucher };
  }

  const discountAmount = Math.round((amount * voucher.percentage) / 100);
  const finalAmount = Math.max(1, amount - discountAmount);

  return {
    valid: true,
    voucher,
    percentage: voucher.percentage,
    discountAmount,
    finalAmount,
  };
}

/**
 * Oznacza voucher jako użyty. Wywoływane przez webhook Stripe po
 * pomyślnej płatności (`payment_intent.succeeded`), żeby kolejne próby
 * tego samego kodu zwracały "already_used".
 *
 * Idempotentne: ponowne wywołanie z tym samym piId nie zmienia stanu.
 */
export function markVoucherUsed(code: string, paymentIntentId: string): void {
  const db = getDb();
  db.prepare(
    `UPDATE vouchers
       SET status = 'used',
           used_at = datetime('now'),
           used_for_pi = ?
     WHERE code = ? COLLATE NOCASE
       AND status = 'active'`
  ).run(paymentIntentId, code);
}
