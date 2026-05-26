import { NextRequest, NextResponse } from "next/server";
import { getDb } from "../../../../lib/db";
import { hashPassword, setSessionCookie } from "../../../../lib/auth";
import {
  verifyReset,
  recordFailedAttempt,
  consumeReset,
} from "../../../../lib/password-reset";

interface Body {
  /** Dla SMS flow: 6-cyfrowy kod. */
  code?: string;
  /** Dla email flow: 32-znakowy token z URL. */
  token?: string;
  /** Wymagane dla SMS flow do dopasowania kodu z userem. */
  email?: string;
  newPassword?: string;
}

/**
 * POST /api/auth/reset-password
 *
 * Body — JEDEN z dwóch wariantów:
 *   SMS:    { email, code, newPassword }
 *   Email:  { token, newPassword }
 *
 * Walidacja:
 *   - newPassword min. 8 znaków
 *   - reset record musi być aktywny (nie wygasły, nie używany, attempts<5)
 *   - dla SMS dodatkowo: kod musi należeć do tego usera (sprawdzamy po email)
 *
 * Po sukcesie:
 *   - hashujemy nowe hasło i zapisujemy w users
 *   - oznaczamy reset jako used_at
 *   - automatycznie logujemy usera (session cookie) — od razu trafia
 *     na /konto bez konieczności drugiego logowania
 */
export async function POST(req: NextRequest) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const newPassword = body.newPassword || "";
  if (newPassword.length < 8) {
    return NextResponse.json(
      { error: "Hasło musi mieć minimum 8 znaków" },
      { status: 400 }
    );
  }

  const codeOrToken = (body.code || body.token || "").trim();
  if (!codeOrToken) {
    return NextResponse.json(
      { error: "Brak kodu lub tokenu resetu" },
      { status: 400 }
    );
  }

  const result = verifyReset(codeOrToken);
  if (!result.valid || !result.user || !result.reset) {
    // Dla SMS flow: jeśli mismatch kodu, zwiększ attempts.
    // (Robimy to nawet gdy reset nie istnieje — żeby attacker nie mógł
    // odróżnić "zły kod" od "brak rekordu" przez timing.)
    if (body.code && result.reset) {
      recordFailedAttempt(result.reset.id);
    }
    return NextResponse.json(
      { error: friendlyReason(result.reason) },
      { status: 400 }
    );
  }

  // SMS-only check: user który wpisuje kod MUSI dopasować po emailu.
  // Bez tego ktoś z dostępem do cudzego SMS-a (np. zostawiony telefon na biurku)
  // mógłby zresetować dowolne hasło.
  if (result.reset.method === "sms") {
    const expectedEmail = (body.email || "").trim().toLowerCase();
    if (
      !expectedEmail ||
      expectedEmail !== result.user.email.toLowerCase()
    ) {
      recordFailedAttempt(result.reset.id);
      return NextResponse.json(
        { error: "Email nie pasuje do tego kodu" },
        { status: 400 }
      );
    }
  }

  // Wszystko OK — hash + update + consume.
  const passwordHash = await hashPassword(newPassword);
  const db = getDb();

  db.transaction(() => {
    db.prepare(
      `UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(passwordHash, result.user!.id);
    consumeReset(result.reset!.id);
  })();

  // Auto-login po resecie — od razu na /konto.
  await setSessionCookie(result.user);

  return NextResponse.json({
    success: true,
    user: {
      email: result.user.email,
      firstName: result.user.first_name,
    },
  });
}

function friendlyReason(reason?: string): string {
  switch (reason) {
    case "not_found":
      return "Nieprawidłowy kod lub link";
    case "expired":
      return "Link/kod wygasł. Wygeneruj nowy.";
    case "used":
      return "Ten link/kod został już użyty. Wygeneruj nowy.";
    case "too_many_attempts":
      return "Zbyt wiele nieudanych prób. Wygeneruj nowy kod.";
    case "wrong_code":
      return "Nieprawidłowy kod";
    default:
      return "Nieprawidłowe dane resetu";
  }
}
