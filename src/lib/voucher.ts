import { getDb, type VoucherRow } from "../lib/db";

/**
 * Voucher logic (schema v2 — 2026-06-12).
 *
 * Dwa typy voucherów:
 *   - 'percentage'  — procentowa zniżka od ceny pobytu
 *   - 'fixed'       — stała kwota w PLN (kwotowy)
 *
 * Dwa tryby tworzenia:
 *   - system (welcome)  — createWelcomeVoucherForUser(), user_id != null
 *   - admin (cockpit)   — createAdminVoucher(), user_id może być null
 *
 * Reguła walidacji:
 *   - user_id != null → tylko ten user może użyć
 *   - user_id == null → każdy zalogowany user (first-come)
 *
 * Numeracja: V-2026-001, V-2026-002, ...  (voucher_sequence per rok)
 * Kod: CHILL-XXXXXX (lub WELCOME-XXXXXX dla welcome voucherów)
 *
 * Jednorazowy: active → used (lub cancelled przez admina).
 */

export const WELCOME_VOUCHER_PERCENTAGE = 5;

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // bez 0/O i 1/I

function randomCode(prefix: string, len = 6): string {
  let s = "";
  for (let i = 0; i < len; i++) {
    s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  }
  return `${prefix}-${s}`;
}

// ── Sekwencja numerów V-2026-NNN ──────────────────────────────────

interface SeqRow { last_seq: number }

/**
 * Atomowo generuje następny numer sekwencyjny vouchera per rok.
 * Zwraca { number: 42, formatted: "V-2026-042" }.
 */
export function nextVoucherSeqNumber(year: number = new Date().getFullYear()): {
  number: number;
  formatted: string;
} {
  const db = getDb();
  const row = db
    .prepare<[number], SeqRow>(`
      INSERT INTO voucher_sequence (year, last_seq) VALUES (?, 1)
      ON CONFLICT(year) DO UPDATE SET last_seq = last_seq + 1
      RETURNING last_seq
    `)
    .get(year)!;
  return {
    number: row.last_seq,
    formatted: `V-${year}-${String(row.last_seq).padStart(3, "0")}`,
  };
}

// ── Tworzenie voucherów ───────────────────────────────────────────

/**
 * Tworzy welcome voucher (5%) dla nowego użytkownika.
 * Idempotentne — jeśli user ma już aktywny, zwraca go.
 */
export function createWelcomeVoucherForUser(userId: number): VoucherRow {
  const db = getDb();
  const existing = db
    .prepare<[number], VoucherRow>(
      `SELECT * FROM vouchers WHERE user_id = ? AND status = 'active' ORDER BY created_at DESC LIMIT 1`
    )
    .get(userId);
  if (existing) return existing;

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomCode("WELCOME", 6);
    const seq = nextVoucherSeqNumber();
    try {
      const result = db
        .prepare(
          `INSERT INTO vouchers
             (sequential_number, user_id, code, type, percentage, status)
           VALUES (?, ?, ?, 'percentage', ?, 'active')`
        )
        .run(seq.number, userId, code, WELCOME_VOUCHER_PERCENTAGE);
      return db
        .prepare<[number | bigint], VoucherRow>(
          "SELECT * FROM vouchers WHERE id = ?"
        )
        .get(result.lastInsertRowid)!;
    } catch {
      if (attempt === 4) throw new Error("Failed to generate unique voucher code");
    }
  }
  throw new Error("Unreachable");
}

export interface AdminVoucherParams {
  /** Procentowy (1–100) lub undefined gdy type='fixed' */
  percentage?: number;
  /** Kwota w groszach, gdy type='fixed' */
  amountGr?: number;
  type: "percentage" | "fixed";
  /** null = bez wygaśnięcia */
  expiresAt?: string | null;
  /** ID użytkownika chillinlodz.pl (zarejestrowany klient) */
  userId?: number | null;
  /** Imię/Firma dla vouchera imiennego (niezarejestrowany klient) */
  recipientName?: string | null;
  /** Notatka admina */
  note?: string | null;
  /** Email admina który tworzy */
  adminEmail: string;
}

/**
 * Tworzy voucher z cockpitu admina.
 * Obsługuje oba typy (procentowy i kwotowy) i oba tryby przypisania.
 */
