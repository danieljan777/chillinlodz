import { NextRequest, NextResponse } from "next/server";
import {
  sendOfferRequestAdminEmail,
  sendOfferRequestGuestEmail,
} from "../../../lib/email";

/**
 * POST /api/offer-request
 *
 * Formularz "Zapytaj o ofertę indywidualną" — widoczny dla gościa
 * na stronie apartamentu.
 *
 * Nie zapisuje nic do bazy. Wysyła dwa maile:
 *   1. Do admina (ADMIN_EMAIL lub kontakt@chillinlodz.pl) — pełne dane gościa,
 *      Reply-To = email gościa, link do cockpitu.
 *   2. Do gościa — potwierdzenie przyjęcia zapytania.
 *
 * Body (JSON):
 *   {
 *     apartmentName: string,
 *     apartmentSlug: string,
 *     checkin: string,        // "YYYY-MM-DD"
 *     checkout: string,       // "YYYY-MM-DD"
 *     guests: number,
 *     firstName: string,
 *     lastName: string,
 *     email: string,
 *     phone?: string,
 *     proposedPrice?: string | null,
 *     message?: string | null,
 *     privacyAccepted: boolean,
 *   }
 */

const ADMIN_EMAIL =
  process.env.OFFER_REQUEST_ADMIN_EMAIL || "kontakt@chillinlodz.pl";

const isValidEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

const isValidDate = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

function calcNights(checkin: string, checkout: string): number {
  const d1 = new Date(checkin);
  const d2 = new Date(checkout);
  return Math.round((d2.getTime() - d1.getTime()) / 86_400_000);
}

interface OfferRequestBody {
  apartmentName?: string;
  apartmentSlug?: string;
  checkin?: string;
  checkout?: string;
  guests?: number;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  proposedPrice?: string | null;
  message?: string | null;
  privacyAccepted?: boolean;
}

export async function POST(req: NextRequest) {
  let body: OfferRequestBody;
  try {
    body = (await req.json()) as OfferRequestBody;
  } catch {
    return NextResponse.json({ error: "Nieprawidłowe dane." }, { status: 400 });
  }

  // ── Walidacja ────────────────────────────────────────────────────
  const apartmentName = body.apartmentName?.trim() || "";
  const apartmentSlug = body.apartmentSlug?.trim() || "";
  const checkin = body.checkin?.trim() || "";
  const checkout = body.checkout?.trim() || "";
  const guests = Number(body.guests) || 0;
  const firstName = body.firstName?.trim() || "";
  const lastName = body.lastName?.trim() || "";
  const email = body.email?.trim().toLowerCase() || "";
  const phone = body.phone?.trim() || undefined;
  const proposedPrice = body.proposedPrice?.trim() || null;
  const message = body.message?.trim() || null;
  const privacyAccepted = body.privacyAccepted === true;

  if (!apartmentName || !apartmentSlug) {
    return NextResponse.json(
      { error: "Brak danych apartamentu." },
      { status: 400 },
    );
  }
  if (!isValidDate(checkin)) {
    return NextResponse.json(
      { error: "Nieprawidłowa data przyjazdu." },
      { status: 400 },
    );
  }
  if (!isValidDate(checkout)) {
    return NextResponse.json(
      { error: "Nieprawidłowa data wyjazdu." },
      { status: 400 },
    );
  }
  const nights = calcNights(checkin, checkout);
  if (nights < 1) {
    return NextResponse.json(
      { error: "Data wyjazdu musi być po dacie przyjazdu." },
      { status: 400 },
    );
  }
  if (!Number.isInteger(guests) || guests < 1 || guests > 20) {
    return NextResponse.json(
      { error: "Nieprawidłowa liczba gości." },
      { status: 400 },
    );
  }
  if (!firstName) {
    return NextResponse.json({ error: "Podaj imię." }, { status: 400 });
  }
  if (!lastName) {
    return NextResponse.json({ error: "Podaj nazwisko." }, { status: 400 });
  }
  if (!isValidEmail(email)) {
    return NextResponse.json(
      { error: "Podaj prawidłowy adres e-mail." },
      { status: 400 },
    );
  }
  if (!privacyAccepted) {
    return NextResponse.json(
      { error: "Wymagana akceptacja polityki prywatności." },
      { status: 400 },
    );
  }

  // ── Sanitacja proponowanej ceny ──────────────────────────────────
  const sanitizedPrice =
    proposedPrice && /^\d+(\.\d{1,2})?$/.test(proposedPrice)
      ? proposedPrice
      : null;

  // ── Wysyłka emaili ───────────────────────────────────────────────
  const params = {
    adminTo: ADMIN_EMAIL,
    apartmentName,
    apartmentSlug,
    checkin,
    checkout,
    nights,
    guests,
    firstName,
    lastName,
    email,
    phone: phone || undefined,
    proposedPrice: sanitizedPrice,
    message,
  };

  const [adminOk, guestOk] = await Promise.allSettled([
    sendOfferRequestAdminEmail(params),
    sendOfferRequestGuestEmail(params),
  ]);

  const adminSent =
    adminOk.status === "fulfilled" ? adminOk.value : false;
  const guestSent =
    guestOk.status === "fulfilled" ? guestOk.value : false;

  if (!adminSent) {
    console.error(
      "[offer-request] Admin email failed:",
      adminOk.status === "rejected" ? adminOk.reason : "sendMail returned false",
    );
    return NextResponse.json(
      { error: "Wystąpił błąd podczas wysyłania wiadomości. Spróbuj ponownie lub napisz bezpośrednio na kontakt@chillinlodz.pl." },
      { status: 500 },
    );
  }

  if (!guestSent) {
    // Niekrytyczny — admin email dotarł, gość nie dostanie potwierdzenia.
    console.warn("[offer-request] Guest confirmation email failed");
  }

  console.log(
    `[offer-request] OK: ${email} → ${apartmentName} ${checkin}–${checkout} ${nights}n ${guests}p` +
      (sanitizedPrice ? ` prop=${sanitizedPrice}PLN` : ""),
  );

  return NextResponse.json({ ok: true });
}
