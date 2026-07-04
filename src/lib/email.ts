/**
 * Email transakcyjny — Resend.
 *
 * Wymagane zmienne środowiskowe:
 *   RESEND_API_KEY       — klucz API z resend.com (od `re_`)
 *   EMAIL_FROM           — np. "Chill In Łódź <noreply@chillinlodz.pl>"
 *                          (domena MUSI być zweryfikowana w Resend!)
 *
 * Setup domeny w Resend:
 *   1. resend.com → Domains → Add Domain → chillinlodz.pl
 *   2. Skopiuj rekordy DNS (SPF, DKIM, MX) i wstaw w panelu DNS vh.pl
 *   3. Klik "Verify" w Resend
 *   4. Po zielonym statusie domena działa.
 *
 * Fallback bezpieczny: jeśli RESEND_API_KEY brakuje, sendMail() loguje
 * tylko do konsoli i zwraca true. Pozwala to testować rejestrację bez
 * skonfigurowanego email serwisu.
 */

const RESEND_API_KEY = process.env.RESEND_API_KEY;
const EMAIL_FROM =
  process.env.EMAIL_FROM || "Chill In Łódź <onboarding@resend.dev>";

interface SendMailParams {
  to: string;
  subject: string;
  html: string;
  text?: string;
  /** Opcjonalny adres Reply-To — używany m.in. w formularzu kontaktowym,
   *  żeby admin mógł odpowiedzieć wprost na adres gościa. */
  replyTo?: string;
}

async function sendMail(params: SendMailParams): Promise<boolean> {
  if (!RESEND_API_KEY) {
    console.warn(
      `[email] RESEND_API_KEY missing — would have sent: ${params.subject} → ${params.to}`
    );
    return true; // graceful fallback
  }

  try {
    const payload: Record<string, unknown> = {
      from: EMAIL_FROM,
      to: params.to,
      subject: params.subject,
      html: params.html,
      text: params.text,
    };
    if (params.replyTo) {
      payload.reply_to = params.replyTo;
    }
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.error(
        `[email] Resend ${res.status}: ${body.slice(0, 300)}`
      );
      return false;
    }
    return true;
  } catch (e) {
    console.error("[email] send failed:", e);
    return false;
  }
}

// ── Konkretne wiadomości ──────────────────────────────────────────

interface WelcomeEmailParams {
  to: string;
  firstName: string;
  voucherCode: string;
  voucherPercentage: number;
}

export async function sendWelcomeEmail(p: WelcomeEmailParams): Promise<boolean> {
  const subject = `Witamy w Chill In Łódź! Twój voucher na -${p.voucherPercentage}%`;
  const html = `
    <!doctype html>
    <html lang="pl">
    <body style="margin:0;padding:0;background:#fafafa;font-family:Inter,Helvetica,sans-serif;color:#262626">
      <div style="max-width:560px;margin:0 auto;padding:32px 24px;background:#ffffff">
        <h1 style="font-family:'Cormorant Garamond',Georgia,serif;color:#4a4a4a;font-size:28px;margin:0 0 12px;font-weight:400">
          Witaj ${escapeHtml(p.firstName)}!
        </h1>
        <p style="line-height:1.6;color:#525252;margin:0 0 24px">
          Dziękujemy za założenie konta w Chill In Łódź. W ramach powitania
          przygotowaliśmy dla Ciebie ekskluzywną zniżkę
          <strong>-${p.voucherPercentage}%</strong> na cały pobyt w dowolnym
          z naszych apartamentów.
        </p>
        <div style="background:#f5f1ec;border:2px dashed #9e8e7e;border-radius:12px;padding:24px;text-align:center;margin:24px 0">
          <p style="margin:0 0 8px;font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#737373">
            Twój voucher
          </p>
          <p style="margin:0;font-family:monospace;font-size:24px;font-weight:700;color:#4a4a4a;letter-spacing:0.1em">
            ${escapeHtml(p.voucherCode)}
          </p>
        </div>
        <p style="line-height:1.6;color:#525252;margin:0 0 16px">
          Jak z niego skorzystać:
        </p>
        <ol style="line-height:1.8;color:#525252;margin:0 0 24px;padding-left:20px">
          <li>Wybierz apartament i daty pobytu</li>
          <li>Zaloguj się na <a href="https://chillinlodz.pl/login" style="color:#9e8e7e">chillinlodz.pl/login</a></li>
          <li>W kasie wpisz powyższy kod — zniżka -${p.voucherPercentage}% zastosuje się automatycznie</li>
        </ol>
        <div style="text-align:center;margin:32px 0">
          <a href="https://chillinlodz.pl/apartamenty"
             style="display:inline-block;background:#4a4a4a;color:#ffffff;text-decoration:none;padding:14px 32px;border-radius:8px;font-size:14px;font-weight:600">
            Przeglądaj apartamenty
          </a>
        </div>
        <hr style="border:none;border-top:1px solid #e5e5e5;margin:32px 0" />
        <p style="font-size:12px;color:#a3a3a3;line-height:1.6;margin:0">
          Voucher jest jednorazowy i przypisany do Twojego konta.
          Nie udostępniaj tego kodu osobom trzecim.
          <br /><br />
          Chill In Łódź sp. z o.o. · ul. Zygmunta Lorentza 4 lok. 19, 91-083 Łódź<br />
          <a href="https://chillinlodz.pl" style="color:#9e8e7e">chillinlodz.pl</a>
        </p>
      </div>
    </body>
    </html>
  `;

  const text = [
    `Witaj ${p.firstName}!`,
    "",
    `Dziękujemy za rejestrację w Chill In Łódź.`,
    "",
    `Twój voucher na -${p.voucherPercentage}% na cały pobyt: ${p.voucherCode}`,
    "",
    `Jak z niego skorzystać:`,
    `1. Wybierz apartament i daty na chillinlodz.pl`,
    `2. Zaloguj się: chillinlodz.pl/login`,
    `3. W kasie wpisz kod ${p.voucherCode} — zniżka się zastosuje`,
    "",
    `Voucher jest jednorazowy i przypisany do Twojego konta.`,
  ].join("\n");

  return sendMail({ to: p.to, subject, html, text });
}

// ── Password reset email ──────────────────────────────────────────

interface PasswordResetEmailParams {
  to: string;
  firstName?: string;
  /** Pełny URL do strony resetu, np. https://chillinlodz.pl/reset-hasla/abc123 */
  resetUrl: string;
}

export async function sendPasswordResetEmail(
  p: PasswordResetEmailParams
): Promise<boolean> {
  const subject = "Reset hasła — Chill In Łódź";
  const greet = p.firstName ? escapeHtml(p.firstName) : "Cześć";
  const resetUrl = p.resetUrl;

  const html = `
    <!doctype html>
    <html lang="pl">
    <body style="margin:0;padding:0;background:#fafafa;font-family:Inter,Helvetica,sans-serif;color:#262626">
      <div style="max-width:560px;margin:0 auto;padding:32px 24px;background:#ffffff">
        <h1 style="font-family:'Cormorant Garamond',Georgia,serif;color:#4a4a4a;font-size:26px;margin:0 0 12px;font-weight:400">
          ${greet}, otrzymaliśmy prośbę o reset hasła
        </h1>
        <p style="line-height:1.6;color:#525252;margin:0 0 24px">
          Kliknij poniższy przycisk, żeby ustawić nowe hasło do swojego konta
          w Chill In Łódź. Link jest ważny przez 15 minut.
        </p>
        <div style="text-align:center;margin:32px 0">
          <a href="${resetUrl}"
             style="display:inline-block;background:#4a4a4a;color:#ffffff;text-decoration:none;padding:14px 32px;border-radius:8px;font-size:14px;font-weight:600">
            Ustaw nowe hasło
          </a>
        </div>
        <p style="line-height:1.6;color:#737373;font-size:13px;margin:0 0 16px">
          Lub skopiuj ten link do przeglądarki:<br/>
          <a href="${resetUrl}" style="color:#9e8e7e;word-break:break-all">${resetUrl}</a>
        </p>
        <hr style="border:none;border-top:1px solid #e5e5e5;margin:32px 0" />
        <p style="font-size:12px;color:#a3a3a3;line-height:1.6;margin:0">
          Jeśli to nie Ty prosiłeś o reset hasła, zignoruj tę wiadomość —
          Twoje hasło pozostanie bez zmian.
          <br /><br />
          Chill In Łódź sp. z o.o. · ul. Zygmunta Lorentza 4 lok. 19, 91-083 Łódź<br />
          <a href="https://chillinlodz.pl" style="color:#9e8e7e">chillinlodz.pl</a>
        </p>
      </div>
    </body>
    </html>
  `;

  const text = [
    `${p.firstName || "Cześć"},`,
    "",
    "Otrzymaliśmy prośbę o reset hasła do Twojego konta w Chill In Łódź.",
    "Kliknij link poniżej, żeby ustawić nowe hasło (ważny 15 minut):",
    "",
    resetUrl,
    "",
    "Jeśli to nie Ty, zignoruj tę wiadomość.",
  ].join("\n");

  return sendMail({ to: p.to, subject, html, text });
}

// ── Booking confirmation email ────────────────────────────────────

interface BookingConfirmationEmailParams {
  to: string;
  firstName?: string;
  listingName: string;
  /** YYYY-MM-DD */
  checkin: string;
  checkout: string;
  guests: number;
  /** Kwota końcowa w PLN (pi.amount / 100). */
  total: number;
  currency: string;
  paymentId: string;
  /** Numer rezerwacji, np. CHILL-2026-00042 — nadawany przez webhook. */
  bookingId?: string;
  /** Gdy true, dodajemy banner "TEST MODE" + zmieniamy subject. */
  isTestMode: boolean;
  /**
   * Early/Late check-in details (FAZA 8 — feature 2026-05-27).
   * Opcjonalne — undefined gdy klient nie wybrał extras.
   * Gdy podane, email pokazuje "Twoje godziny: 13:00 (3h wcześniej, +150 zł)..."
   * obok standardowych dat pobytu.
   */
  earlyLate?: {
    earlyHours: number;       // 0-3
    lateHours: number;        // 0-3
    earlyGr: number;          // groszy
    lateGr: number;           // groszy
    actualCheckin: string;    // "HH:MM" (np. "13:00")
    actualCheckout: string;   // "HH:MM" (np. "14:00")
  };
}

