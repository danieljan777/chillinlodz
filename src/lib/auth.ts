import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { getDb, type UserRow, type PublicUser, toPublicUser } from "../lib/db";

/**
 * Custom auth — JWT w HTTP-only cookie. Bez sessions table (stateless).
 *
 * Cookie:
 *   name:     auth_token
 *   httpOnly: true (niedostępne z JS)
 *   secure:   true w produkcji (wymaga HTTPS)
 *   sameSite: lax (chroni przed CSRF, działa z linków zewnętrznych)
 *   maxAge:   30 dni
 *
 * Wymagana zmienna środowiskowa:
 *   AUTH_SECRET — losowy ciąg ≥32 znaków, używany do podpisu JWT.
 *                 Wygeneruj: openssl rand -base64 48
 */

const AUTH_COOKIE = "auth_token";
const COOKIE_MAX_AGE_S = 60 * 60 * 24 * 30; // 30 dni
const BCRYPT_ROUNDS = 10;

interface JwtPayload {
  uid: number;
  email: string;
}

function getSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      "AUTH_SECRET missing or too short (min 32 chars). " +
        "Generate: openssl rand -base64 48"
    );
  }
  return secret;
}

// ── Hasła ─────────────────────────────────────────────────────────

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
}

export async function verifyPassword(
  plain: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

// ── Sesja przez cookie ───────────────────────────────────────────

/**
 * Ustawia podpisany JWT w cookie HttpOnly. Wywołać w odpowiedzi do POST
 * /api/auth/register lub /api/auth/login.
 */
export async function setSessionCookie(user: UserRow): Promise<void> {
  const payload: JwtPayload = { uid: user.id, email: user.email };
  const token = jwt.sign(payload, getSecret(), {
    expiresIn: COOKIE_MAX_AGE_S,
  });
  const cookieStore = await cookies();
  cookieStore.set(AUTH_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: COOKIE_MAX_AGE_S,
  });
}

/** Czyści cookie sesji — używane w logout. */
export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(AUTH_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

/**
 * Wczytuje aktualnego użytkownika z cookie. Zwraca null jeśli brak sesji,
 * cookie jest nieprawidłowy lub użytkownik z DB został usunięty.
 *
 * Bezpieczne do wywołania w Server Component / API route.
 */
export async function getCurrentUser(): Promise<PublicUser | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(AUTH_COOKIE)?.value;
    if (!token) return null;

    const decoded = jwt.verify(token, getSecret()) as JwtPayload;

    const db = getDb();
    const row = db
      .prepare<[number], UserRow>("SELECT * FROM users WHERE id = ?")
      .get(decoded.uid);
    if (!row) return null;

    return toPublicUser(row);
  } catch {
    // Invalid/expired token — pretend nothing was set.
    return null;
  }
}

/** Like getCurrentUser, but throws 401-style for use in API routes. */
export async function requireUser(): Promise<PublicUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error("UNAUTHENTICATED");
  }
  return user;
}

// ── Edycja profilu ───────────────────────────────────────────────

/**
 * Aktualizuje dane osobowe użytkownika (imię, nazwisko, telefon).
 * Zwraca zaktualizowany PublicUser lub null jeśli user nie istnieje.
 */
export function updateUserProfile(
  userId: number,
  data: { firstName: string; lastName: string; phone?: string | null }
): PublicUser | null {
  const db = getDb();
  db.prepare(`
    UPDATE users
    SET first_name = ?, last_name = ?, phone = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    data.firstName.trim(),
    data.lastName.trim(),
    data.phone?.trim() || null,
    userId
  );
  const row = db.prepare<[number], UserRow>("SELECT * FROM users WHERE id = ?").get(userId);
  return row ? toPublicUser(row) : null;
}

/**
 * Zmienia hasło użytkownika po weryfikacji starego.
 * Zwraca: "ok" | "wrong_password" | "not_found"
 */
export async function changeUserPassword(
  userId: number,
  currentPassword: string,
  newPassword: string
): Promise<"ok" | "wrong_password" | "not_found"> {
  const db = getDb();
  const row = db.prepare<[number], UserRow>("SELECT * FROM users WHERE id = ?").get(userId);
  if (!row) return "not_found";

  const valid = await verifyPassword(currentPassword, row.password_hash);
  if (!valid) return "wrong_password";

  const newHash = await hashPassword(newPassword);
  db.prepare(`
    UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?
  `).run(newHash, userId);

  return "ok";
}