export function createAdminVoucher(params: AdminVoucherParams): VoucherRow {
  const db = getDb();
  const seq = nextVoucherSeqNumber();

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomCode("CHILL", 6);
    try {
      const result = db
        .prepare(
          `INSERT INTO vouchers (
             sequential_number, user_id, code, type,
             percentage, amount_gr,
             status, expires_at,
             recipient_name, note,
             created_by_admin, created_by_admin_email
           ) VALUES (
             ?, ?, ?, ?,
             ?, ?,
             'active', ?,
             ?, ?,
             1, ?
           )`
        )
        .run(
          seq.number,
          params.userId ?? null,
          code,
          params.type,
          params.type === "percentage" ? (params.percentage ?? null) : null,
          params.type === "fixed" ? (params.amountGr ?? null) : null,
          params.expiresAt ?? null,
          params.recipientName ?? null,
          params.note ?? null,
          params.adminEmail
        );
      return db
        .prepare<[number | bigint], VoucherRow>(
          "SELECT * FROM vouchers WHERE id = ?"
        )
        .get(result.lastInsertRowid)!;
    } catch {
      if (attempt === 4) throw new Error("Failed to generate unique voucher code");
    }
  }
  throw new Error("Unreachable");
}

// ── Odczyt voucherów ──────────────────────────────────────────────

/** Wszystkie vouchery użytkownika (panel /konto/vouchers). */
export function listVouchersForUser(userId: number): VoucherRow[] {
  return getDb()
    .prepare<[number], VoucherRow>(
      "SELECT * FROM vouchers WHERE user_id = ? ORDER BY created_at DESC"
    )
    .all(userId);
}

/** Aktywny voucher użytkownika (najnowszy nieużyty). */
export function getActiveVoucherForUser(userId: number): VoucherRow | null {
  const row = getDb()
    .prepare<[number], VoucherRow>(
      `SELECT * FROM vouchers WHERE user_id = ? AND status = 'active' ORDER BY created_at DESC LIMIT 1`
    )
    .get(userId);
  return row ?? null;
}

/** Voucher po kodzie (nie sprawdza statusu). */
export function findVoucherByCode(code: string): VoucherRow | null {
  const row = getDb()
    .prepare<[string], VoucherRow>(
      "SELECT * FROM vouchers WHERE code = ? COLLATE NOCASE"
    )
    .get(code.trim());
  return row ?? null;
}

/** Voucher po sequential_number (dla cockpit). */
export function findVoucherBySeq(seqNumber: number): VoucherRow | null {
  const row = getDb()
    .prepare<[number], VoucherRow>(
      "SELECT * FROM vouchers WHERE sequential_number = ?"
    )
    .get(seqNumber);
  return row ?? null;
}

/** Wszystkie vouchery (dla cockpit) — opcjonalnie filtr statusu. */
export function listAllVouchers(options?: {
  status?: "active" | "used" | "expired" | "cancelled" | "all";
  limit?: number;
  offset?: number;
}): VoucherRow[] {
  const { status = "all", limit = 200, offset = 0 } = options ?? {};
  const db = getDb();
  if (status === "all") {
    return db
      .prepare<[number, number], VoucherRow>(
        "SELECT * FROM vouchers ORDER BY created_at DESC LIMIT ? OFFSET ?"
      )
      .all(limit, offset);
  }
  return db
    .prepare<[string, number, number], VoucherRow>(
      "SELECT * FROM vouchers WHERE status = ? ORDER BY created_at DESC LIMIT ? OFFSET ?"
    )
    .all(status, limit, offset);
}

/** Liczba voucherów per status (dla statystyk cockpit). */
export function countVouchersByStatus(): Record<string, number> {
  const rows = getDb()
    .prepare<[], { status: string; cnt: number }>(
      "SELECT status, COUNT(*) AS cnt FROM vouchers GROUP BY status"
    )
    .all();
  const counts: Record<string, number> = { active: 0, used: 0, expired: 0, cancelled: 0 };
  for (const r of rows) counts[r.status] = r.cnt;
  return counts;
}

// ── Walidacja ─────────────────────────────────────────────────────

export interface VoucherValidation {
  valid: boolean;
  reason?:
    | "not_found"
    | "wrong_user"
    | "already_used"
    | "cancelled"
    | "expired"
    | "amount_too_low";
  voucher?: VoucherRow;
  /** Procent zniżki (tylko dla type='percentage'). */
  percentage?: number;
  /** Kwota zniżki w PLN (zaokrąglona). */
  discountAmount?: number;
  /** Kwota końcowa po zniżce w PLN. */
  finalAmount?: number;
  /** Typ vouchera (do front-endu). */
  type?: "percentage" | "fixed";
}