const fmtPolishDate = (iso: string): string => {
  const d = new Date(iso + "T00:00:00");
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("pl-PL", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
};

const nightsLabel = (n: number): string =>
  n === 1 ? "noc" : n < 5 ? "noce" : "nocy";

const guestsLabel = (n: number): string =>
  n === 1 ? "gość" : "gości";

export async function sendBookingConfirmationEmail(
  p: BookingConfirmationEmailParams
): Promise<boolean> {
  const greet = p.firstName ? `Cześć ${escapeHtml(p.firstName)}` : "Cześć";
  const subject = p.isTestMode
    ? `[TEST] Potwierdzenie rezerwacji — Chill In Łódź`
    : `Twoja rezerwacja jest potwierdzona — Chill In Łódź`;

  const nights = Math.max(
    0,
    Math.round(
      (new Date(p.checkout + "T00:00:00").getTime() -
        new Date(p.checkin + "T00:00:00").getTime()) /
        (24 * 60 * 60 * 1000)
    )
  );

  const testBanner = p.isTestMode
    ? `<div style="background:#fef3c7;border:1px solid #fbbf24;color:#92400e;padding:12px 16px;border-radius:8px;font-size:13px;text-align:center;margin-bottom:24px">
        <strong>TEST MODE</strong> — to jest testowa rezerwacja, Twoja karta NIE została obciążona
       </div>`
    : "";

  const html = `
    <!doctype html>
    <html lang="pl">
    <body style="margin:0;padding:0;background:#fafafa;font-family:Inter,Helvetica,sans-serif;color:#262626">
      <div style="max-width:560px;margin:0 auto;padding:32px 24px;background:#ffffff">
        ${testBanner}
        <h1 style="font-family:'Cormorant Garamond',Georgia,serif;color:#4a4a4a;font-size:28px;margin:0 0 12px;font-weight:400">
          ${greet}, dziękujemy za rezerwację!
        </h1>
        <p style="line-height:1.6;color:#525252;margin:0 0 24px">
          Otrzymaliśmy Twoją płatność i Twoja rezerwacja jest potwierdzona.
          Instrukcje check-in (kod do zamka, dokładny adres, dane kontaktowe
          opiekuna) wysyłamy <strong>w dniu przyjazdu po przygotowaniu
          apartamentu</strong>.
        </p>

        <div style="background:#f5f1ec;border-radius:12px;padding:20px;margin:24px 0">
          <p style="font-size:11px;font-weight:bold;text-transform:uppercase;letter-spacing:0.08em;color:#737373;margin:0 0 14px">
            Szczegóły rezerwacji
          </p>
          <p style="font-size:18px;font-weight:500;color:#4a4a4a;margin:0 0 14px">
            ${escapeHtml(p.listingName)}
          </p>
          <table style="width:100%;font-size:14px;color:#525252;border-collapse:collapse">
            ${p.bookingId ? `<tr>
              <td style="padding:4px 0;width:120px;color:#737373">Numer rezerwacji</td>
              <td style="padding:4px 0;color:#262626"><strong>${escapeHtml(p.bookingId)}</strong></td>
            </tr>` : ""}
            <tr>
              <td style="padding:4px 0;width:120px;color:#737373">Daty pobytu</td>
              <td style="padding:4px 0;color:#262626">${fmtPolishDate(p.checkin)} → ${fmtPolishDate(p.checkout)}</td>
            </tr>
            <tr>
              <td style="padding:4px 0;color:#737373">Liczba nocy</td>
              <td style="padding:4px 0;color:#262626">${nights} ${nightsLabel(nights)}</td>
            </tr>
            <tr>
              <td style="padding:4px 0;color:#737373">Goście</td>
              <td style="padding:4px 0;color:#262626">${p.guests} ${guestsLabel(p.guests)}</td>
            </tr>
            <tr>
              <td style="padding:4px 0;color:#737373">Godziny</td>
              <td style="padding:4px 0;color:#262626">
                ${p.earlyLate
                  ? `<strong>${escapeHtml(p.earlyLate.actualCheckin)}</strong>` +
                    (p.earlyLate.earlyHours > 0
                      ? ` <span style="color:#737373;font-size:12px">(${p.earlyLate.earlyHours}h wcześniej, +${p.earlyLate.earlyGr / 100} zł)</span>`
                      : "") +
                    ` → <strong>${escapeHtml(p.earlyLate.actualCheckout)}</strong>` +
                    (p.earlyLate.lateHours > 0
                      ? ` <span style="color:#737373;font-size:12px">(${p.earlyLate.lateHours}h później, +${p.earlyLate.lateGr / 100} zł)</span>`
                      : "")
                  : `check-in 16:00 → check-out 11:00`}
              </td>
            </tr>
          </table>
          <div style="border-top:1px solid #e5e5e5;margin-top:16px;padding-top:16px;display:flex;justify-content:space-between;align-items:center">
            <span style="font-size:14px;font-weight:600;color:#4a4a4a">Zapłacono</span>
            <span style="font-size:20px;font-weight:600;color:#4a4a4a">${p.total} ${escapeHtml(p.currency)}</span>
          </div>
        </div>

        <p style="font-size:14px;font-weight:600;color:#4a4a4a;margin:24px 0 8px">
          Co dalej?
        </p>
        <ol style="line-height:1.8;color:#525252;margin:0 0 24px;padding-left:20px;font-size:14px">
          <li>W ciągu kilku godzin nasz zespół skontaktuje się z Tobą mailem.</li>
          <li>Instrukcje check-in wyślemy w dniu przyjazdu po przygotowaniu apartamentu.</li>
          <li>W razie pytań możesz odpowiedzieć na tę wiadomość lub zadzwonić: <a href="tel:+48539997995" style="color:#9e8e7e;text-decoration:none">+48 539 997 995</a>.</li>
        </ol>

        <div style="background:#fafafa;border:1px solid #e5e5e5;border-radius:8px;padding:14px 18px;margin:0 0 24px">
          <p style="font-size:13px;color:#525252;margin:0 0 4px;font-weight:600">
            Masz pytania przed przyjazdem?
          </p>
          <p style="font-size:13px;color:#737373;line-height:1.6;margin:0">
            Sprawdź <a href="https://chillinlodz.pl/faq" style="color:#9e8e7e;text-decoration:underline">najczęściej zadawane pytania</a> — godziny check-in/out, parking, klimatyzacja, BLIK, faktury VAT i więcej.
          </p>
        </div>

        <hr style="border:none;border-top:1px solid #e5e5e5;margin:32px 0" />
        <p style="font-size:11px;color:#a3a3a3;line-height:1.6;margin:0">
          Numer transakcji: <span style="font-family:monospace">${escapeHtml(p.paymentId)}</span><br>
          Chill In Łódź sp. z o.o. · NIP: 727-289-52-10<br>
          ul. Zygmunta Lorentza 4 lok. 19, 91-083 Łódź<br>
          tel. <a href="tel:+48539997995" style="color:#9e8e7e">+48 539 997 995</a>
          · email <a href="mailto:kontakt@chillinlodz.pl" style="color:#9e8e7e">kontakt@chillinlodz.pl</a><br>
          <a href="https://chillinlodz.pl" style="color:#9e8e7e">chillinlodz.pl</a>
        </p>
      </div>
    </body>
    </html>
  `;

  const text = [
    `${p.firstName || "Cześć"},`,
    "",
    p.isTestMode
      ? "[TEST MODE — to testowa rezerwacja, karta NIE została obciążona]"
      : "",
    "Dziękujemy za rezerwację w Chill In Łódź!",
    "",
    p.bookingId ? `Numer rezerwacji: ${p.bookingId}` : "",
    `Apartament: ${p.listingName}`,
    `Termin: ${fmtPolishDate(p.checkin)} → ${fmtPolishDate(p.checkout)} (${nights} ${nightsLabel(nights)})`,
    p.earlyLate
      ? `Godziny: ${p.earlyLate.actualCheckin}` +
        (p.earlyLate.earlyHours > 0
          ? ` (${p.earlyLate.earlyHours}h wcześniej, +${p.earlyLate.earlyGr / 100} zł)`
          : "") +
        ` → ${p.earlyLate.actualCheckout}` +
        (p.earlyLate.lateHours > 0
          ? ` (${p.earlyLate.lateHours}h później, +${p.earlyLate.lateGr / 100} zł)`
          : "")
      : `Godziny: check-in 16:00 → check-out 11:00`,
    `Goście: ${p.guests} ${guestsLabel(p.guests)}`,
    `Zapłacono: ${p.total} ${p.currency}`,
    "",
    "Co dalej?",
    "1. W ciągu kilku godzin skontaktujemy się z Tobą mailem.",
    "2. Instrukcje check-in wyślemy w dniu przyjazdu po przygotowaniu apartamentu.",
    "3. Pytania? Odpowiedz na ten email lub zadzwoń: +48 539 997 995",
    "",
    "Masz pytania przed przyjazdem? Sprawdź najczęstsze pytania:",
    "https://chillinlodz.pl/faq",
    "",
    `Numer transakcji: ${p.paymentId}`,
    "",
    "Chill In Łódź sp. z o.o. · NIP: 727-289-52-10",
    "ul. Zygmunta Lorentza 4 lok. 19, 91-083 Łódź",
    "tel. +48 539 997 995 · email kontakt@chillinlodz.pl",
    "chillinlodz.pl",
  ]
    .filter(Boolean)
    .join("\n");

  return sendMail({ to: p.to, subject, html, text });
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// ── Refund emails (Sub-faza 48C/D #48) ────────────────────────────

/**
 * Mapowanie kategorii reason (cockpit) → polski label dla emaila admina.
 * Default 'requested_by_customer' gdy raw value puste / nieznane (np. refund
 * stworzony bezpośrednio w Stripe Dashboard z pominięciem cockpit).
 */
const REASON_LABELS_PL: Record<string, string> = {
  duplicate: "Duplikat płatności",
  fraudulent: "Podejrzenie oszustwa",
  requested_by_customer: "Prośba klienta",
  other: "Inny powód",
};

interface BookingRefundedEmailParams {
  to: string;
  firstName?: string;
  listingName: string;
  /** YYYY-MM-DD */
  checkin: string;
  checkout: string;
  /** PLN — pierwotnie zapłacona kwota (charge.amount / 100). */
  originalTotal: number;
  /** PLN — kwota TEGO refundu (refund.amount / 100). */
  refundedNow: number;
  /** PLN — łączna suma wszystkich refundów (charge.amount_refunded / 100). */
  totalRefunded: number;
  currency: string;
  /** true gdy totalRefunded >= originalTotal. */
  isFullRefund: boolean;
  /** Stripe Refund ID — do referencji. */
  refundId: string;
}

/**
 * Email do KLIENTA o zwrocie środków. PL only (chillinlodz nie ma EN).
 *
 * Layout analogiczny do `sendBookingConfirmationEmail` — ten sam brand,
 * ta sama struktura. Różnica: pokazujemy kwotę zwrotu zamiast "Zapłacono",
 * dodajemy sekcję "Jak działają zwroty?" (czas zaksięgowania).
 *
 * NIE pokazujemy powodu refunda klientowi (wrażliwe — np. 'fraudulent').
 */
export async function sendBookingRefundedEmail(
  p: BookingRefundedEmailParams
): Promise<boolean> {
  const greet = p.firstName ? `Cześć ${escapeHtml(p.firstName)}` : "Cześć";
  const subject = p.isFullRefund
    ? `Zwrot środków za rezerwację — Chill In Łódź`
    : `Częściowy zwrot środków — Chill In Łódź`;

  const title = p.isFullRefund
    ? "Zwrot środków"
    : "Częściowy zwrot środków";

  const intro = p.isFullRefund
    ? "Informujemy o pełnym zwrocie środków za Twoją rezerwację. Pieniądze powinny pojawić się na Twoim koncie w ciągu 5-10 dni roboczych."
    : "Informujemy o częściowym zwrocie środków za Twoją rezerwację. Pieniądze powinny pojawić się na Twoim koncie w ciągu 5-10 dni roboczych.";

  const remaining = Math.max(0, p.originalTotal - p.totalRefunded);

  // Sekcja "pozostała kwota" tylko dla częściowych zwrotów
  const remainingRows = p.isFullRefund
    ? ""
    : `
        <tr>
          <td style="padding:4px 0;color:#737373">Łącznie zwrócono</td>
          <td style="padding:4px 0;color:#525252">${p.totalRefunded} ${escapeHtml(p.currency)}</td>
        </tr>
        <tr>
          <td style="padding:4px 0;color:#737373">Pozostała kwota</td>
          <td style="padding:4px 0;color:#525252">${remaining} ${escapeHtml(p.currency)}</td>
        </tr>`;

  const html = `
    <!doctype html>
    <html lang="pl">
    <body style="margin:0;padding:0;background:#fafafa;font-family:Inter,Helvetica,sans-serif;color:#262626">
      <div style="max-width:560px;margin:0 auto;padding:32px 24px;background:#ffffff">
        <h1 style="font-family:'Cormorant Garamond',Georgia,serif;color:#4a4a4a;font-size:28px;margin:0 0 12px;font-weight:400">
          ${greet}, ${escapeHtml(title.toLowerCase())}
        </h1>
        <p style="line-height:1.6;color:#525252;margin:0 0 24px">
          ${escapeHtml(intro)}
        </p>

        <div style="background:#f5f1ec;border-radius:12px;padding:20px;margin:24px 0">
          <p style="font-size:11px;font-weight:bold;text-transform:uppercase;letter-spacing:0.08em;color:#737373;margin:0 0 14px">
            Szczegóły zwrotu
          </p>
          <p style="font-size:18px;font-weight:500;color:#4a4a4a;margin:0 0 14px">
            ${escapeHtml(p.listingName)}
          </p>
          <table style="width:100%;font-size:14px;color:#525252;border-collapse:collapse">
            <tr>
              <td style="padding:4px 0;width:160px;color:#737373">Pierwotne zameldowanie</td>
              <td style="padding:4px 0;color:#262626">${escapeHtml(fmtPolishDate(p.checkin))}</td>
            </tr>
            <tr>
              <td style="padding:4px 0;color:#737373">Pierwotne wymeldowanie</td>
              <td style="padding:4px 0;color:#262626">${escapeHtml(fmtPolishDate(p.checkout))}</td>
            </tr>
            <tr>
              <td style="padding:4px 0;color:#737373">Pierwotnie zapłacono</td>
              <td style="padding:4px 0;color:#262626">${p.originalTotal} ${escapeHtml(p.currency)}</td>
            </tr>
            ${remainingRows}
          </table>
          <div style="border-top:2px solid #e5e5e5;margin-top:16px;padding-top:16px;display:flex;justify-content:space-between;align-items:center">
            <span style="font-size:14px;font-weight:600;color:#4a4a4a">Zwrot teraz</span>
            <span style="font-size:22px;font-weight:600;color:#15803d">${p.refundedNow} ${escapeHtml(p.currency)}</span>
          </div>
        </div>

        <p style="font-size:14px;font-weight:600;color:#4a4a4a;margin:24px 0 8px">
          Jak działają zwroty?
        </p>
        <p style="line-height:1.6;color:#525252;margin:0 0 16px;font-size:14px">
          Zwrot trafia na tę samą metodę płatności, którą wykorzystałeś przy
          rezerwacji (karta / BLIK / Przelewy24). Czas zaksięgowania zależy
          od Twojego banku — zwykle 5-10 dni roboczych dla kart i 1-3 dni
          dla BLIK / Przelewy24.
        </p>
        <p style="line-height:1.6;color:#525252;margin:0 0 24px;font-size:14px">
          Jeśli po 10 dniach roboczych nie widzisz zwrotu na swoim koncie,
          skontaktuj się z nami — pomożemy ustalić co się stało.
        </p>

        <hr style="border:none;border-top:1px solid #e5e5e5;margin:32px 0" />
        <p style="font-size:13px;color:#525252;line-height:1.6;margin:0 0 16px">
          W razie pytań dotyczących zwrotu zapraszamy do kontaktu:<br>
          Tel: <a href="tel:+48539997995" style="color:#9e8e7e;text-decoration:none">+48 539 997 995</a><br>
          E-mail: <a href="mailto:rezerwacje@chillinlodz.pl" style="color:#9e8e7e;text-decoration:none">rezerwacje@chillinlodz.pl</a>
        </p>
        <p style="font-size:11px;color:#a3a3a3;line-height:1.6;margin:0">
          Numer zwrotu: <span style="font-family:monospace">${escapeHtml(p.refundId)}</span><br>
          Chill In Łódź sp. z o.o. · NIP 727-289-52-10<br>
          ul. Zygmunta Lorentza 4 lok. 19, 91-083 Łódź<br>
          <a href="https://chillinlodz.pl" style="color:#9e8e7e">chillinlodz.pl</a>
        </p>
      </div>
    </body>
    </html>
  `;

  const text = [
    `${p.firstName || "Cześć"},`,
    "",
    intro,
    "",
    `SZCZEGÓŁY ZWROTU:`,
    `Apartament: ${p.listingName}`,
    `Pierwotne zameldowanie: ${fmtPolishDate(p.checkin)}`,
    `Pierwotne wymeldowanie: ${fmtPolishDate(p.checkout)}`,
    `Pierwotnie zapłacono: ${p.originalTotal} ${p.currency}`,
    p.isFullRefund
      ? ""
      : `Łącznie zwrócono: ${p.totalRefunded} ${p.currency}\nPozostała kwota: ${remaining} ${p.currency}`,
    `Zwrot teraz: ${p.refundedNow} ${p.currency}`,
    "",
    `JAK DZIAŁAJĄ ZWROTY:`,
    `Zwrot trafia na tę samą metodę płatności (karta / BLIK / Przelewy24).`,
    `Czas: 5-10 dni roboczych dla kart, 1-3 dni dla BLIK / Przelewy24.`,
    `Jeśli po 10 dniach nie widzisz zwrotu, skontaktuj się z nami.`,
    "",
    `Pytania? Tel: +48 539 997 995 · E-mail: rezerwacje@chillinlodz.pl`,
    `Numer zwrotu: ${p.refundId}`,
    "",
    "Chill In Łódź sp. z o.o. · chillinlodz.pl",
  ]
    .filter(Boolean)
    .join("\n");

  return sendMail({ to: p.to, subject, html, text });
}

interface RefundAdminEmailParams {
  /** Adres admina (z EMAIL_ADMIN). */
  to: string;
  /** Dane klienta z metadata. */
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  listingName: string;
  checkin: string;
  checkout: string;
  /** Kwoty PLN. */
  originalTotal: number;
  refundedNow: number;
  totalRefunded: number;
  currency: string;
  isFullRefund: boolean;
  /** Kategoria reason (cockpit) — mapuje na REASON_LABELS_PL. */
  reason: "duplicate" | "fraudulent" | "requested_by_customer" | "other";
  /** Opcjonalna notatka admina (z cockpit). */
  adminNote?: string;
  /** Email admina który wykonał refund (z cockpit_admin metadata). */
  adminEmail?: string;
  /** Stripe Refund ID `re_*` (link do dashboard). */
  refundId: string;
  /** Stripe PaymentIntent ID `pi_*` (link do cockpit). */
  paymentIntentId: string;
  /** Reply-to → email klienta (admin może odpisać wprost). */
  replyTo?: string;
}

// ── Anulacje (Sub-faza 48I-1 #48) ─────────────────────────────────

interface BookingCancelledEmailParams {
  to: string;
  firstName?: string;
  listingName: string;
  checkin: string;
  checkout: string;
  /** PLN — pierwotnie zapłacona kwota. */
  originalTotal: number;
  /** PLN — kwota zwrotu (przy anulacji to zazwyczaj = originalTotal). */
  refundedNow: number;
  currency: string;
  /** Stripe Refund ID dla referencji. */
  refundId: string;
}

/**
 * Email do KLIENTA o ANULACJI rezerwacji (z pełnym zwrotem). PL only.
 *
 * Wywoływany z webhook gdy `refund.metadata.cockpit_cancel_reservation === 'true'`.
 * Różnice od `sendBookingRefundedEmail`:
 *   - Tytuł "Rezerwacja anulowana" zamiast "Zwrot środków"
 *   - Intro mówi wprost o anulacji + zwrocie
 *   - Sekcja "Mamy nadzieję jeszcze Cię gościć" (warm goodbye)
 *   - Brak wariantu full/partial — anulacja zawsze pełna
 */
export async function sendBookingCancelledEmail(
  p: BookingCancelledEmailParams
): Promise<boolean> {
  const greet = p.firstName ? `Cześć ${escapeHtml(p.firstName)}` : "Cześć";
  const subject = `Anulacja rezerwacji — Chill In Łódź`;

  const html = `
    <!doctype html>
    <html lang="pl">
    <body style="margin:0;padding:0;background:#fafafa;font-family:Inter,Helvetica,sans-serif;color:#262626">
      <div style="max-width:560px;margin:0 auto;padding:32px 24px;background:#ffffff">
        <h1 style="font-family:'Cormorant Garamond',Georgia,serif;color:#4a4a4a;font-size:28px;margin:0 0 12px;font-weight:400">
          ${greet}, Twoja rezerwacja została anulowana
        </h1>
        <p style="line-height:1.6;color:#525252;margin:0 0 24px">
          Potwierdzamy anulację Twojej rezerwacji. Pełen zwrot środków
          (<strong>${p.refundedNow} ${escapeHtml(p.currency)}</strong>) został
          zainicjowany — pieniądze powinny pojawić się na Twoim koncie w ciągu
          5-10 dni roboczych (zwrot trafia na metodę płatności użytą przy
          rezerwacji).
        </p>

        <div style="background:#f5f1ec;border-radius:12px;padding:20px;margin:24px 0">
          <p style="font-size:11px;font-weight:bold;text-transform:uppercase;letter-spacing:0.08em;color:#737373;margin:0 0 14px">
            Szczegóły anulowanej rezerwacji
          </p>
          <p style="font-size:18px;font-weight:500;color:#4a4a4a;margin:0 0 14px">
            ${escapeHtml(p.listingName)}
          </p>
          <table style="width:100%;font-size:14px;color:#525252;border-collapse:collapse">
            <tr>
              <td style="padding:4px 0;width:160px;color:#737373">Pierwotne zameldowanie</td>
              <td style="padding:4px 0;color:#262626">${escapeHtml(fmtPolishDate(p.checkin))}</td>
            </tr>
            <tr>
              <td style="padding:4px 0;color:#737373">Pierwotne wymeldowanie</td>
              <td style="padding:4px 0;color:#262626">${escapeHtml(fmtPolishDate(p.checkout))}</td>
            </tr>
            <tr>
              <td style="padding:4px 0;color:#737373">Pierwotnie zapłacono</td>
              <td style="padding:4px 0;color:#262626">${p.originalTotal} ${escapeHtml(p.currency)}</td>
            </tr>
          </table>
          <div style="border-top:2px solid #e5e5e5;margin-top:16px;padding-top:16px;display:flex;justify-content:space-between;align-items:center">
            <span style="font-size:14px;font-weight:600;color:#4a4a4a">Zwrot środków</span>
            <span style="font-size:22px;font-weight:600;color:#15803d">${p.refundedNow} ${escapeHtml(p.currency)}</span>
          </div>
        </div>

        <p style="font-size:14px;font-weight:600;color:#4a4a4a;margin:24px 0 8px">
          Jak długo czekać na zwrot?
        </p>
        <p style="line-height:1.6;color:#525252;margin:0 0 16px;font-size:14px">
          Zwrot trafia na tę samą metodę płatności, którą wykorzystałeś
          przy rezerwacji (karta / BLIK / Przelewy24). Czas zaksięgowania
          zależy od Twojego banku — zwykle 5-10 dni roboczych dla kart
          i 1-3 dni dla BLIK / Przelewy24.
        </p>
        <p style="line-height:1.6;color:#525252;margin:0 0 24px;font-size:14px">
          Jeśli po 10 dniach roboczych nie widzisz zwrotu na swoim koncie,
          skontaktuj się z nami — pomożemy ustalić co się stało.
        </p>

        <div style="background:#fef7ed;border-left:3px solid #d97706;padding:16px 18px;border-radius:6px;margin:24px 0">
          <p style="font-size:14px;font-weight:600;color:#92400e;margin:0 0 6px">
            Mamy nadzieję jeszcze Cię gościć
          </p>
          <p style="font-size:13px;line-height:1.6;color:#525252;margin:0">
            Dziękujemy za zainteresowanie naszym apartamentem. Jeśli kiedyś
            zmienisz zdanie i będziesz w Łodzi — będziemy zaszczyceni móc
            Cię gościć. Nasze apartamenty czekają.
          </p>
        </div>

        <hr style="border:none;border-top:1px solid #e5e5e5;margin:32px 0" />
        <p style="font-size:13px;color:#525252;line-height:1.6;margin:0 0 16px">
          W razie pytań zapraszamy do kontaktu:<br>
          Tel: <a href="tel:+48539997995" style="color:#9e8e7e;text-decoration:none">+48 539 997 995</a><br>
          E-mail: <a href="mailto:rezerwacje@chillinlodz.pl" style="color:#9e8e7e;text-decoration:none">rezerwacje@chillinlodz.pl</a>
        </p>
        <p style="font-size:11px;color:#a3a3a3;line-height:1.6;margin:0">
          Numer zwrotu: <span style="font-family:monospace">${escapeHtml(p.refundId)}</span><br>
          Chill In Łódź sp. z o.o. · NIP 727-289-52-10<br>
          ul. Zygmunta Lorentza 4 lok. 19, 91-083 Łódź<br>
          <a href="https://chillinlodz.pl" style="color:#9e8e7e">chillinlodz.pl</a>
        </p>
      </div>
    </body>
    </html>
  `;

  const text = [
    `${p.firstName || "Cześć"},`,
    "",
    `Potwierdzamy anulację Twojej rezerwacji w Chill In Łódź.`,
    `Pełen zwrot środków ${p.refundedNow} ${p.currency} został zainicjowany.`,
    "",
    `SZCZEGÓŁY ANULOWANEJ REZERWACJI:`,
    `Apartament: ${p.listingName}`,
    `Pierwotne zameldowanie: ${fmtPolishDate(p.checkin)}`,
    `Pierwotne wymeldowanie: ${fmtPolishDate(p.checkout)}`,
    `Pierwotnie zapłacono: ${p.originalTotal} ${p.currency}`,
    `Zwrot środków: ${p.refundedNow} ${p.currency}`,
    "",
    `JAK DŁUGO CZEKAĆ:`,
    `Zwrot trafia na tę samą metodę płatności (karta / BLIK / Przelewy24).`,
    `Czas: 5-10 dni roboczych dla kart, 1-3 dni dla BLIK / Przelewy24.`,
    `Jeśli po 10 dniach nie widzisz zwrotu, skontaktuj się z nami.`,
    "",
    `Dziękujemy za zainteresowanie naszym apartamentem. Mamy nadzieję jeszcze Cię gościć w przyszłości.`,
    "",
    `Pytania? Tel: +48 539 997 995 · E-mail: rezerwacje@chillinlodz.pl`,
    `Numer zwrotu: ${p.refundId}`,
    "",
    "Chill In Łódź sp. z o.o. · chillinlodz.pl",
  ]
    .filter(Boolean)
    .join("\n");

  return sendMail({ to: p.to, subject, html, text });
}

interface CancellationAdminEmailParams {
  to: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  listingName: string;
  checkin: string;
  checkout: string;
  originalTotal: number;
  refundedNow: number;
  currency: string;
  reason: "duplicate" | "fraudulent" | "requested_by_customer" | "other";
  adminNote?: string;
  adminEmail?: string;
  refundId: string;
  paymentIntentId: string;
  replyTo?: string;
}

/**
 * Email do ADMINA o ANULACJI rezerwacji. PL only.
 *
 * Różnice od `sendRefundAdminEmail`:
 *   - Tytuł "[ANULACJA]" w subject
 *   - WYRAŹNY warning "ANULUJ TEŻ W HOSTIFY!" (czerwono-pomarańczowy panel)
 *   - 3 buttony zamiast 2 — **Hostify** jako PRIORYTET (pomarańczowy, większy)
 */
export async function sendCancellationAdminEmail(
  p: CancellationAdminEmailParams
): Promise<boolean> {
  const subject = `[ANULACJA] ${p.listingName} · ${p.checkin} → ${p.checkout} · -${p.refundedNow} ${p.currency}`;

  const reasonLabel = REASON_LABELS_PL[p.reason] ?? REASON_LABELS_PL.requested_by_customer;

  const stripeRefundUrl = `https://dashboard.stripe.com/refunds/${p.refundId}`;
  const cockpitUrl = `https://cockpit.chillinlodz.pl/chillin/rezerwacje?pi=${encodeURIComponent(p.paymentIntentId)}`;

  const noteRow = p.adminNote
    ? `
            <tr>
              <td colspan="2" style="padding:8px 0 0 0;color:#737373;font-size:12px">Notatka admina:</td>
            </tr>
            <tr>
              <td colspan="2" style="padding:4px 0;color:#262626;font-style:italic;font-size:13px">${escapeHtml(p.adminNote)}</td>
            </tr>`
    : "";

  const adminRow = p.adminEmail
    ? `
            <tr>
              <td style="padding:8px 0 0 0;color:#737373;font-size:12px">Wykonał</td>
              <td style="padding:8px 0 0 0;color:#525252;font-size:12px;font-family:monospace">${escapeHtml(p.adminEmail)}</td>
            </tr>`
    : "";

  const html = `
    <!doctype html>
    <html lang="pl">
    <body style="margin:0;padding:0;background:#fafafa;font-family:Inter,Helvetica,sans-serif;color:#262626">
      <div style="max-width:600px;margin:0 auto;padding:24px 20px;background:#ffffff">
        <h1 style="font-family:'Cormorant Garamond',Georgia,serif;color:#4a4a4a;font-size:24px;margin:0 0 8px;font-weight:400">
          Anulacja rezerwacji
        </h1>
        <p style="line-height:1.6;color:#525252;margin:0 0 20px;font-size:14px">
          Klient anulował rezerwację. Pełen zwrot środków został zainicjowany
          przez cockpit. Klient otrzymał automatyczne powiadomienie o anulacji.
        </p>

        <h2 style="font-family:'Cormorant Garamond',Georgia,serif;color:#4a4a4a;font-size:18px;margin:20px 0 8px;font-weight:400">Klient</h2>
        <table style="width:100%;font-size:13px;color:#525252;border-collapse:collapse">
          <tr>
            <td style="padding:4px 12px 4px 0;width:140px;color:#737373">Imię i nazwisko</td>
            <td style="padding:4px 0;color:#262626;font-weight:500">${escapeHtml(p.customerName)}</td>
          </tr>
          <tr>
            <td style="padding:4px 12px 4px 0;color:#737373">E-mail</td>
            <td style="padding:4px 0">
              <a href="mailto:${escapeHtml(p.customerEmail)}" style="color:#9e8e7e;text-decoration:none">${escapeHtml(p.customerEmail)}</a>
            </td>
          </tr>
          <tr>
            <td style="padding:4px 12px 4px 0;color:#737373">Telefon</td>
            <td style="padding:4px 0">
              <a href="tel:${escapeHtml(p.customerPhone)}" style="color:#9e8e7e;text-decoration:none">${escapeHtml(p.customerPhone)}</a>
            </td>
          </tr>
        </table>

        <h2 style="font-family:'Cormorant Garamond',Georgia,serif;color:#4a4a4a;font-size:18px;margin:24px 0 8px;font-weight:400">Anulowana rezerwacja</h2>
        <div style="background:#f5f1ec;border-radius:8px;padding:16px 20px;margin:8px 0 16px">
          <table style="width:100%;font-size:13px;color:#525252;border-collapse:collapse">
            <tr>
              <td style="padding:4px 0;color:#737373">Apartament</td>
              <td style="padding:4px 0;color:#262626;font-weight:500;text-align:right">${escapeHtml(p.listingName)}</td>
            </tr>
            <tr>
              <td style="padding:4px 0;color:#737373">Zameldowanie</td>
              <td style="padding:4px 0;color:#262626;text-align:right;font-family:monospace">${escapeHtml(p.checkin)}</td>
            </tr>
            <tr>
              <td style="padding:4px 0;color:#737373">Wymeldowanie</td>
              <td style="padding:4px 0;color:#262626;text-align:right;font-family:monospace">${escapeHtml(p.checkout)}</td>
            </tr>
            <tr>
              <td style="padding:4px 0;color:#737373">Pierwotnie zapłacono</td>
              <td style="padding:4px 0;color:#262626;text-align:right">${p.originalTotal} ${escapeHtml(p.currency)}</td>
            </tr>
            <tr>
              <td style="padding:8px 0;color:#4a4a4a;font-weight:600;border-top:1px solid #e5e5e5">Zwrot</td>
              <td style="padding:8px 0;color:#15803d;font-weight:600;text-align:right;font-size:16px;border-top:1px solid #e5e5e5">${p.refundedNow} ${escapeHtml(p.currency)}</td>
            </tr>
            <tr>
              <td style="padding:8px 0 4px 0;color:#737373;border-top:1px solid #e5e5e5">Powód</td>
              <td style="padding:8px 0 4px 0;color:#262626;text-align:right;border-top:1px solid #e5e5e5">${escapeHtml(reasonLabel)}</td>
            </tr>
            ${noteRow}
            ${adminRow}
          </table>
        </div>

        <!-- KRYTYCZNY WARNING — Daniel MUSI ręcznie anulować w Hostify -->
        <div style="background:#fef3c7;border-left:4px solid #d97706;padding:14px 18px;border-radius:4px;margin:16px 0">
          <p style="margin:0 0 6px;color:#92400e;font-weight:600;font-size:14px">⚠ ANULUJ TEŻ W HOSTIFY!</p>
          <p style="margin:0;color:#525252;font-size:13px;line-height:1.5">
            Refund w Stripe NIE zwalnia kalendarza Hostify. Przejdź do panelu
            Hostify i ręcznie zmień status tej rezerwacji na 'Cancelled' —
            bez tego apartament pozostanie zablokowany na te terminy
            i nikt inny nie zdoła zarezerwować.
          </p>
        </div>

        <!-- 3 buttony — Hostify wyróżniony (większy, pomarańczowy) -->
        <div style="text-align:center;margin:24px 0">
          <a href="https://app.hostify.com/" style="display:inline-block;background:#d97706;color:#ffffff;text-decoration:none;padding:12px 22px;font-size:13px;font-weight:600;border-radius:4px;margin:0 4px">
            Otwórz Hostify →
          </a>
          <a href="${stripeRefundUrl}" style="display:inline-block;background:#9e8e7e;color:#ffffff;text-decoration:none;padding:12px 22px;font-size:13px;font-weight:500;border-radius:4px;margin:0 4px">
            Zobacz w Stripe
          </a>
          <a href="${cockpitUrl}" style="display:inline-block;background:#4a4a4a;color:#ffffff;text-decoration:none;padding:12px 22px;font-size:13px;font-weight:500;border-radius:4px;margin:0 4px">
            Otwórz cockpit
          </a>
        </div>

        <p style="font-size:11px;color:#a3a3a3;font-family:monospace;margin:16px 0 0">
          Stripe Refund ID: ${escapeHtml(p.refundId)}
        </p>
      </div>
    </body>
    </html>
  `;

  const text = [
    `[ANULACJA] Klient anulował rezerwację. Refund zainicjowany przez cockpit.`,
    "",
    `KLIENT:`,
    `Imię i nazwisko: ${p.customerName}`,
    `E-mail: ${p.customerEmail}`,
    `Telefon: ${p.customerPhone}`,
    "",
    `ANULOWANA REZERWACJA:`,
    `Apartament: ${p.listingName}`,
    `Zameldowanie: ${p.checkin}`,
    `Wymeldowanie: ${p.checkout}`,
    `Pierwotnie zapłacono: ${p.originalTotal} ${p.currency}`,
    `Zwrot: ${p.refundedNow} ${p.currency}`,
    `Powód: ${reasonLabel}`,
    p.adminNote ? `Notatka: ${p.adminNote}` : "",
    p.adminEmail ? `Wykonał: ${p.adminEmail}` : "",
    "",
    `⚠ ANULUJ TEŻ W HOSTIFY! Refund w Stripe NIE zwalnia kalendarza.`,
    "",
    `Hostify (anuluj!): https://app.hostify.com/`,
    `Stripe Refund:    ${stripeRefundUrl}`,
    `Cockpit:          ${cockpitUrl}`,
    "",
    `Stripe Refund ID: ${p.refundId}`,
  ]
    .filter(Boolean)
    .join("\n");

  return sendMail({ to: p.to, subject, html, text });
}

// ── Refund admin email (kontynuacja, niezmieniona) ────────────────

/**
 * Email do ADMINA o utworzonym refundzie. PL only.
 *
 * Pokazuje pełen kontekst (powód, notatkę, admina) + ostrzeżenie o Hostify.
 * Linki do Stripe Refund + cockpit dla szybkiego follow-up.
 */
export async function sendRefundAdminEmail(
  p: RefundAdminEmailParams
): Promise<boolean> {
  const subject = p.isFullRefund
    ? `[ZWROT] ${p.listingName} · pełny zwrot ${p.refundedNow} ${p.currency}`
    : `[ZWROT] ${p.listingName} · częściowy ${p.refundedNow} ${p.currency}`;

  const title = p.isFullRefund
    ? "Zwrot pełny zainicjowany"
    : "Zwrot częściowy zainicjowany";

  const remaining = Math.max(0, p.originalTotal - p.totalRefunded);
  const reasonLabel = REASON_LABELS_PL[p.reason] ?? REASON_LABELS_PL.requested_by_customer;

  const stripeRefundUrl = `https://dashboard.stripe.com/refunds/${p.refundId}`;
  const cockpitUrl = `https://cockpit.chillinlodz.pl/chillin/rezerwacje?pi=${encodeURIComponent(p.paymentIntentId)}`;

  const totalRefundedRow = p.isFullRefund
    ? ""
    : `
            <tr>
              <td style="padding:4px 0;color:#737373">Łącznie zwrócono</td>
              <td style="padding:4px 0;color:#262626">${p.totalRefunded} / ${p.originalTotal} ${escapeHtml(p.currency)}</td>
            </tr>
            <tr>
              <td style="padding:4px 0;color:#737373">Pozostała kwota</td>
              <td style="padding:4px 0;color:#262626">${remaining} ${escapeHtml(p.currency)}</td>
            </tr>`;

  const noteRow = p.adminNote
    ? `
            <tr>
              <td colspan="2" style="padding:8px 0 0 0;color:#737373;font-size:12px">Notatka admina:</td>
            </tr>
            <tr>
              <td colspan="2" style="padding:4px 0;color:#262626;font-style:italic;font-size:13px">${escapeHtml(p.adminNote)}</td>
            </tr>`
    : "";

  const adminRow = p.adminEmail
    ? `
            <tr>
              <td style="padding:8px 0 0 0;color:#737373;font-size:12px">Wykonał</td>
              <td style="padding:8px 0 0 0;color:#525252;font-size:12px;font-family:monospace">${escapeHtml(p.adminEmail)}</td>
            </tr>`
    : "";

  const html = `
    <!doctype html>
    <html lang="pl">
    <body style="margin:0;padding:0;background:#fafafa;font-family:Inter,Helvetica,sans-serif;color:#262626">
      <div style="max-width:600px;margin:0 auto;padding:24px 20px;background:#ffffff">
        <h1 style="font-family:'Cormorant Garamond',Georgia,serif;color:#4a4a4a;font-size:24px;margin:0 0 8px;font-weight:400">
          ${escapeHtml(title)}
        </h1>
        <p style="line-height:1.6;color:#525252;margin:0 0 20px;font-size:14px">
          Refund został utworzony z cockpit. Klient otrzymał automatyczne powiadomienie e-mail.
        </p>

        <h2 style="font-family:'Cormorant Garamond',Georgia,serif;color:#4a4a4a;font-size:18px;margin:20px 0 8px;font-weight:400">Klient</h2>
        <table style="width:100%;font-size:13px;color:#525252;border-collapse:collapse">
          <tr>
            <td style="padding:4px 12px 4px 0;width:140px;color:#737373">Imię i nazwisko</td>
            <td style="padding:4px 0;color:#262626;font-weight:500">${escapeHtml(p.customerName)}</td>
          </tr>
          <tr>
            <td style="padding:4px 12px 4px 0;color:#737373">E-mail</td>
            <td style="padding:4px 0">
              <a href="mailto:${escapeHtml(p.customerEmail)}" style="color:#9e8e7e;text-decoration:none">${escapeHtml(p.customerEmail)}</a>
            </td>
          </tr>
          <tr>
            <td style="padding:4px 12px 4px 0;color:#737373">Telefon</td>
            <td style="padding:4px 0">
              <a href="tel:${escapeHtml(p.customerPhone)}" style="color:#9e8e7e;text-decoration:none">${escapeHtml(p.customerPhone)}</a>
            </td>
          </tr>
        </table>

        <h2 style="font-family:'Cormorant Garamond',Georgia,serif;color:#4a4a4a;font-size:18px;margin:24px 0 8px;font-weight:400">Zwrot</h2>
        <div style="background:#f5f1ec;border-radius:8px;padding:16px 20px;margin:8px 0 16px">
          <table style="width:100%;font-size:13px;color:#525252;border-collapse:collapse">
            <tr>
              <td style="padding:4px 0;color:#737373">Apartament</td>
              <td style="padding:4px 0;color:#262626;font-weight:500;text-align:right">${escapeHtml(p.listingName)}</td>
            </tr>
            <tr>
              <td style="padding:4px 0;color:#737373">Zameldowanie</td>
              <td style="padding:4px 0;color:#262626;text-align:right;font-family:monospace">${escapeHtml(p.checkin)}</td>
            </tr>
            <tr>
              <td style="padding:4px 0;color:#737373">Wymeldowanie</td>
              <td style="padding:4px 0;color:#262626;text-align:right;font-family:monospace">${escapeHtml(p.checkout)}</td>
            </tr>
            <tr>
              <td style="padding:4px 0;color:#737373">Pierwotnie zapłacono</td>
              <td style="padding:4px 0;color:#262626;text-align:right">${p.originalTotal} ${escapeHtml(p.currency)}</td>
            </tr>
            <tr>
              <td style="padding:8px 0;color:#4a4a4a;font-weight:600;border-top:1px solid #e5e5e5">Zwrot teraz</td>
              <td style="padding:8px 0;color:#15803d;font-weight:600;text-align:right;font-size:16px;border-top:1px solid #e5e5e5">${p.refundedNow} ${escapeHtml(p.currency)}</td>
            </tr>
            ${totalRefundedRow}
            <tr>
              <td style="padding:8px 0 4px 0;color:#737373;border-top:1px solid #e5e5e5">Powód</td>
              <td style="padding:8px 0 4px 0;color:#262626;text-align:right;border-top:1px solid #e5e5e5">${escapeHtml(reasonLabel)}</td>
            </tr>
            ${noteRow}
            ${adminRow}
          </table>
        </div>

        <div style="background:#fef3c7;border-left:3px solid #d97706;padding:14px 18px;border-radius:4px;margin:16px 0">
          <p style="margin:0 0 6px;color:#4a4a4a;font-weight:500;font-size:13px">⚠ Sprawdź Hostify</p>
          <p style="margin:0;color:#525252;font-size:13px;line-height:1.5">
            Zwrot dotyczy płatności w Stripe. Jeśli rezerwacja w Hostify była już utworzona,
            rozważ jej anulowanie lub aktualizację notatki, aby kalendarz nie blokował terminu.
          </p>
        </div>

        <div style="text-align:center;margin:24px 0">
          <a href="${stripeRefundUrl}" style="display:inline-block;background:#9e8e7e;color:#ffffff;text-decoration:none;padding:10px 18px;font-size:13px;font-weight:500;border-radius:4px;margin:0 4px">
            Zobacz w Stripe
          </a>
          <a href="${cockpitUrl}" style="display:inline-block;background:#4a4a4a;color:#ffffff;text-decoration:none;padding:10px 18px;font-size:13px;font-weight:500;border-radius:4px;margin:0 4px">
            Otwórz cockpit
          </a>
        </div>

        <p style="font-size:11px;color:#a3a3a3;font-family:monospace;margin:16px 0 0">
          Stripe Refund ID: ${escapeHtml(p.refundId)}
        </p>
      </div>
    </body>
    </html>
  `;

  const text = [
    `[ZWROT] ${title}`,
    `Refund został utworzony z cockpit. Klient otrzymał automatyczne powiadomienie.`,
    "",
    `KLIENT:`,
    `Imię i nazwisko: ${p.customerName}`,
    `E-mail: ${p.customerEmail}`,
    `Telefon: ${p.customerPhone}`,
    "",
    `ZWROT:`,
    `Apartament: ${p.listingName}`,
    `Zameldowanie: ${p.checkin}`,
    `Wymeldowanie: ${p.checkout}`,
    `Pierwotnie zapłacono: ${p.originalTotal} ${p.currency}`,
    `Zwrot teraz: ${p.refundedNow} ${p.currency}`,
    p.isFullRefund
      ? ""
      : `Łącznie zwrócono: ${p.totalRefunded} / ${p.originalTotal} ${p.currency}\nPozostała kwota: ${remaining} ${p.currency}`,
    `Powód: ${reasonLabel}`,
    p.adminNote ? `Notatka: ${p.adminNote}` : "",
    p.adminEmail ? `Wykonał: ${p.adminEmail}` : "",
    "",
    `⚠ SPRAWDŹ HOSTIFY: Jeśli rezerwacja była utworzona, anuluj lub zaktualizuj notatkę.`,
    "",
    `Stripe Refund: ${stripeRefundUrl}`,
    `Cockpit: ${cockpitUrl}`,
    "",
    `Stripe Refund ID: ${p.refundId}`,
  ]
    .filter(Boolean)
    .join("\n");

  // sendMail obsługuje teraz replyTo — przekazujemy email klienta, żeby admin
  // mógł odpowiedzieć wprost z poziomu klienta pocztowego.
  return sendMail({ to: p.to, subject, html, text, replyTo: p.replyTo });
}

// ── Formularz kontaktowy (Sub-faza Kontakt #1) ─────────────────────

/**
 * Lista dopuszczalnych tematów z `<select>` w formularzu /kontakt.
 * MUSI być utrzymywana spójnie z `<option>`-ami w `src/components/ContactForm.tsx`.
 * Whitelist — broni przed wstrzyknięciem dowolnego tematu w nagłówku Subject.
 */
export const CONTACT_SUBJECTS = [
  "Rezerwacja",
  "Pytanie o apartament",
  "Współpraca",
  "Inny temat",
] as const;

export type ContactSubject = (typeof CONTACT_SUBJECTS)[number];

interface ContactEmailParams {
  /** Adres odbiorcy — domyślnie CONTACT_TO z env, np. kontakt@chillinlodz.pl. */
  to: string;
  /** Imię i nazwisko z formularza. */
  fromName: string;
  /** Email gościa — trafia do Reply-To, NIE do From (Resend wymaga
   *  zweryfikowanej domeny w polu From). */
  fromEmail: string;
  /** Wybrany temat z whitelisty CONTACT_SUBJECTS. */
  subject: ContactSubject;
  /** Treść wiadomości — plain text z `<textarea>`. */
  message: string;
  /** Adres IP requestu — do logu w mailu (anty-spam audit). */
  ip?: string;
  /** User-Agent przeglądarki — do logu w mailu. */
  userAgent?: string;
}

/**
 * Email do administracji ze zgłoszenia z formularza /kontakt. PL only.
 *
 * Subject: `[Kontakt – {temat}] {Imię i Nazwisko}` — admin od razu widzi po
 * temacie kto i o czym. Reply-To = email gościa — odpowiedź idzie wprost
 * do niego, bez ręcznego przepisywania adresu.
 *
 * Treść wiadomości jest renderowana z zachowaniem znaków nowej linii
 * (textarea → `<br>`), ale escapowana (`escapeHtml`) — XSS-safe.
 */
export async function sendContactEmail(
  p: ContactEmailParams
): Promise<boolean> {
  const cleanName = p.fromName.trim().slice(0, 200);
  const cleanEmail = p.fromEmail.trim().slice(0, 200);
  // Brand-prefix w temacie pozwala odróżnić formularze w skrzynce, gdyby
  // w przyszłości doszły inne kanały (pietryna, voucher feedback itp.).
  const emailSubject = `[Kontakt – ${p.subject}] ${cleanName || "Bez nazwiska"}`;

  // Treść z `<textarea>` ma \n. Escapujemy najpierw, potem zamieniamy
  // \n → <br> — dzięki temu znaki HTML nadane przez gościa nie zostaną
  // zinterpretowane jako znaczniki.
  const messageHtml = escapeHtml(p.message).replace(/\r?\n/g, "<br>");

  const html = `
    <!doctype html>
    <html lang="pl">
    <body style="margin:0;padding:0;background:#fafafa;font-family:Inter,Helvetica,sans-serif;color:#262626">
      <div style="max-width:600px;margin:0 auto;padding:24px 20px;background:#ffffff">
        <h1 style="font-family:'Cormorant Garamond',Georgia,serif;color:#4a4a4a;font-size:24px;margin:0 0 8px;font-weight:400">
          Nowa wiadomość z formularza kontaktowego
        </h1>
        <p style="line-height:1.6;color:#737373;font-size:13px;margin:0 0 20px">
          Wiadomość wysłana z <strong>chillinlodz.pl/kontakt</strong>.
          Aby odpowiedzieć — kliknij Odpowiedz w kliencie pocztowym
          (Reply-To wskazuje na adres gościa).
        </p>

        <h2 style="font-family:'Cormorant Garamond',Georgia,serif;color:#4a4a4a;font-size:18px;margin:20px 0 8px;font-weight:400">Nadawca</h2>
        <table style="width:100%;font-size:13px;color:#525252;border-collapse:collapse">
          <tr>
            <td style="padding:4px 12px 4px 0;width:140px;color:#737373">Imię i nazwisko</td>
            <td style="padding:4px 0;color:#262626;font-weight:500">${escapeHtml(cleanName)}</td>
          </tr>
          <tr>
            <td style="padding:4px 12px 4px 0;color:#737373">E-mail</td>
            <td style="padding:4px 0">
              <a href="mailto:${escapeHtml(cleanEmail)}" style="color:#9e8e7e;text-decoration:none">${escapeHtml(cleanEmail)}</a>
            </td>
          </tr>
          <tr>
            <td style="padding:4px 12px 4px 0;color:#737373">Temat</td>
            <td style="padding:4px 0;color:#262626;font-weight:500">${escapeHtml(p.subject)}</td>
          </tr>
        </table>

        <h2 style="font-family:'Cormorant Garamond',Georgia,serif;color:#4a4a4a;font-size:18px;margin:24px 0 8px;font-weight:400">Wiadomość</h2>
        <div style="background:#f5f1ec;border-radius:8px;padding:16px 20px;margin:8px 0 16px;line-height:1.6;color:#262626;font-size:14px;white-space:normal;word-wrap:break-word">
          ${messageHtml}
        </div>

        <div style="text-align:center;margin:24px 0">
          <a href="mailto:${escapeHtml(cleanEmail)}" style="display:inline-block;background:#4a4a4a;color:#ffffff;text-decoration:none;padding:12px 22px;font-size:13px;font-weight:600;border-radius:4px">
            Odpowiedz na ${escapeHtml(cleanEmail)}
          </a>
        </div>

        <hr style="border:none;border-top:1px solid #e5e5e5;margin:24px 0" />
        <p style="font-size:11px;color:#a3a3a3;line-height:1.6;margin:0">
          Audyt techniczny:<br>
          IP: <span style="font-family:monospace">${escapeHtml(p.ip || "-")}</span><br>
          User-Agent: <span style="font-family:monospace">${escapeHtml((p.userAgent || "-").slice(0, 250))}</span><br>
          <br>
          Chill In Łódź sp. z o.o. · <a href="https://chillinlodz.pl" style="color:#9e8e7e">chillinlodz.pl</a>
        </p>
      </div>
    </body>
    </html>
  `;

  const text = [
    `Nowa wiadomość z formularza kontaktowego — chillinlodz.pl/kontakt`,
    "",
    `NADAWCA:`,
    `Imię i nazwisko: ${cleanName}`,
    `E-mail:          ${cleanEmail}`,
    `Temat:           ${p.subject}`,
    "",
    `WIADOMOŚĆ:`,
    p.message,
    "",
    `─────────────────────────────────────────────`,
    `Aby odpowiedzieć — kliknij Odpowiedz (Reply-To wskazuje na ${cleanEmail}).`,
    "",
    `Audyt: IP=${p.ip || "-"}; UA=${(p.userAgent || "-").slice(0, 250)}`,
  ].join("\n");

  return sendMail({
    to: p.to,
    subject: emailSubject,
    html,
    text,
    replyTo: cleanEmail, // klucz: admin klikając "Odpowiedz" pisze do gościa
  });
}

// ── Powiadomienie ADMINA o nowej rezerwacji ──────────────────────
//
// Wzorowane na pietrynowym `bookingNotificationEmail` z analogicznymi
// sekcjami (Klient / Rezerwacja / linki), ale w palecie i typografii
// chillina (#4a4a4a / #9e8e7e / #f5f1ec, Cormorant Garamond) — żeby
// całość była wizualnie spójna z istniejącymi mailami chillina
// (sendBookingConfirmationEmail, sendRefundAdminEmail, sendCancellationAdminEmail).
//
// KLUCZOWA RÓŻNICA vs pietryna:
//   - Pietryna NIE auto-tworzy rezerwacji w Hostify → admin robi to ręcznie
//     (mail ma żółty warning "Hostify ręcznie!")
//   - Chillin AUTO-tworzy rezerwację w Hostify przez createHostifyReservation()
//     → mail ma INFO o statusie tej operacji (3 warianty):
//       * "ok"           → zielony: rezerwacja w Hostify utworzona, kalendarz OK
//       * "skipped_test" → niebieski: TEST MODE, Hostify pominięty
//       * "failed"       → czerwony: ⚠ Hostify FAIL, utwórz ręcznie!

interface BookingAdminEmailParams {
  /** Adres admina z EMAIL_ADMIN. */
  to: string;
  /** Dane klienta z metadata PaymentIntenta. */
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  /** Nazwa apartamentu (apartmentName z metadata). */
  listingName: string;
  /** YYYY-MM-DD. */
  checkin: string;
  checkout: string;
  guests: number;
  /** Liczba nocy. Liczona w webhooku z (checkout-checkin)/dzień. */
  nights: number;
  /** Kwota końcowa w PLN (totalGr/100). */
  total: number;
  currency: string;
  /** Opcjonalnie — voucherCode użyty w rezerwacji (z metadata). */
  voucherCode?: string;
  voucherDiscountPercent?: number;
  /** Opcjonalnie — notatka klienta z formularza rezerwacji (customerNotes). */
  customerNotes?: string;
  /**
   * Early/Late check-in details (FAZA 8 — feature 2026-05-27).
   * Opcjonalne — undefined gdy klient nie wybrał extras.
   * Gdy podane, admin email pokazuje breakdown: "Wcześniejsze meldowanie: 13:00 (+150 zł)"
   * dla housekeeping coordination + accounting.
   */
  earlyLate?: {
    earlyHours: number;
    lateHours: number;
    earlyGr: number;
    lateGr: number;
    actualCheckin: string;    // "HH:MM"
    actualCheckout: string;
  };
  /** Stripe PaymentIntent ID `pi_*` — do linka Stripe + cockpit. */
  paymentIntentId: string;
  /** Numer rezerwacji wygenerowany w create-checkout-session (np. CHILL-2026-00042). */
  bookingId: string;
  /** Banner "TEST MODE" + prefix [TEST] w subject. */
  isTestMode: boolean;
  /** Status próby utworzenia rezerwacji w Hostify (panel info w mailu). */
  hostifyStatus: "ok" | "skipped_test" | "failed";
  /** Treść błędu Hostify (gdy hostifyStatus = "failed"). */
  hostifyError?: string;
  /** Hostify reservation ID gdy ok (do referencji w stopce). */
  hostifyReservationId?: string | number;
  /**
   * Stripe Checkout Session ID (cs_xxx) — propagowane od migracji 2026-05-28.
   * Optional bo stary flow (payment_intent.succeeded legacy path) go nie ma.
   * Gdy podane, admin widzi w stopce link do Checkout Session w Stripe Dashboard
   * obok linku do PaymentIntent.
   */
  sessionId?: string;
  /** Reply-To = email klienta — admin klika "Odpowiedz" i pisze wprost do gościa. */
  replyTo?: string;
}

export async function sendBookingAdminEmail(
  p: BookingAdminEmailParams
): Promise<boolean> {
  // Subject — prefix [TEST] i/lub [⚠ HOSTIFY FAIL] żeby od razu widać w skrzynce.
  const subjectPrefix = [
    p.isTestMode ? "[TEST]" : "",
    p.hostifyStatus === "failed" ? "[⚠ HOSTIFY FAIL]" : "",
  ]
    .filter(Boolean)
    .join("");
  const subject = `${subjectPrefix}[REZERWACJA] ${p.listingName} · ${p.checkin} → ${p.checkout} · ${p.total} ${p.currency}`;

  // URL'e do dashboardów — wszystkie wpisuje 1-klikowy follow-up.
  const stripePaymentUrl = `https://dashboard.stripe.com/payments/${encodeURIComponent(p.paymentIntentId)}`;
  const cockpitUrl = `https://cockpit.chillinlodz.pl/chillin/rezerwacje?pi=${encodeURIComponent(p.paymentIntentId)}`;
  // Stripe Checkout Session link — tylko gdy mamy session.id (od migracji 2026-05-28).
  // Dla rezerwacji z legacy pi.succeeded flow pole jest undefined → nie pokazujemy linka.
  const stripeSessionUrl = p.sessionId
    ? `https://dashboard.stripe.com/payments/sessions/${encodeURIComponent(p.sessionId)}`
    : null;

  // Panel statusu Hostify — 3 warianty wizualne.
  let hostifyPanel = "";
  let hostifyPanelText = "";
  if (p.hostifyStatus === "ok") {
    const idLine = p.hostifyReservationId
      ? ` (ID Hostify: ${escapeHtml(String(p.hostifyReservationId))})`
      : "";
    hostifyPanel = `
        <div style="background:#dcfce7;border-left:3px solid #15803d;padding:14px 18px;border-radius:4px;margin:16px 0">
          <p style="margin:0 0 6px;color:#14532d;font-weight:600;font-size:13px">✓ Rezerwacja utworzona w Hostify</p>
          <p style="margin:0;color:#166534;font-size:13px;line-height:1.5">
            Kalendarz Hostify został automatycznie zablokowany na te daty.
            Status rezerwacji: <strong>accepted</strong>${idLine}.
            Nie musisz nic robić ręcznie w panelu Hostify.
          </p>
        </div>`;
    hostifyPanelText = `✓ HOSTIFY OK — rezerwacja utworzona automatycznie, kalendarz zablokowany${idLine ? `${idLine}` : ""}.`;
  } else if (p.hostifyStatus === "skipped_test") {
    hostifyPanel = `
        <div style="background:#dbeafe;border-left:3px solid #2563eb;padding:14px 18px;border-radius:4px;margin:16px 0">
          <p style="margin:0 0 6px;color:#1e3a8a;font-weight:600;font-size:13px">ℹ TEST MODE — Hostify pominięty</p>
          <p style="margin:0;color:#1e40af;font-size:13px;line-height:1.5">
            To rezerwacja w trybie testowym (klucz Stripe sk_test_…).
            Hostify NIE został wywołany — kalendarz Hostify pozostał wolny.
            Po przełączeniu na klucze live ten mail będzie dotyczył rzeczywistych rezerwacji.
          </p>
        </div>`;
    hostifyPanelText = `ℹ TEST MODE — Hostify pominięty (kalendarz wolny, sk_test_…).`;
  } else {
    // "failed"
    const errLine = p.hostifyError
      ? `<p style="margin:8px 0 0;color:#7f1d1d;font-size:12px;font-family:monospace;background:#fee2e2;padding:8px 10px;border-radius:4px;word-break:break-word">${escapeHtml(p.hostifyError.slice(0, 500))}</p>`
      : "";
    hostifyPanel = `
        <div style="background:#fee2e2;border-left:4px solid #dc2626;padding:14px 18px;border-radius:4px;margin:16px 0">
          <p style="margin:0 0 6px;color:#7f1d1d;font-weight:700;font-size:14px">⚠ HOSTIFY FAIL — UTWÓRZ REZERWACJĘ RĘCZNIE!</p>
          <p style="margin:0;color:#991b1b;font-size:13px;line-height:1.5">
            Stripe pobrał płatność, ale automatyczne utworzenie rezerwacji
            w Hostify się <strong>nie powiodło</strong>. Kalendarz Hostify
            pozostał <strong>WOLNY</strong> — istnieje ryzyko podwójnej
            rezerwacji tych dat. Wejdź w panel Hostify i utwórz rezerwację
            ręcznie z danych powyżej. Stripe zrobi retry webhooka kilka razy
            (może się udać), ale nie czekaj — sprawdź teraz.
          </p>
          ${errLine}
        </div>`;
    hostifyPanelText = `⚠ HOSTIFY FAIL — UTWÓRZ RĘCZNIE! Płatność OK w Stripe, ale rezerwacja Hostify NIE została utworzona. Kalendarz wolny — ryzyko double-booking.${p.hostifyError ? `\nBłąd: ${p.hostifyError.slice(0, 500)}` : ""}`;
  }

  // Sekcja voucher — pokazujemy tylko gdy klient zastosował kod.
  const voucherRow = p.voucherCode
    ? `
            <tr>
              <td style="padding:4px 0;color:#737373">Voucher</td>
              <td style="padding:4px 0;color:#262626;text-align:right">
                <span style="font-family:monospace;background:#f5f1ec;padding:2px 8px;border-radius:4px">${escapeHtml(p.voucherCode)}</span>${p.voucherDiscountPercent ? ` <span style="color:#9e8e7e;font-size:12px">(-${p.voucherDiscountPercent}%)</span>` : ""}
              </td>
            </tr>`
    : "";

  // Notatka klienta — pokazujemy tylko gdy klient coś napisał.
  const notesSection = p.customerNotes
    ? `
        <h2 style="font-family:'Cormorant Garamond',Georgia,serif;color:#4a4a4a;font-size:18px;margin:24px 0 8px;font-weight:400">Notatka klienta</h2>
        <div style="background:#fefce8;border-left:3px solid #ca8a04;padding:14px 18px;border-radius:4px;margin:8px 0 16px;font-size:13px;line-height:1.6;color:#525252;white-space:normal;word-wrap:break-word">
          ${escapeHtml(p.customerNotes).replace(/\r?\n/g, "<br>")}
        </div>`
    : "";

  // Banner "TEST MODE" pod nagłówkiem (różny od test bannera w mailu klienta).
  const testHeaderBanner = p.isTestMode
    ? `<div style="background:#fef3c7;border:1px solid #fbbf24;color:#92400e;padding:10px 14px;border-radius:6px;font-size:12px;text-align:center;margin-bottom:20px;font-weight:600">
        TEST MODE — to rezerwacja z testowych kluczy Stripe (sk_test_…). Realnego obciążenia karty nie było.
       </div>`
    : "";

  const html = `
    <!doctype html>
    <html lang="pl">
    <body style="margin:0;padding:0;background:#fafafa;font-family:Inter,Helvetica,sans-serif;color:#262626">
      <div style="max-width:600px;margin:0 auto;padding:24px 20px;background:#ffffff">
        ${testHeaderBanner}
        <h1 style="font-family:'Cormorant Garamond',Georgia,serif;color:#4a4a4a;font-size:24px;margin:0 0 8px;font-weight:400">
          Nowa rezerwacja
        </h1>
        <p style="line-height:1.6;color:#525252;margin:0 0 20px;font-size:14px">
          Klient zapłacił i otrzymał automatyczne potwierdzenie e-mail. Poniżej
          komplet danych do follow-upu (numer telefonu, notatka, voucher).
        </p>

        <h2 style="font-family:'Cormorant Garamond',Georgia,serif;color:#4a4a4a;font-size:18px;margin:20px 0 8px;font-weight:400">Klient</h2>
        <table style="width:100%;font-size:13px;color:#525252;border-collapse:collapse">
          <tr>
            <td style="padding:4px 12px 4px 0;width:140px;color:#737373">Imię i nazwisko</td>
            <td style="padding:4px 0;color:#262626;font-weight:500">${escapeHtml(p.customerName)}</td>
          </tr>
          <tr>
            <td style="padding:4px 12px 4px 0;color:#737373">E-mail</td>
            <td style="padding:4px 0">
              <a href="mailto:${escapeHtml(p.customerEmail)}" style="color:#9e8e7e;text-decoration:none">${escapeHtml(p.customerEmail)}</a>
            </td>
          </tr>
          <tr>
            <td style="padding:4px 12px 4px 0;color:#737373">Telefon</td>
            <td style="padding:4px 0">
              ${p.customerPhone ? `<a href="tel:${escapeHtml(p.customerPhone)}" style="color:#9e8e7e;text-decoration:none">${escapeHtml(p.customerPhone)}</a>` : `<span style="color:#a3a3a3">— brak —</span>`}
            </td>
          </tr>
        </table>

        <h2 style="font-family:'Cormorant Garamond',Georgia,serif;color:#4a4a4a;font-size:18px;margin:24px 0 8px;font-weight:400">Rezerwacja</h2>
        <div style="background:#f5f1ec;border-radius:8px;padding:16px 20px;margin:8px 0 16px">
          <table style="width:100%;font-size:13px;color:#525252;border-collapse:collapse">
            <tr>
              <td style="padding:4px 0;color:#737373">Numer</td>
              <td style="padding:4px 0;color:#262626;font-weight:600;text-align:right;font-family:monospace">${escapeHtml(p.bookingId)}</td>
            </tr>
            <tr>
              <td style="padding:4px 0;color:#737373">Apartament</td>
              <td style="padding:4px 0;color:#262626;font-weight:500;text-align:right">${escapeHtml(p.listingName)}</td>
            </tr>
            <tr>
              <td style="padding:4px 0;color:#737373">Zameldowanie</td>
              <td style="padding:4px 0;color:#262626;text-align:right;font-family:monospace">${escapeHtml(p.checkin)}</td>
            </tr>
            <tr>
              <td style="padding:4px 0;color:#737373">Wymeldowanie</td>
              <td style="padding:4px 0;color:#262626;text-align:right;font-family:monospace">${escapeHtml(p.checkout)}</td>
            </tr>
            <tr>
              <td style="padding:4px 0;color:#737373">Goście / noce</td>
              <td style="padding:4px 0;color:#262626;text-align:right">${p.guests} ${guestsLabel(p.guests)} / ${p.nights} ${nightsLabel(p.nights)}</td>
            </tr>
            ${p.earlyLate
              ? `<tr>
                   <td style="padding:4px 0;color:#737373">⚠ Godziny non-standard</td>
                   <td style="padding:4px 0;color:#dc6803;text-align:right;font-weight:500">
                     ${escapeHtml(p.earlyLate.actualCheckin)} → ${escapeHtml(p.earlyLate.actualCheckout)}
                   </td>
                 </tr>
                 ${p.earlyLate.earlyHours > 0
                   ? `<tr>
                       <td style="padding:4px 0;color:#737373">&nbsp;&nbsp;Wcześniejsze meldowanie</td>
                       <td style="padding:4px 0;color:#262626;text-align:right;font-size:12px">
                         ${p.earlyLate.earlyHours}h przed standard (+${p.earlyLate.earlyGr / 100} zł)
                       </td>
                     </tr>`
                   : ""}
                 ${p.earlyLate.lateHours > 0
                   ? `<tr>
                       <td style="padding:4px 0;color:#737373">&nbsp;&nbsp;Późniejsze wymeldowanie</td>
                       <td style="padding:4px 0;color:#262626;text-align:right;font-size:12px">
                         ${p.earlyLate.lateHours}h po standard (+${p.earlyLate.lateGr / 100} zł)
                       </td>
                     </tr>`
                   : ""}`
              : ""}
            ${voucherRow}
            <tr>
              <td style="padding:8px 0;color:#4a4a4a;font-weight:600;border-top:1px solid #e5e5e5">Zapłacono</td>
              <td style="padding:8px 0;color:#15803d;font-weight:600;text-align:right;font-size:16px;border-top:1px solid #e5e5e5">${p.total} ${escapeHtml(p.currency)}</td>
            </tr>
          </table>
        </div>

        ${notesSection}

        ${hostifyPanel}

        <!-- 3 buttony — Stripe (główny), Cockpit, Hostify -->
        <div style="text-align:center;margin:24px 0">
          <a href="${stripePaymentUrl}" style="display:inline-block;background:#9e8e7e;color:#ffffff;text-decoration:none;padding:10px 18px;font-size:13px;font-weight:500;border-radius:4px;margin:0 4px">
            Zobacz w Stripe
          </a>
          <a href="${cockpitUrl}" style="display:inline-block;background:#4a4a4a;color:#ffffff;text-decoration:none;padding:10px 18px;font-size:13px;font-weight:500;border-radius:4px;margin:0 4px">
            Otwórz cockpit
          </a>
          <a href="https://app.hostify.com/" style="display:inline-block;background:${p.hostifyStatus === "failed" ? "#dc2626" : "#737373"};color:#ffffff;text-decoration:none;padding:10px 18px;font-size:13px;font-weight:500;border-radius:4px;margin:0 4px">
            ${p.hostifyStatus === "failed" ? "Otwórz Hostify (PILNE!)" : "Otwórz Hostify"}
          </a>
        </div>

        <hr style="border:none;border-top:1px solid #e5e5e5;margin:24px 0" />
        <p style="font-size:11px;color:#a3a3a3;font-family:monospace;line-height:1.6;margin:0">
          PaymentIntent: ${escapeHtml(p.paymentIntentId)}<br>
          Booking ID: ${escapeHtml(p.bookingId)}
        </p>
      </div>
    </body>
    </html>
  `;

  const text = [
    p.isTestMode ? "[TEST MODE — testowe klucze Stripe, brak realnego obciążenia karty]" : "",
    "",
    "NOWA REZERWACJA",
    "Klient zapłacił i otrzymał automatyczne potwierdzenie e-mail.",
    "",
    "KLIENT:",
    `Imię i nazwisko: ${p.customerName}`,
    `E-mail:          ${p.customerEmail}`,
    `Telefon:         ${p.customerPhone || "— brak —"}`,
    "",
    "REZERWACJA:",
    `Numer:           ${p.bookingId}`,
    `Apartament:      ${p.listingName}`,
    `Zameldowanie:    ${p.checkin}`,
    `Wymeldowanie:    ${p.checkout}`,
    `Goście / noce:   ${p.guests} ${guestsLabel(p.guests)} / ${p.nights} ${nightsLabel(p.nights)}`,
    p.earlyLate
      ? `⚠ GODZINY NON-STANDARD: ${p.earlyLate.actualCheckin} → ${p.earlyLate.actualCheckout}` +
        (p.earlyLate.earlyHours > 0
          ? `\n  Wcześniejsze meldowanie: ${p.earlyLate.earlyHours}h przed standard (+${p.earlyLate.earlyGr / 100} zł)`
          : "") +
        (p.earlyLate.lateHours > 0
          ? `\n  Późniejsze wymeldowanie: ${p.earlyLate.lateHours}h po standard (+${p.earlyLate.lateGr / 100} zł)`
          : "")
      : "",
    p.voucherCode
      ? `Voucher:         ${p.voucherCode}${p.voucherDiscountPercent ? ` (-${p.voucherDiscountPercent}%)` : ""}`
      : "",
    `Zapłacono:       ${p.total} ${p.currency}`,
    "",
    p.customerNotes ? `NOTATKA KLIENTA:\n${p.customerNotes}\n` : "",
    hostifyPanelText,
    "",
    `Stripe:  ${stripePaymentUrl}`,
    ...(stripeSessionUrl ? [`Session: ${stripeSessionUrl}`] : []),
    `Cockpit: ${cockpitUrl}`,
    `Hostify: https://app.hostify.com/`,
    "",
    `PaymentIntent: ${p.paymentIntentId}`,
  ]
    .filter(Boolean)
    .join("\n");

  return sendMail({
    to: p.to,
    subject,
    html,
    text,
    replyTo: p.replyTo,
  });
}

// ── Zapytanie o ofertę indywidualną (formularz gościa) ────────────

export interface OfferRequestParams {
  /** Adres admina (kontakt@chillinlodz.pl) */
  adminTo: string;
  apartmentName: string;
  apartmentSlug: string;
  checkin: string;
  checkout: string;
  nights: number;
  guests: number;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  proposedPrice?: string | null;
  message?: string | null;
}

/**
 * Email do admina z pełnymi danymi zapytania gościa.
 * Reply-To = email gościa — admin klika Odpowiedz, pisze wprost do gościa.
 */
export async function sendOfferRequestAdminEmail(
  p: OfferRequestParams
): Promise<boolean> {
  const subject = `[Zapytanie o ofertę] ${p.apartmentName} — ${p.firstName} ${p.lastName}`;

  const row = (label: string, value: string) => `
    <tr>
      <td style="padding:4px 12px 4px 0;width:160px;color:#737373;font-size:13px;vertical-align:top">${label}</td>
      <td style="padding:4px 0;color:#262626;font-size:13px;font-weight:500">${value}</td>
    </tr>`;

  const nightsLabel = p.nights === 1 ? "noc" : p.nights < 5 ? "noce" : "nocy";
  const guestsLabel = p.guests === 1 ? "gość" : "gości";

  const proposedRow =
    p.proposedPrice
      ? row("Proponowana cena", `${escapeHtml(p.proposedPrice)} PLN / noc`)
      : "";
  const phoneRow =
    p.phone ? row("Telefon", escapeHtml(p.phone)) : "";
  const messageHtml = p.message
    ? `<h2 style="font-family:'Cormorant Garamond',Georgia,serif;color:#4a4a4a;font-size:18px;margin:24px 0 8px;font-weight:400">Wiadomość od gościa</h2>
       <div style="background:#f5f1ec;border-radius:8px;padding:16px 20px;font-size:13px;color:#262626;line-height:1.6;white-space:pre-wrap">${escapeHtml(p.message)}</div>`
    : "";

  const cockpitNewOfferUrl = `https://cockpit.chillinlodz.pl/chillin/oferty/nowa`;

  const html = `
    <!doctype html>
    <html lang="pl">
    <body style="margin:0;padding:0;background:#fafafa;font-family:Inter,Helvetica,sans-serif;color:#262626">
      <div style="max-width:600px;margin:0 auto;padding:24px 20px;background:#ffffff">
        <h1 style="font-family:'Cormorant Garamond',Georgia,serif;color:#4a4a4a;font-size:24px;margin:0 0 4px;font-weight:400">
          Nowe zapytanie o ofertę
        </h1>
        <p style="font-size:13px;color:#737373;margin:0 0 20px">
          Gość chce poznać ofertę indywidualną. Odpowiedz lub utwórz ofertę w cockpicie.
        </p>

        <h2 style="font-family:'Cormorant Garamond',Georgia,serif;color:#4a4a4a;font-size:18px;margin:20px 0 8px;font-weight:400">Apartament i termin</h2>
        <table style="width:100%;border-collapse:collapse">
          ${row("Apartament", escapeHtml(p.apartmentName))}
          ${row("Przyjazd", escapeHtml(p.checkin))}
          ${row("Wyjazd", escapeHtml(p.checkout))}
          ${row("Liczba nocy", `${p.nights} ${nightsLabel}`)}
          ${row("Goście", `${p.guests} ${guestsLabel}`)}
          ${proposedRow}
        </table>

        <h2 style="font-family:'Cormorant Garamond',Georgia,serif;color:#4a4a4a;font-size:18px;margin:24px 0 8px;font-weight:400">Dane gościa</h2>
        <table style="width:100%;border-collapse:collapse">
          ${row("Imię i nazwisko", `${escapeHtml(p.firstName)} ${escapeHtml(p.lastName)}`)}
          ${row("E-mail", `<a href="mailto:${escapeHtml(p.email)}" style="color:#9e8e7e;text-decoration:none">${escapeHtml(p.email)}</a>`)}
          ${phoneRow}
        </table>

        ${messageHtml}

        <div style="text-align:center;margin:28px 0 16px">
          <a href="mailto:${escapeHtml(p.email)}" style="display:inline-block;background:#9e8e7e;color:#ffffff;text-decoration:none;padding:11px 20px;font-size:13px;font-weight:600;border-radius:4px;margin:0 4px">
            Odpowiedz na ${escapeHtml(p.email)}
          </a>
          <a href="${cockpitNewOfferUrl}" style="display:inline-block;background:#4a4a4a;color:#ffffff;text-decoration:none;padding:11px 20px;font-size:13px;font-weight:600;border-radius:4px;margin:0 4px">
            Utwórz ofertę w cockpicie
          </a>
        </div>

        <hr style="border:none;border-top:1px solid #e5e5e5;margin:24px 0" />
        <p style="font-size:11px;color:#a3a3a3;line-height:1.6;margin:0">
          Zapytanie z chillinlodz.pl/apartamenty/${escapeHtml(p.apartmentSlug)}<br>
          Przesłano przez formularz „Zapytaj o ofertę indywidualną"
        </p>
      </div>
    </body>
    </html>
  `;

  const textProposed = p.proposedPrice ? `\nProponowana cena:  ${p.proposedPrice} PLN / noc` : "";
  const textPhone = p.phone ? `\nTelefon:           ${p.phone}` : "";
  const textMsg = p.message ? `\n\nWIADOMOŚĆ:\n${p.message}` : "";
  const text = [
    `NOWE ZAPYTANIE O OFERTĘ INDYWIDUALNĄ`,
    ``,
    `Apartament: ${p.apartmentName}`,
    `Przyjazd:   ${p.checkin}`,
    `Wyjazd:     ${p.checkout}`,
    `Noce:       ${p.nights} ${nightsLabel}`,
    `Goście:     ${p.guests} ${guestsLabel}`,
    textProposed,
    ``,
    `Gość: ${p.firstName} ${p.lastName}`,
    `Email: ${p.email}`,
    textPhone,
    textMsg,
    ``,
    `Cockpit: ${cockpitNewOfferUrl}`,
  ]
    .join("\n");

  return sendMail({
    to: p.adminTo,
    subject,
    html,
    text,
    replyTo: p.email,
  });
}

/**
 * Potwierdzenie dla gościa po wysłaniu zapytania o ofertę.
 */
export async function sendOfferRequestGuestEmail(
  p: Pick<OfferRequestParams, "email" | "firstName" | "apartmentName" | "checkin" | "checkout" | "guests">
): Promise<boolean> {
  const subject = `Twoje zapytanie o ofertę — ${p.apartmentName}`;

  const html = `
    <!doctype html>
    <html lang="pl">
    <body style="margin:0;padding:0;background:#fafafa;font-family:Inter,Helvetica,sans-serif;color:#262626">
      <div style="max-width:600px;margin:0 auto;padding:24px 20px;background:#ffffff">
        <h1 style="font-family:'Cormorant Garamond',Georgia,serif;color:#4a4a4a;font-size:26px;margin:0 0 8px;font-weight:400">
          Chill In Łódź
        </h1>
        <p style="font-size:13px;color:#9e8e7e;margin:0 0 24px">Oferty indywidualne</p>

        <p style="line-height:1.7;color:#262626;margin:0 0 16px">
          Cześć <strong>${escapeHtml(p.firstName)}</strong>,
        </p>
        <p style="line-height:1.7;color:#525252;margin:0 0 20px">
          Dziękujemy za zapytanie o ofertę indywidualną dla apartamentu
          <strong>${escapeHtml(p.apartmentName)}</strong>
          (${escapeHtml(p.checkin)} → ${escapeHtml(p.checkout)},
          ${p.guests} ${p.guests === 1 ? "gość" : "gości"}).
          Skontaktujemy się z Tobą wkrótce — zazwyczaj odpowiadamy w ciągu
          kilku godzin.
        </p>

        <div style="background:#f5f1ec;border-radius:8px;padding:16px 20px;margin:0 0 24px;font-size:13px;color:#525252;line-height:1.6">
          Masz pytania? Napisz do nas bezpośrednio:<br>
          <a href="mailto:kontakt@chillinlodz.pl" style="color:#9e8e7e;text-decoration:none;font-weight:600">
            kontakt@chillinlodz.pl
          </a>
        </div>

        <hr style="border:none;border-top:1px solid #e5e5e5;margin:24px 0" />
        <p style="font-size:11px;color:#a3a3a3;line-height:1.6;margin:0;text-align:center">
          Chill In Łódź · ul. Lorentza 4, 91-024 Łódź<br>
          <a href="https://chillinlodz.pl" style="color:#a3a3a3">chillinlodz.pl</a>
        </p>
      </div>
    </body>
    </html>
  `;

  const text = [
    `Cześć ${p.firstName},`,
    ``,
    `Dziękujemy za zapytanie o ofertę dla apartamentu ${p.apartmentName}`,
    `(${p.checkin} → ${p.checkout}, ${p.guests} ${p.guests === 1 ? "gość" : "gości"}).`,
    ``,
    `Odpowiemy wkrótce — zazwyczaj w ciągu kilku godzin.`,
    ``,
    `Kontakt: kontakt@chillinlodz.pl`,
    ``,
    `Chill In Łódź · ul. Lorentza 4, 91-024 Łódź`,
    `https://chillinlodz.pl`,
  ].join("\n");

  return sendMail({ to: p.email, subject, html, text });
}
