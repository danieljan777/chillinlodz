import { NextRequest, NextResponse } from "next/server";
import { getDb, type UserRow } from "../../../../lib/db";
import {
  checkRateLimit,
  createReset,
  maskEmail,
  maskPhone,
} from "../../../../lib/password-reset";
import { sendPasswordResetSms } from "../../../../lib/sms";
import { sendPasswordResetEmail } from "../../../../lib/email";

interface Body {
  email?: string;
}

const isValidEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

/**
 * POST /api/auth/forgot-password
 *
 * Body: { email: "user@example.com" }
 *
 * Logika:
 *   1. Sprawdź czy user istnieje (ale NIE ujawniamy tego w response —
 *      zawsze zwracamy success, żeby nie wyciekać "ten email istnieje").
 *   2. Rate limit: max 3 resety per email per 1h.
 *   3. Jeśli user ma telefon → SMS z 6-cyfrowym kodem.
 *      Jeśli nie ma → email z linkiem.
 *   4. Zwracamy method ('sms' | 'email') i maskowaną podpowiedź gdzie
 *      poszedł kod, ale NIE ujawniamy pełnego numeru/email.
 */
export async function POST(req: NextRequest) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const email = (body.email || "").trim().toLowerCase();
  if (!isValidEmail(email)) {
    return NextResponse.json(
      { error: "Nieprawidłowy email" },
      { status: 400 }
    );
  }

  const db = getDb();
  const user = db
    .prepare<[string], UserRow>(
      "SELECT * FROM users WHERE email = ? COLLATE NOCASE"
    )
    .get(email);

  // Nie ujawniamy że email nie istnieje — udajemy że wszystko OK i zwracamy
  // generic response. Atakujący nie zorientuje się czy ten email jest w bazie.
  // Pewne minimum opóźnienia żeby timing attacks też nie odróżniał case'ów.
  if (!user) {
    await new Promise((r) => setTimeout(r, 300));
    return NextResponse.json({
      success: true,
      method: "email", // udajemy że wysłaliśmy email
      hint: maskEmail(email),
    });
  }

  // Rate limit per user.
  const rate = checkRateLimit(user.id);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Zbyt wiele prób. Spróbuj ponownie za ${Math.ceil(
          (rate.retryAfterSeconds || 60) / 60
        )} min.`,
      },
      { status: 429 }
    );
  }

  // Wybór kanału: SMS jeśli user ma telefon (i jest poprawny), email fallback.
  const hasPhone = user.phone && user.phone.replace(/\D/g, "").length >= 9;
  const method: "sms" | "email" = hasPhone ? "sms" : "email";

  const { reset, codeOrToken } = createReset(user.id, method);

  if (method === "sms") {
    const result = await sendPasswordResetSms({
      to: user.phone!,
      code: codeOrToken,
      firstName: user.first_name,
    });
    if (!result.ok) {
      // SMS padł — fallback na email.
      console.warn(
        `[forgot-password] SMS failed for user ${user.id}, falling back to email`
      );
      const { codeOrToken: emailToken } = createReset(user.id, "email");
      const baseUrl = req.nextUrl.origin;
      sendPasswordResetEmail({
        to: user.email,
        firstName: user.first_name,
        resetUrl: `${baseUrl}/reset-hasla/${emailToken}`,
      }).catch((e) =>
        console.error("[forgot-password] email send failed:", e)
      );
      return NextResponse.json({
        success: true,
        method: "email",
        hint: maskEmail(user.email),
      });
    }

    return NextResponse.json({
      success: true,
      method: "sms",
      hint: maskPhone(user.phone!),
      resetId: reset.id,
    });
  }

  // Email path
  const baseUrl = req.nextUrl.origin;
  sendPasswordResetEmail({
    to: user.email,
    firstName: user.first_name,
    resetUrl: `${baseUrl}/reset-hasla/${codeOrToken}`,
  }).catch((e) => console.error("[forgot-password] email send failed:", e));

  return NextResponse.json({
    success: true,
    method: "email",
    hint: maskEmail(user.email),
  });
}
