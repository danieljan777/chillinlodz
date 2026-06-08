import crypto from "node:crypto";
import { getDb, type UserRow } from "../lib/db";

/**
 * Logika resetu hasła.
 *
 * Dwie metody:
 *   - SMS: 6-cyfrowy kod, wpisywany ręcznie
 *   - Email: 32-znakowy URL-safe token, w linku /reset-hasla/<token>
 *
 * Reguły bezpieczeństwa:
 *   - Każdy reset wygasa po 15 minutach (RESET_TTL_MS)
 *   - Max 5 nieudanych prób kodu SMS — potem cały record invalid
 *   - Po pomyślnej zmianie hasła, record jest oznaczany used_at
 *   - Tworzenie nowego resetu unieważnia stare aktywne resety tego usera
 *   - Rate limit: max 3 resety per email per hour (zapobiega flood SMS-ami)
 */

const RESET_TTL_MS = 15 * 60 * 1000; // 15 min
const MAX_ATTEMPTS = 5;
const RATE_LIMIT_PER_HOUR = 3;

export interface PasswordResetRow {
  id: number;
  user_id: number;
  method: "sms" | "email";
  code_or_token: string;
  attempts: number;
  used_at: string | null;
  expires_at: string;
  created_at: string;
}

function randomDigits(len: number): string {
  let s = "";
  for (let i = 0; i < len; i++) {
    s += Math.floor(Math.random() * 10).toString();
  }
  return s;
}

function randomToken(bytes = 24): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export interface RateLimitCheck {
  allowed: boolean;
  recentCount: number;
  /** Sekund do następnej dozwolonej próby. */
  retryAfterSeconds?: number;
}

export function checkRateLimit(userId: number): RateLimitCheck {
  const db = getDb();
  const result = db
    .prepare<[number], { n: number }>(
      `SELECT COUNT(*) AS n FROM password_resets
       WHERE user_id = ?
         AND created_at > datetime('now', '-1 hour')`
    )
    .get(userId);

  const count = result?.n ?? 0;
  if (count >= RATE_LIMIT_PER_HOUR) {
    // Znajdź najwcześniejszy z ostatniej godziny — wtedy następny w 1h od niego.
    const earliest = db
      .prepare<[number], { created_at: string }>(
        `SELECT created_at FROM password_resets
         WHERE user_id = ?
           AND created_at > datetime('now', '-1 hour')
         ORDER BY created_at ASC LIMIT 1`
      )
      .get(userId);
    const retryAfter = earliest
      ? Math.max(
          0,
          3600 -
            Math.floor(
              (Date.now() - new Date(earliest.created_at).getTime()) / 1000
            )
        )
      : 60;
    return { allowed: false, recentCount: count, retryAfterSeconds: retryAfter };
  }
  return { allowed: true, recentCount: count };
}

interface CreateResetResult {
  reset: PasswordResetRow;
  /** Wartość do wysłania kanałem (kod 6-cyfrowy lub token URL-safe). */
  codeOrToken: string;
}

/**
 * Tworzy nowy rekord resetu. Unieważnia stare aktywne resety tego usera
 * (oznacza je jako used_at = now), żeby nie było wątpliwości który kod
 * jest "ten najnowszy".
 */
