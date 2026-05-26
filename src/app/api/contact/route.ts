import { NextRequest, NextResponse } from "next/server";
import {
  CONTACT_SUBJECTS,
  sendContactEmail,
  type ContactSubject,
} from "../../../lib/email";

/**
 * POST /api/contact
 *
 * Obsługa formularza kontaktowego ze strony /kontakt.
 * Wysyła wiadomość do CONTACT_TO (np. kontakt@chillinlodz.pl) z Reply-To
 * ustawionym na adres gościa.
 *
 * Body JSON:
 *   {
 *     name:    string,   // imię i nazwisko (2–120 znaków)
 *     email:   string,   // poprawny email (max 200 znaków)
 *     subject: string,   // jeden z CONTACT_SUBJECTS — whitelist
 *     message: string,   // 10–5000 znaków
 *     company: string    // honeypot — MUSI być pusty (boty wpisują)
 *   }
 *
 * Zabezpieczenia:
 *   - Honeypot pole `company` — ukryte CSS-em, boty je wypełniają.
 *   - Rate limit per IP: max 5 zgłoszeń / 10 min.
 *   - Walidacja długości i formatu wszystkich pól.
 *   - Whitelist tematów — chroni przed wstrzyknięciem dowolnego stringa w Subject.
 *   - Brak zwrotu szczegółów błędu serwera w response (tylko klasy: 400/429/500).
 *
 * Response:
 *   200: { success: true }
 *   400: { error: "Komunikat dla użytkownika" }    (walidacja)
 *   429: { error: "..." }                          (rate limit)
 *   500: { error: "..." }                          (Resend padł)
 */

interface ContactBody {
  name?: string;
  email?: string;
  subject?: string;
  message?: string;
  /** Honeypot — boty wypełniają, ludzie nie. */
  company?: string;
}

const isValidEmail = (s: string): boolean =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length <= 200;

const isAllowedSubject = (s: string): s is ContactSubject =>
  (CONTACT_SUBJECTS as readonly string[]).includes(s);

// ── Rate limit (in-memory, per IP) ──────────────────────────────
//
// Trzymamy listę timestampów na każde IP. Czyścimy stare wpisy przy każdym
// requeście (lazy GC). Dla pojedynczej instancji aplikacji to wystarcza —
// formularz kontaktowy nie ma trafficu który by uzasadnił Redisa.
// UWAGA: przy clusteringu (PM2 -i, kilka workerów) limit jest per-worker,
// nie globalny. Na vh.pl Passenger startuje jeden worker, więc OK.
const RATE_WINDOW_MS = 10 * 60 * 1000; // 10 min
const RATE_MAX_HITS = 5; // max 5 zgłoszeń w oknie
const rateLog = new Map<string, number[]>();

function getClientIp(req: NextRequest): string {
  // Phusion Passenger / Nginx vh.pl ustawia X-Forwarded-For.
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const real = req.headers.get("x-real-ip");
  if (real) return real.trim();
  return "unknown";
}

function checkRateLimit(ip: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const hits = rateLog.get(ip) || [];
  const fresh = hits.filter((t) => now - t < RATE_WINDOW_MS);
  if (fresh.length >= RATE_MAX_HITS) {
    const oldest = fresh[0];
    const retryAfterSec = Math.max(
      1,
      Math.ceil((RATE_WINDOW_MS - (now - oldest)) / 1000)
    );
    rateLog.set(ip, fresh); // zachowaj po cleanup
    return { allowed: false, retryAfterSec };
  }
  fresh.push(now);
  rateLog.set(ip, fresh);
  // Cleanup map co jakiś czas — żeby pamięć nie rosła bez końca przy
  // ataku z dziesiątek IP. Co 100 wywołań przelatujemy wszystko.
  if (rateLog.size > 0 && Math.random() < 0.01) {
    for (const [k, v] of rateLog) {
      const stillFresh = v.filter((t) => now - t < RATE_WINDOW_MS);
      if (stillFresh.length === 0) rateLog.delete(k);
      else rateLog.set(k, stillFresh);
    }
  }
  return { allowed: true, retryAfterSec: 0 };
}

// ── Konfiguracja środowiskowa ───────────────────────────────────

const CONTACT_TO = process.env.CONTACT_TO || "kontakt@chillinlodz.pl";

// ── Handler ─────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  // 1. Parsowanie JSON.
  let body: ContactBody;
  try {
    body = (await req.json()) as ContactBody;
  } catch {
    return NextResponse.json(
      { error: "Nieprawidłowe żądanie." },
      { status: 400 }
    );
  }

  // 2. Honeypot — jeśli wypełnione, udajemy sukces (nie ujawniamy logiki).
  if (body.company && body.company.trim().length > 0) {
    console.warn(
      `[contact] honeypot tripped, ip=${getClientIp(req)}, dropping silently`
    );
    // 200 + success, żeby bot się nie zorientował i nie zmieniał taktyki.
    return NextResponse.json({ success: true });
  }

  // 3. Walidacja pól.
  const name = (body.name || "").trim();
  const email = (body.email || "").trim().toLowerCase();
  const subject = (body.subject || "").trim();
  const message = (body.message || "").trim();

  if (name.length < 2 || name.length > 120) {
    return NextResponse.json(
      { error: "Imię i nazwisko: od 2 do 120 znaków." },
      { status: 400 }
    );
  }
  if (!isValidEmail(email)) {
    return NextResponse.json(
      { error: "Nieprawidłowy adres email." },
      { status: 400 }
    );
  }
  if (!isAllowedSubject(subject)) {
    return NextResponse.json(
      { error: "Wybierz prawidłowy temat z listy." },
      { status: 400 }
    );
  }
  if (message.length < 10 || message.length > 5000) {
    return NextResponse.json(
      { error: "Wiadomość: od 10 do 5000 znaków." },
      { status: 400 }
    );
  }

  // 4. Rate limit per IP.
  const ip = getClientIp(req);
  const rate = checkRateLimit(ip);
  if (!rate.allowed) {
    const minutes = Math.ceil(rate.retryAfterSec / 60);
    return NextResponse.json(
      {
        error: `Wysłano zbyt wiele wiadomości. Spróbuj ponownie za ${minutes} min.`,
      },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSec) } }
    );
  }

  // 5. Wysyłka maila.
  try {
    const ok = await sendContactEmail({
      to: CONTACT_TO,
      fromName: name,
      fromEmail: email,
      subject,
      message,
      ip,
      userAgent: req.headers.get("user-agent") || undefined,
    });

    if (!ok) {
      console.error(
        `[contact] sendContactEmail returned false (Resend issue?) ip=${ip}`
      );
      return NextResponse.json(
        {
          error:
            "Nie udało się wysłać wiadomości. Spróbuj ponownie za chwilę " +
            "lub napisz wprost na kontakt@chillinlodz.pl.",
        },
        { status: 500 }
      );
    }

    console.log(
      `[contact] sent: subject="${subject}" from="${email}" ip=${ip}`
    );
    return NextResponse.json({ success: true });
  } catch (e) {
    console.error("[contact] exception:", e);
    return NextResponse.json(
      {
        error:
          "Wystąpił błąd serwera. Spróbuj ponownie za chwilę lub napisz na " +
          "kontakt@chillinlodz.pl.",
      },
      { status: 500 }
    );
  }
}