/**
 * Server-side walidacja vouchera.
 *
 * Sprawdza KOLEJNO:
 *   1. Czy kod istnieje
 *   2. Czy user pasuje (user_id != null → musi zgadzać się z userId)
 *   3. Czy nie anulowany / użyty / wygasły
 *   4. Oblicza kwotę zniżki
 *
 * Uwaga: userId = null może być przekazane dla anonimowych voucherów
 * (admin-created z user_id = null). Taki voucher może użyć każdy
 * zalogowany user.
 *
 * @param amount — kwota PRZED rabatem w PLN (accommodation_price * quantity).
 */
export function validateVoucher(
  code: string,
  userId: number | null,
  amount: number
): VoucherValidation {
  const voucher = findVoucherByCode(code);
  if (!voucher) return { valid: false, reason: "not_found" };

  // Voucher przypisany do konkretnego usera — sprawdź dopasowanie
  if (voucher.user_id !== null && voucher.user_id !== userId) {
    return { valid: false, reason: "wrong_user" };
  }

  if (voucher.status === "used") return { valid: false, reason: "already_used", voucher };
  if (voucher.status === "cancelled") return { valid: false, reason: "cancelled", voucher };
  if (voucher.status === "expired") return { valid: false, reason: "expired", voucher };

  if (voucher.expires_at) {
    const exp = new Date(voucher.expires_at).getTime();
    if (Number.isFinite(exp) && exp < Date.now()) {
      return { valid: false, reason: "expired", voucher };
    }
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    return { valid: false, reason: "amount_too_low", voucher };
  }

  let discountAmount: number;
  let percentage: number | undefined;

  if (voucher.type === "fixed") {
    // Kwotowy — zniżka w PLN (cap: nie więcej niż cena)
    const fixedPln = (voucher.amount_gr ?? 0) / 100;
    discountAmount = Math.min(fixedPln, amount);
  } else {
    // Procentowy
    percentage = voucher.percentage ?? 0;
    discountAmount = Math.round((amount * percentage) / 100);
  }

  const finalAmount = Math.max(0.01, amount - discountAmount);

  return {
    valid: true,
    voucher,
    type: voucher.type,
    percentage,
    discountAmount,
    finalAmount,
  };
}

// ── Zapis statusu ─────────────────────────────────────────────────

/**
 * Oznacza voucher jako użyty. Wywoływane przez webhook Stripe.
 * Idempotentne.
 *
 * @param code           kod vouchera
 * @param piOrSessionId  Stripe PaymentIntent ID lub Checkout Session ID
 * @param bookingId      nasz wewnętrzny booking_id (opcjonalny)
 */
export function markVoucherUsed(
  code: string,
  piOrSessionId: string,
  bookingId?: string | null
): void {
  const db = getDb();
  db.prepare(
    `UPDATE vouchers
       SET status             = 'used',
           used_at            = datetime('now'),
           used_for_pi        = ?,
           used_for_booking_id = COALESCE(?, used_for_booking_id)
     WHERE code = ? COLLATE NOCASE
       AND status = 'active'`
  ).run(piOrSessionId, bookingId ?? null, code);
}

/**
 * Anuluje voucher (cockpit). Tylko aktywne vouchery można anulować.
 * Zwraca true jeśli anulowano, false jeśli voucher nie był aktywny.
 */
export function cancelVoucher(id: number, adminEmail: string): boolean {
  const db = getDb();
  const result = db
    .prepare(
      `UPDATE vouchers
         SET status = 'cancelled',
             note   = COALESCE(note || ' | ', '') || 'Anulowany przez ' || ? || ' ' || datetime('now')
       WHERE id = ? AND status = 'active'`
    )
    .run(adminEmail, id);
  return result.changes > 0;
}

// ── Helpery formatowania ──────────────────────────────────────────

/** Formatuje wartość vouchera do wyświetlenia (np. "5%" lub "50 zł"). */
export function formatVoucherValue(v: Pick<VoucherRow, "type" | "percentage" | "amount_gr">): string {
  if (v.type === "fixed") {
    const pln = ((v.amount_gr ?? 0) / 100).toLocaleString("pl-PL", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
    return `${pln} zł`;
  }
  return `${v.percentage ?? 0}%`;
}

/** Formatuje numer sekwencyjny V-YYYY-NNN z surowej liczby. */
export function formatVoucherSeq(seqNumber: number, year?: number): string {
  const y = year ?? new Date().getFullYear();
  return `V-${y}-${String(seqNumber).padStart(3, "0")}`;
}