export function createReset(
  userId: number,
  method: "sms" | "email"
): CreateResetResult {
  const db = getDb();

  // Wartość kodu/tokenu zależy od metody.
  let codeOrToken: string;
  // Próbujemy kilka razy w razie kolizji UNIQUE.
  for (let attempt = 0; attempt < 5; attempt++) {
    codeOrToken = method === "sms" ? randomDigits(6) : randomToken(24);
    try {
      // WAŻNE: zachowujemy pełny format ISO 8601 z sufiksem "Z" (UTC).
      // Wcześniej `.replace("T"," ").slice(0,19)` obcinało znacznik strefy,
      // przez co `new Date(reset.expires_at)` w verifyReset() parsował string
      // jako CZAS LOKALNY serwera zamiast UTC — przy Europe/Warsaw (UTC+2 latem)
      // dawało to różnicę ~2h, więc 15-minutowy kod wydawał się wygasły
      // natychmiast po utworzeniu. "Z" usuwa wszelką niejednoznaczność.
      const expiresAt = new Date(Date.now() + RESET_TTL_MS).toISOString();

      // W jednej transakcji: invaliduj stare aktywne + insert nowy.
      const tx = db.transaction(() => {
        db.prepare(
          `UPDATE password_resets SET used_at = datetime('now')
           WHERE user_id = ? AND used_at IS NULL`
        ).run(userId);

        const result = db
          .prepare(
            `INSERT INTO password_resets (user_id, method, code_or_token, expires_at)
             VALUES (?, ?, ?, ?)`
          )
          .run(userId, method, codeOrToken, expiresAt);

        return db
          .prepare<[number | bigint], PasswordResetRow>(
            "SELECT * FROM password_resets WHERE id = ?"
          )
          .get(result.lastInsertRowid)!;
      });

      const reset = tx();
      return { reset, codeOrToken: codeOrToken! };
    } catch (e) {
      // UNIQUE collision — try again
      if (attempt === 4) throw e;
    }
  }
  throw new Error("Failed to generate unique reset code after 5 attempts");
}

export interface VerifyResetResult {
  valid: boolean;
  reason?: "not_found" | "expired" | "used" | "too_many_attempts" | "wrong_code";
  reset?: PasswordResetRow;
  user?: UserRow;
}

/**
 * Sprawdza kod/token z requestu i (jeśli OK) zwraca usera.
 * Nie consume'uje recordu — to robi `consumeReset()` po pomyślnym save'ie.
 *
 * Dla SMS zwiększa licznik prób przy mismatch.
 */
export function verifyReset(codeOrToken: string): VerifyResetResult {
  const db = getDb();
  const reset = db
    .prepare<[string], PasswordResetRow>(
      "SELECT * FROM password_resets WHERE code_or_token = ?"
    )
    .get(codeOrToken);

  if (!reset) return { valid: false, reason: "not_found" };

  if (reset.used_at) return { valid: false, reason: "used", reset };

  const expires = new Date(reset.expires_at).getTime();
  if (!Number.isFinite(expires) || expires < Date.now()) {
    return { valid: false, reason: "expired", reset };
  }

  if (reset.attempts >= MAX_ATTEMPTS) {
    return { valid: false, reason: "too_many_attempts", reset };
  }

  const user = db
    .prepare<[number], UserRow>("SELECT * FROM users WHERE id = ?")
    .get(reset.user_id);
  if (!user) return { valid: false, reason: "not_found" };

  return { valid: true, reset, user };
}

/**
 * Zwiększa licznik nieudanych prób (gdy SMS code mismatch).
 * Email tokeny są na tyle długie że nie ma sensu liczyć prób — po prostu invalid.
 */
export function recordFailedAttempt(resetId: number): void {
  getDb()
    .prepare(`UPDATE password_resets SET attempts = attempts + 1 WHERE id = ?`)
    .run(resetId);
}

/**
 * Oznacza reset jako użyty po pomyślnej zmianie hasła. Idempotentne.
 */
export function consumeReset(resetId: number): void {
  getDb()
    .prepare(
      `UPDATE password_resets SET used_at = datetime('now') WHERE id = ?`
    )
    .run(resetId);
}

/**
 * Maskuje numer telefonu do podpowiedzi w UI: "+48 *** *** 789"
 * Pokazuje tylko ostatnie 3 cyfry — wystarcza żeby user wiedział na który
 * numer poszedł SMS.
 */
export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 4) return "***";
  return `+** *** *** ${digits.slice(-3)}`;
}

/**
 * Maskuje email: "j***@example.com"
 */
export function maskEmail(email: string): string {
  const at = email.indexOf("@");
  if (at <= 0) return "***";
  const local = email.slice(0, at);
  const domain = email.slice(at);
  if (local.length <= 1) return `*${domain}`;
  return `${local[0]}***${domain}`;
}
