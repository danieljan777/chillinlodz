import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { verifyTotpCode } from "@/lib/totp";

/**
 * Cockpit auth — TWO COOKIES:
 *
 *   admin_pre_2fa  — tymczasowe (5 min) cookie po sukcesie hasła, ale przed 2FA
 *   admin_token    — pełna sesja (8h) po pomyślnym 2FA
 *
 * Konfiguracja przez env:
 *   AUTH_SECRET         — sekret JWT (≥32 znaki)
 *   ADMIN_EMAIL         — uprawniony email
 *   ADMIN_PASSWORD_HASH — bcrypt hash hasła
 *   ADMIN_TOTP_SECRET   — secret TOTP (Google Authenticator)
 */

const PRE_2FA_COOKIE = "admin_pre_2fa";
const SESSION_COOKIE = "admin_token";
const PRE_2FA_MAX_AGE = 60 * 5; // 5 min na wpisanie kodu z aplikacji
const SESSION_MAX_AGE = 60 * 60 * 8; // 8h aktywnej sesji

interface PreJwtPayload {
  stage: "pre_2fa";
  email: string;
}

interface SessionJwtPayload {
  stage: "session";
  email: string;
}

function getSecret(): string {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) {
    throw new Error("AUTH_SECRET missing or <32 chars");
  }
  return s;
}

function getAdminEmail(): string {
  const v = process.env.ADMIN_EMAIL;
  if (!v) throw new Error("ADMIN_EMAIL missing");
  return v.trim().toLowerCase();
}

function getAdminPasswordHash(): string {
  const v = process.env.ADMIN_PASSWORD_HASH;
  if (!v) throw new Error("ADMIN_PASSWORD_HASH missing");
  return v;
}

function getAdminTotpSecret(): string {
  const v = process.env.ADMIN_TOTP_SECRET;
  if (!v) throw new Error("ADMIN_TOTP_SECRET missing");
  return v;
}

// ── Step 1: weryfikacja hasła ──────────────────────────────────

export async function verifyAdminPassword(
  email: string,
  password: string
): Promise<boolean> {
  const expectedEmail = getAdminEmail();
  const expectedHash = getAdminPasswordHash();

  // Constant-time-ish — sprawdź bcrypt nawet gdy email zły, żeby
  // nie wyciekać "ten email istnieje / nie istnieje".
  const ok = await bcrypt.compare(password, expectedHash);
  if (email.trim().toLowerCase() !== expectedEmail) return false;
  return ok;
}

export async function setPre2faCookie(email: string): Promise<void> {
  const token = jwt.sign(
    { stage: "pre_2fa", email } satisfies PreJwtPayload,
    getSecret(),
    { expiresIn: PRE_2FA_MAX_AGE }
  );
  const c = await cookies();
  c.set(PRE_2FA_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: PRE_2FA_MAX_AGE,
  });
}

export async function getPre2faEmail(): Promise<string | null> {
  try {
    const c = await cookies();
    const token = c.get(PRE_2FA_COOKIE)?.value;
    if (!token) return null;
    const decoded = jwt.verify(token, getSecret()) as PreJwtPayload;
    if (decoded.stage !== "pre_2fa") return null;
    return decoded.email;
  } catch {
    return null;
  }
}

// ── Step 2: weryfikacja TOTP + setup full session ─────────────

export function verifyAdmin2faCode(code: string): boolean {
  return verifyTotpCode(getAdminTotpSecret(), code);
}

export async function setSessionCookie(email: string): Promise<void> {
  const token = jwt.sign(
    { stage: "session", email } satisfies SessionJwtPayload,
    getSecret(),
    { expiresIn: SESSION_MAX_AGE }
  );
  const c = await cookies();
  c.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  // Po przejściu 2FA usuwamy pre_2fa cookie.
  c.set(PRE_2FA_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function clearSession(): Promise<void> {
  const c = await cookies();
  for (const name of [SESSION_COOKIE, PRE_2FA_COOKIE]) {
    c.set(name, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
  }
}

/**
 * Zwraca email zalogowanego admina lub null. Używane w Server Component
 * + middleware do weryfikacji dostępu.
 */
export async function getCurrentAdmin(): Promise<string | null> {
  try {
    const c = await cookies();
    const token = c.get(SESSION_COOKIE)?.value;
    if (!token) return null;
    const decoded = jwt.verify(token, getSecret()) as SessionJwtPayload;
    if (decoded.stage !== "session") return null;
    if (decoded.email.toLowerCase() !== getAdminEmail()) return null;
    return decoded.email;
  } catch {
    return null;
  }
}
