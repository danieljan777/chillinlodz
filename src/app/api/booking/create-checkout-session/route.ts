import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { getCurrentUser, hashPassword, setSessionCookie } from "../../../../lib/auth";
import { createWelcomeVoucherForUser, validateVoucher } from "../../../../lib/voucher";
import { sendWelcomeEmail } from "../../../../lib/email";
import { getDb, type UserRow } from "../../../../lib/db";
import {
  toStripeMetadata,
  calcNights,
  MetadataValidationError,
  type RawBookingMetadata,
} from "../../../../lib/stripe-metadata";
import { nextBookingId } from "../../../../lib/booking-id";
import { insertLegacyMeta } from "../../../../lib/bookings-legacy-meta";
import {
  validateEarlyLate,
  calculateExtras,
  EarlyLateValidationError,
} from "../../../../lib/early-late-checkin";
import { getListingBySlug, isAvailable } from "../../../../lib/hostify";

/**
 * Walidacja format email — identyczna jak w /api/auth/register dla spójności.
 */
const isValidEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

/**
 * Server-side pricing fetch z Hostify — używa DOKŁADNIE tego samego endpointu
 * co `/api/booking/price` (wrapper Hostify `/listings/price`).
 *
 * Zwraca breakdown w GROSZACH (zachowuje precyzję dla porównania):
 *   - accommodationGr — same noclegi (price.price)
 *   - cleaningFeeGr   — opłata sprzątanie (price.cleaning_fee)
 *   - nights          — liczba nocy (informacyjnie)
 *
 * Returns:
 *   - null   gdy Hostify zwraca success:false (termin niedostępny / błąd)
 *   - rzuca  gdy network error / server misconfiguration (caller łapie i 503)
 *
 * Używa `include_fees=1` żeby cleaning_fee było wyodrębnione w response.
 */
async function fetchHostifyPriceBreakdown(
  listingId: string,
  startDate: string,
  endDate: string,
  guests: number,
): Promise<{
  accommodationGr: number;
  cleaningFeeGr: number;
  nights: number;
} | null> {
  const apiKey = process.env.HOSTIFY_API_KEY;
  const apiUrl = process.env.HOSTIFY_API_URL || "https://api-rms.hostify.com";
  if (!apiKey) {
    throw new Error("HOSTIFY_API_KEY missing");
  }

  const url = new URL(`${apiUrl}/listings/price`);
  url.searchParams.set("listing_id", String(listingId));
  url.searchParams.set("start_date", startDate);
  url.searchParams.set("end_date", endDate);
  url.searchParams.set("guests", String(guests));
  url.searchParams.set("include_fees", "1");

  const res = await fetch(url.toString(), {
    headers: { "x-api-key": apiKey, Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`Hostify ${res.status} ${res.statusText}`);
  }
  const data = await res.json();
  // Hostify czasem zwraca 200 OK z success:false (np. "The period is not
  // available"). Traktujemy jako brak dostępności — caller zwróci 409.
  if (!data?.success || !data?.price) {
    return null;
  }

  return {
    accommodationGr: Math.round((data.price.price ?? 0) * 100),
    cleaningFeeGr: Math.round((data.price.cleaning_fee ?? 0) * 100),
    nights: data.price.nights ?? 0,
  };
}

/**
 * Request body — IDENTYCZNY jak w starym /api/booking/create-intent.
 * Frontend (CheckoutForm) wysyła ten sam payload do nowego endpointu —
 * minimum zmian w UI, maksymalna stabilność.
 */
interface CheckoutSessionRequestBody {
  listing_id: string;
  listing_name?: string;
  apartment_slug: string;
  checkin: string;
  checkout: string;
  guests: number;
  accommodation_price: number;
  cleaning_fee?: number;
  currency: string;
  voucher_code?: string | null;
  guest: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    notes?: string;
  };
  terms_accepted_at: string;
  invoice?: {
    invoiceRequested: boolean;
    invoiceType?: "private" | "company";
    invoiceCompanyName?: string;
    invoiceNip?: string;
    invoiceAddressLine1?: string;
    invoiceAddressLine2?: string;
    invoicePostalCode?: string;
    invoiceCity?: string;
    invoiceCountry?: string;
  };
  createAccount?: boolean;
  password?: string;
  earlyCheckinHours?: number;
  lateCheckoutHours?: number;
}

/**
 * POST /api/booking/create-checkout-session
 *
 * Migracja 2026-05-28: zastępuje /api/booking/create-intent.
 * Powód: BLIK nie jest wspierany w deferred PaymentIntent flow (potwierdzone
 * przez Stripe Support 2026-05-28). Embedded Checkout Sessions wspierają
 * BLIK + wallets (Apple Pay/Google Pay) out-of-the-box.
 *
 * Spec: /home/dj/Dokumenty/Claude/Projects/Płatności Stripe/docs/decisions/
 *       2026-05-28-migration-checkout-sessions.md
 *
 * Walidacja, voucher, account creation, early/late, Hostify re-check, override
 * STRIPE_LIVE_TEST_PRICE_PLN — wszystko BEZ ZMIAN vs create-intent. Jedyna
 * różnica: stripe.checkout.sessions.create() zamiast paymentIntents.create()
 * + line_items mapping.
 *
 * Returns: {
 *   clientSecret: string,  // dla <EmbeddedCheckoutProvider />
 *   sessionId: string,     // cs_xxx — admin email + cockpit
 *   bookingId: string,
 *   accountCreated: boolean,
 *   welcomeVoucher?: { code, percentage }
 * }
 */
export async function POST(req: NextRequest) {
  let body: CheckoutSessionRequestBody;
  try {
    body = (await req.json()) as CheckoutSessionRequestBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body" },
      { status: 400 },
    );
  }

  if (
    !body.listing_id ||
    !body.apartment_slug ||
    !body.checkin ||
    !body.checkout ||
    !body.guests ||
    typeof body.accommodation_price !== "number" ||
    body.accommodation_price <= 0 ||
    !body.currency ||
    !body.guest?.firstName ||
    !body.guest?.lastName ||
    !body.guest?.email ||
    !body.terms_accepted_at
  ) {
    return NextResponse.json(
      { error: "Missing or invalid required fields" },
      { status: 400 },
    );
  }

  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    return NextResponse.json(
      { error: "Server misconfiguration — missing STRIPE_SECRET_KEY" },
      { status: 500 },
    );
  }

  // `let` (nie const) — bo #52E override może te wartości nadpisać żeby
  // walidator `toStripeMetadata` (TOTAL_MISMATCH check) nie krzyczał.
  let accommodationGr = Math.round(body.accommodation_price * 100);
  let cleaningFeeGr = body.cleaning_fee
    ? Math.round(body.cleaning_fee * 100)
    : 0;

  // ════════════════════════════════════════════════════════════════
  // SECURITY: server-side walidacja ceny + dostępności + zgodności slug↔id
  // (FAZY 1+2+3, wprowadzone 2026-05-30)
  //
  // Atak który zamykamy:
  //   1. Klient w DevTools edytuje JS → wysyła accommodation_price=1 zamiast 600
  //      → kupuje weekend za 1 zł. FAZA 1 to wyłapuje.
  //   2. Klient wysyła cleaning_fee=0 → unika opłaty sprzątania. FAZA 1 to wyłapuje.
  //   3. Klient miesza apartment_slug taniego z listing_id drogiego → płaci
  //      tanio za drogi. FAZA 3 to wyłapuje.
  //   4. Race condition (2 osoby na te same daty) → double booking.
  //      FAZA 2 (server-side isAvailable re-check) to wyłapuje.
  //
  // Wszystkie czeki MUSZĄ pójść przed `stripe.checkout.sessions.create()` —
  // inaczej Stripe utworzy session a Hostify reservation poleci w webhooku
  // i mamy bałagan: pobrana płatność + nieprawidłowa rezerwacja.
  // ════════════════════════════════════════════════════════════════

  // ── FAZA 3a: slug whitelist + fetch apartment ────────────────────
  // getListingBySlug zwraca undefined dla slug spoza SLUG_TO_HOSTIFY_ID
  // (whitelist apartamentów aktywnych w portalu chillinlodz). Defensywnie
  // chroni przed manipulacją slug i przed legacy/usuniętymi apartamentami.
  let apartment: Awaited<ReturnType<typeof getListingBySlug>>;
  try {
    apartment = await getListingBySlug(body.apartment_slug);
  } catch (e) {
    console.error("[create-checkout-session] getListingBySlug failed:", e);
    return NextResponse.json(
      { error: "Błąd komunikacji z Hostify (apartament). Spróbuj ponownie." },
      { status: 503 },
    );
  }
  if (!apartment) {
    console.warn(
      `[create-checkout-session] INVALID_SLUG: apartament "${body.apartment_slug}" ` +
        `nie istnieje w SLUG_TO_HOSTIFY_ID (możliwy atak lub legacy URL)`,
    );
    return NextResponse.json(
      {
        error: `Apartament "${body.apartment_slug}" nie istnieje lub został usunięty.`,
        code: "INVALID_SLUG",
      },
      { status: 404 },
    );
  }

  // ── FAZA 3b: zgodność apartment_slug ↔ listing_id ────────────────
  // Wartość listing_id przychodzi też w body (z UI), ale klient mógł ją
  // sfałszować. Server-side comparujemy z faktycznym apartment.id z Hostify.
  if (String(apartment.id) !== String(body.listing_id)) {
    console.warn(
      `[create-checkout-session] SLUG_LISTING_MISMATCH: ` +
        `slug=${body.apartment_slug} → apartment.id=${apartment.id}, ` +
        `body.listing_id=${body.listing_id} (możliwy atak)`,
    );
    return NextResponse.json(
      {
        error: "Niezgodność identyfikatorów apartamentu. Odśwież stronę i spróbuj ponownie.",
        code: "SLUG_LISTING_MISMATCH",
      },
      { status: 400 },
    );
  }

  // ── FAZA 1: server-side pricing verification ─────────────────────
  // Wywołujemy DOKŁADNIE ten sam Hostify endpoint co `/api/booking/price`
  // używany przez UI (BookingWidget), porównujemy z body. Tolerancja 1 grosz
  // dla rounding edge cases (Hostify zwraca PLN z 2 miejscami po przecinku,
  // my zaokrąglamy do groszy).
  let serverPrice: {
    accommodationGr: number;
    cleaningFeeGr: number;
    nights: number;
  } | null = null;
  try {
    serverPrice = await fetchHostifyPriceBreakdown(
      body.listing_id,
      body.checkin,
      body.checkout,
      body.guests,
    );
  } catch (e) {
    console.error(
      "[create-checkout-session] Hostify /listings/price failed:",
      e,
    );
    return NextResponse.json(
      {
        error: "Nie udało się zweryfikować ceny. Spróbuj ponownie za chwilę.",
        code: "PRICE_FETCH_FAILED",
      },
      { status: 503 },
    );
  }
  if (!serverPrice) {
    return NextResponse.json(
      {
        error: "Termin niedostępny lub ceny nie można zweryfikować.",
        code: "PRICE_UNAVAILABLE",
      },
      { status: 409 },
    );
  }

  const TOLERANCE_GR = 1; // 1 grosz tolerancji rounding
  const accommodationDiff = Math.abs(
    serverPrice.accommodationGr - accommodationGr,
  );
  const cleaningDiff = Math.abs(serverPrice.cleaningFeeGr - cleaningFeeGr);

  if (accommodationDiff > TOLERANCE_GR || cleaningDiff > TOLERANCE_GR) {
    console.warn(
      `[create-checkout-session] PRICE_MISMATCH (możliwy atak): ` +
        `slug=${body.apartment_slug}, dates=${body.checkin}→${body.checkout}, guests=${body.guests} ` +
        `| accommodation client=${body.accommodation_price}, server=${serverPrice.accommodationGr / 100} (diff ${accommodationDiff} gr) ` +
        `| cleaning client=${body.cleaning_fee ?? 0}, server=${serverPrice.cleaningFeeGr / 100} (diff ${cleaningDiff} gr)`,
    );
    return NextResponse.json(
      {
        error:
          "Cena rezerwacji nie zgadza się z aktualną stawką. Odśwież stronę i spróbuj ponownie.",
        code: "PRICE_MISMATCH",
      },
      { status: 400 },
    );
  }

  // ── FAZA 2: availability re-check ────────────────────────────────
  // Defense in depth — frontend mógł być stale, ktoś inny mógł zarezerwować
  // te same daty w międzyczasie. Bez tego ryzyko double-booking.
  try {
    const isAvail = await isAvailable(
      String(apartment.id),
      body.checkin,
      body.checkout,
    );
    if (!isAvail) {
      console.warn(
        `[create-checkout-session] NOT_AVAILABLE (race condition lub stale frontend): ` +
          `slug=${body.apartment_slug}, dates=${body.checkin}→${body.checkout}`,
      );
      return NextResponse.json(
        {
          error:
            "Apartament niedostępny w tym terminie — ktoś inny zarezerwował przed chwilą. Odśwież i wybierz inny termin.",
          code: "NOT_AVAILABLE",
        },
        { status: 409 },
      );
    }
  } catch (e) {
    console.error(
      "[create-checkout-session] isAvailable check failed:",
      e,
    );
    return NextResponse.json(
      {
        error:
          "Tymczasowy problem z weryfikacją dostępności. Spróbuj ponownie za chwilę.",
        code: "AVAILABILITY_CHECK_FAILED",
      },
      { status: 503 },
    );
  }

  // ════════════════════════════════════════════════════════════════
  // Po tym punkcie WSZYSTKIE wartości są verified server-side.
  // Reszta logiki (account creation, voucher, early/late) operuje na
  // zaufanych danych.
  // ════════════════════════════════════════════════════════════════

  // ── Utworzenie konta (Sub-faza #11) — identycznie jak create-intent ──
  let createdUserId: number | undefined;
  let welcomeVoucherCode: string | undefined;
  let welcomeVoucherPercent: number | undefined;

  if (body.createAccount) {
    const passwordPlain = body.password || "";
    const emailLower = body.guest.email.trim().toLowerCase();

    if (!isValidEmail(emailLower)) {
      return NextResponse.json(
        { error: "Nieprawidłowy email — utworzenie konta wymaga prawidłowego adresu" },
        { status: 400 }
      );
    }
    if (passwordPlain.length < 8) {
      return NextResponse.json(
        { error: "Hasło musi mieć minimum 8 znaków" },
        { status: 400 }
      );
    }

    const db = getDb();
    const existing = db
      .prepare<[string], { id: number }>(
        "SELECT id FROM users WHERE email = ? COLLATE NOCASE"
      )
      .get(emailLower);

    if (existing) {
      return NextResponse.json(
        {
          error:
            "Konto z tym emailem już istnieje. Zaloguj się i kontynuuj rezerwację (voucher z konta zostanie automatycznie zastosowany).",
          code: "EMAIL_ALREADY_REGISTERED",
        },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(passwordPlain);
    const insertUserAndVoucher = db.transaction(() => {
      const result = db
        .prepare(
          `INSERT INTO users (email, password_hash, first_name, last_name, phone)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(
          emailLower,
          passwordHash,
          body.guest.firstName,
          body.guest.lastName,
          body.guest.phone?.trim() || null
        );

      const userRow = db
        .prepare<[number | bigint], UserRow>("SELECT * FROM users WHERE id = ?")
        .get(result.lastInsertRowid)!;

      const voucher = createWelcomeVoucherForUser(userRow.id);
      return { userRow, voucher };
    });

    const { userRow, voucher } = insertUserAndVoucher();
    createdUserId = userRow.id;
    welcomeVoucherCode = voucher.code;
    welcomeVoucherPercent = voucher.percentage;

    await setSessionCookie(userRow);

    sendWelcomeEmail({
      to: emailLower,
      firstName: body.guest.firstName,
      voucherCode: voucher.code,
      voucherPercentage: voucher.percentage,
    }).catch((e) =>
      console.error("[create-checkout-session] welcome email failed:", e)
    );

    console.log(
      `[create-checkout-session] new user created (id=${createdUserId}) with welcome voucher ${welcomeVoucherCode} (-${welcomeVoucherPercent}%)`
    );
  }

  // ── Walidacja vouchera (server-side) — identycznie jak create-intent ──
  let discountGr = 0;
  let voucherCode: string | undefined;
  let voucherPercent: number | undefined;
  let voucherUserId: number | undefined;

  if (createdUserId && welcomeVoucherCode && welcomeVoucherPercent) {
    if (body.voucher_code) {
      return NextResponse.json(
        {
          error:
            "Nie możesz jednocześnie utworzyć konta z welcome voucher i użyć innego voucher code. Wybierz jedno.",
        },
        { status: 400 }
      );
    }
    discountGr = Math.round((accommodationGr * welcomeVoucherPercent) / 100);
    voucherCode = welcomeVoucherCode;
    voucherPercent = welcomeVoucherPercent;
    voucherUserId = createdUserId;
    console.log(
      `[create-checkout-session] welcome voucher ${welcomeVoucherCode} auto-applied to current booking ` +
        `(-${welcomeVoucherPercent}% = -${discountGr / 100} PLN)`
    );
  } else if (body.voucher_code) {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json(
        { error: "Voucher wymaga zalogowania" },
        { status: 401 },
      );
    }
    const result = validateVoucher(
      body.voucher_code,
      user.id,
      body.accommodation_price,
    );
    if (!result.valid) {
      return NextResponse.json(
        { error: `Voucher nieprawidłowy: ${result.reason || "unknown"}` },
        { status: 400 },
      );
    }
    discountGr = Math.round((result.discountAmount ?? 0) * 100);
    voucherCode = result.voucher!.code;
    voucherPercent = result.percentage!;
    voucherUserId = user.id;
    console.log(
      `[create-checkout-session] voucher ${voucherCode} applied for user ${user.id}: ` +
        `${body.accommodation_price} → ${(accommodationGr + cleaningFeeGr - discountGr) / 100} PLN`,
    );
  }

  // ── Early/Late check-in — identycznie jak create-intent ────────────
  const earlyHours = body.earlyCheckinHours ?? 0;
  const lateHours = body.lateCheckoutHours ?? 0;
  const nights = calcNights(body.checkin, body.checkout);

  let extrasGr = 0;
  let earlyCheckinGr = 0;
  let lateCheckoutGr = 0;
  let actualCheckinTime: string | undefined;
  let actualCheckoutTime: string | undefined;
  // Pomocnicze do line items — bez nich nie zbudujemy ładnego opisu pozycji
  let apartmentMaxGuests: number | undefined;

  if (earlyHours > 0 || lateHours > 0) {
    try {
      validateEarlyLate(earlyHours, lateHours, nights);
    } catch (e) {
      if (e instanceof EarlyLateValidationError) {
        console.warn(
          `[create-checkout-session] early/late validation failed: [${e.code}] ${e.message}`
        );
        return NextResponse.json(
          { error: e.message, code: e.code },
          { status: 400 },
        );
      }
      throw e;
    }

    // apartment już pobrane wcześniej (FAZA 3a) — używamy go bez ponownego
    // fetcha. Defensywny non-null assertion bo wcześniejsze sprawdzenia
    // (linia ~155) gwarantują że apartment jest defined.
    apartmentMaxGuests = apartment.maxGuests;

    const extras = calculateExtras(earlyHours, lateHours, apartment.maxGuests);
    earlyCheckinGr = extras.earlyGr;
    lateCheckoutGr = extras.lateGr;
    extrasGr = extras.totalExtrasGr;
    actualCheckinTime = extras.actualTimes.checkin;
    actualCheckoutTime = extras.actualTimes.checkout;

    const prevNightStart = addDaysISO(body.checkin, -1);
    const nextNightEnd = addDaysISO(body.checkout, +1);
    try {
      if (earlyHours > 0) {
        const prevAvail = await isAvailable(
          apartment.id,
          prevNightStart,
          body.checkin,
        );
        if (!prevAvail) {
          return NextResponse.json(
            {
              error:
                "Wcześniejsze meldowanie niedostępne — poprzednia noc jest sprzedana. Wybierz standardowy check-in 16:00.",
              code: "EARLY_NOT_AVAILABLE",
            },
            { status: 409 },
          );
        }
      }
      if (lateHours > 0) {
        const nextAvail = await isAvailable(
          apartment.id,
          body.checkout,
          nextNightEnd,
        );
        if (!nextAvail) {
          return NextResponse.json(
            {
              error:
                "Późniejsze wymeldowanie niedostępne — następna noc jest sprzedana. Wybierz standardowy check-out 11:00.",
              code: "LATE_NOT_AVAILABLE",
            },
            { status: 409 },
          );
        }
      }
    } catch (e) {
      console.error("[create-checkout-session] Hostify availability re-check failed:", e);
      return NextResponse.json(
        {
          error:
            "Tymczasowy problem z weryfikacją dostępności. Spróbuj ponownie za chwilę.",
          code: "HOSTIFY_RECHECK_FAILED",
        },
        { status: 503 },
      );
    }

    console.log(
      `[create-checkout-session] early/late: ${earlyHours}h early + ${lateHours}h late, ` +
        `tier=${extras.tier}, extras=${extrasGr / 100} PLN, ` +
        `actual ${actualCheckinTime} → ${actualCheckoutTime}`,
    );
  }

  // ── #52E LIVE switch test override — identycznie jak create-intent ─
  let totalGr =
    accommodationGr + cleaningFeeGr - discountGr + extrasGr;
  const overrideRaw = process.env.STRIPE_LIVE_TEST_PRICE_PLN;
  if (overrideRaw) {
    const overridePln = Number(overrideRaw);
    if (Number.isFinite(overridePln) && overridePln >= 2 && overridePln < 100) {
      const overrideGr = Math.round(overridePln * 100);
      console.warn(
        `⚠️  [create-checkout-session] STRIPE_LIVE_TEST_PRICE_PLN override ACTIVE: ` +
          `real total ${totalGr / 100} PLN → CHARGED ${overridePln} PLN. ` +
          `USUŃ env po teście!`
      );
      totalGr = overrideGr;
      accommodationGr = overrideGr;
      cleaningFeeGr = 0;
      discountGr = 0;
      extrasGr = 0;
      earlyCheckinGr = 0;
      lateCheckoutGr = 0;
    } else {
      console.error(
        `[create-checkout-session] STRIPE_LIVE_TEST_PRICE_PLN=${overrideRaw} jest niepoprawne ` +
          `(wymagane: 2-99 PLN). Override IGNOROWANY, charging normal totalGr.`
      );
    }
  }

  const bookingId = nextBookingId();

  // ── Canonical metadata payload (schema v1.2) — identycznie ──────────
  const apartmentName = body.listing_name ?? `Apartament ${body.listing_id}`;
  const raw: RawBookingMetadata = {
    site: "chillinlodz.pl",
    bookingId,
    source: "website",
    apartmentId: String(body.listing_id),
    apartmentSlug: body.apartment_slug,
    apartmentName,
    checkin: body.checkin,
    checkout: body.checkout,
    nights,
    guests: body.guests,
    customerName: `${body.guest.firstName} ${body.guest.lastName}`.trim(),
    customerEmail: body.guest.email,
    customerPhone: body.guest.phone?.trim()
      ? normalizeToE164(body.guest.phone)
      : undefined,
    customerCountry: "PL",
    customerLanguage: "pl",
    customerNotes: body.guest.notes?.trim() || undefined,
    currency: "PLN",
    accommodationPriceGr: accommodationGr,
    cleaningFeeGr: cleaningFeeGr > 0 ? cleaningFeeGr : undefined,
    discountGr: discountGr > 0 ? discountGr : undefined,
    totalGr,
    voucherCode,
    voucherDiscountPercent: voucherPercent,
    invoiceRequested: body.invoice?.invoiceRequested ?? false,
    invoiceType: body.invoice?.invoiceRequested
      ? body.invoice?.invoiceType ?? "company"
      : undefined,
    invoiceCompanyName: body.invoice?.invoiceCompanyName,
    invoiceNip: body.invoice?.invoiceNip,
    invoiceAddressLine1: body.invoice?.invoiceAddressLine1,
    invoiceAddressLine2: body.invoice?.invoiceAddressLine2,
    invoicePostalCode: body.invoice?.invoicePostalCode,
    invoiceCity: body.invoice?.invoiceCity,
    invoiceCountry: body.invoice?.invoiceCountry,
    termsAcceptedAt: body.terms_accepted_at,
    earlyCheckinHours: earlyHours > 0 ? earlyHours : undefined,
    earlyCheckinGr: earlyCheckinGr > 0 ? earlyCheckinGr : undefined,
    lateCheckoutHours: lateHours > 0 ? lateHours : undefined,
    lateCheckoutGr: lateCheckoutGr > 0 ? lateCheckoutGr : undefined,
    actualCheckinTime,
    actualCheckoutTime,
  };

  let metadata: Record<string, string>;
  try {
    metadata = toStripeMetadata(raw);
  } catch (e) {
    if (e instanceof MetadataValidationError) {
      console.warn(
        `[create-checkout-session] metadata validation failed: [${e.code}] ${e.field}: ${e.message}`,
      );
      return NextResponse.json(
        { error: e.message, field: e.field, code: e.code },
        { status: 400 },
      );
    }
    throw e;
  }

  // ── Line items — mapowanie na format Stripe Checkout ──────────────
  // Discount aplikowany w `unit_amount` accommodation (Stripe NIE wspiera
  // ujemnych line_items; Stripe Coupon byłby overkill dla naszych voucherów).
  // Sanity: jeśli discountGr > accommodationGr (nie powinno się zdarzyć przy
  // normalnych voucherach 5-20%), guard wymusza min Stripe charge = 50 grosze.
  const accommodationAfterDiscount = Math.max(
    50,
    accommodationGr - discountGr,
  );

  const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [];

  // 1. Nocleg (zawsze pierwszy) — po voucherze.
  //    Description: daty + liczba gości, żeby klient widział breakdown
  //    również w Stripe UI (nie tylko w naszym sidebar).
  const nightsLabel = nights === 1 ? "noc" : nights < 5 ? "noce" : "nocy";
  const guestsLabel = body.guests === 1 ? "gość" : "gości";
  lineItems.push({
    price_data: {
      currency: "pln",
      product_data: {
        name:
          voucherCode && voucherPercent
            ? `${apartmentName} — ${nights} ${nightsLabel} (voucher -${voucherPercent}%)`
            : `${apartmentName} — ${nights} ${nightsLabel}`,
        description: `${body.checkin} → ${body.checkout} · ${body.guests} ${guestsLabel}`,
      },
      unit_amount: accommodationAfterDiscount,
    },
    quantity: 1,
  });

  // 2. Sprzątanie końcowe (jeśli > 0)
  if (cleaningFeeGr > 0) {
    lineItems.push({
      price_data: {
        currency: "pln",
        product_data: { name: "Sprzątanie końcowe" },
        unit_amount: cleaningFeeGr,
      },
      quantity: 1,
    });
  }

  // 3. Wcześniejsze meldowanie (jeśli > 0)
  //    Description z TIER pricing dla transparency (klient widzi 50zł/h lub 100zł/h).
  if (earlyCheckinGr > 0 && earlyHours > 0) {
    const tierLabel =
      apartmentMaxGuests && apartmentMaxGuests > 6 ? "100 zł/h" : "50 zł/h";
    lineItems.push({
      price_data: {
        currency: "pln",
        product_data: {
          name: `Wcześniejsze meldowanie (${earlyHours}h)`,
          description: `Check-in o ${actualCheckinTime ?? "?"} zamiast 16:00 · ${tierLabel}`,
        },
        unit_amount: earlyCheckinGr,
      },
      quantity: 1,
    });
  }

  // 4. Późniejsze wymeldowanie (jeśli > 0)
  if (lateCheckoutGr > 0 && lateHours > 0) {
    const tierLabel =
      apartmentMaxGuests && apartmentMaxGuests > 6 ? "100 zł/h" : "50 zł/h";
    lineItems.push({
      price_data: {
        currency: "pln",
        product_data: {
          name: `Późniejsze wymeldowanie (${lateHours}h)`,
          description: `Check-out o ${actualCheckoutTime ?? "?"} zamiast 11:00 · ${tierLabel}`,
        },
        unit_amount: lateCheckoutGr,
      },
      quantity: 1,
    });
  }

  // Sanity check: suma line items === totalGr
  // Defensive — gdyby line items rozjeżdżały się z totalGr, Stripe wystawi
  // klientowi inny rachunek niż nasz sidebar. Lepiej crash niż mismatch.
  const lineItemsTotalGr = lineItems.reduce(
    (acc, li) =>
      acc + (li.price_data?.unit_amount ?? 0) * (li.quantity ?? 1),
    0,
  );
  if (lineItemsTotalGr !== totalGr) {
    console.error(
      `[create-checkout-session] line items total mismatch: ` +
        `sum=${lineItemsTotalGr} vs totalGr=${totalGr} (booking ${bookingId})`,
    );
    return NextResponse.json(
      {
        error:
          "Wewnętrzny błąd kalkulacji ceny. Skontaktuj się z nami, podając kod " +
          bookingId,
      },
      { status: 500 },
    );
  }

  // ── Return URL z placeholder Stripe ────────────────────────────────
  // Stripe podstawia {CHECKOUT_SESSION_ID} (literally — uppercase) za prawdziwe cs_xxx.
  // Strona sukcesu używa session_id żeby zweryfikować payment_status przed
  // pokazaniem confirmation (przeciwko fake URL manipulation).
  const origin = req.headers.get("origin") || "https://chillinlodz.pl";
  const returnUrl =
    `${origin}/rezerwacja/sukces` +
    `?session_id={CHECKOUT_SESSION_ID}` +
    `&listing=${encodeURIComponent(body.apartment_slug)}`;

  const stripe = new Stripe(secretKey);

  try {
    // FAZA 3c (security 2026-05-30) — Stripe idempotency key.
    // Chroni przed:
    //   - Double-click "Zarezerwuj" w 0.5s → 2 sessions, 2 PI, możliwe 2 charge'y
    //   - Network retry (klient timeout, retry, server tworzy 2 sessions)
    // Stripe deduplikuje requests z tym samym idempotency key w okresie 24h
    // i zwraca tę samą session zamiast tworzyć nową. bookingId jest unikalny
    // per kliknięcie (z `nextBookingId()`), więc retry tej samej rezerwacji
    // = ten sam key = ta sama session.
    const idempotencyKey = `chillin-${bookingId}-create-session`;

    const session = await stripe.checkout.sessions.create({
      // ui_mode embedded — checkout zagnieżdżony w naszej stronie (nie redirect).
      // Wymaga return_url (NIE success_url/cancel_url jak w hosted mode).
      ui_mode: "embedded",
      mode: "payment",
      line_items: lineItems,

      // Explicit payment methods (NIE automatic_payment_methods) —
      // chcemy przewidywalność, nie pojawi się nagle Klarna/Affirm bez wiedzy.
      // Wallets (Apple Pay/Google Pay) są pod 'card' i włączają się automatycznie
      // gdy device/browser kompatybilny — nie wymagają osobnej konfiguracji.
      payment_method_types: ["card", "blik"],

      // Customer info — Stripe pre-fillsuje email w PaymentElement.
      customer_email: body.guest.email,

      // Lokalizacja UI Stripe (label, error messages, BLIK kod label, etc.)
      locale: "pl",

      // Metadata na poziomie Session — Stripe propaguje na PaymentIntent
      // automatycznie po sukcesie. Webhook checkout.session.completed
      // dostaje session.metadata, payment_intent.succeeded dostaje pi.metadata.
      metadata,

      // Duplikujemy metadata + opis na PaymentIntent (defensive — gdyby
      // Stripe kiedyś zmienił propagation behavior). Plus dodajemy
      // statement_descriptor + receipt_email które są tylko na PI level.
      payment_intent_data: {
        metadata,
        receipt_email: body.guest.email,
        description: `${apartmentName} (${body.checkin} → ${body.checkout})`,
        // Statement descriptor: klient widzi "LODZ* CHILLIN" na wyciągu.
        // Prefix "LODZ*" ustawiony w Stripe Dashboard → Settings → Public details.
        statement_descriptor_suffix: "CHILLIN",
      },

      // Return URL z placeholder Stripe (zostanie zamieniony na real cs_xxx).
      return_url: returnUrl,

      // Session TTL — 30 minut. Klient już ma wypełniony formularz, dłuższa
      // sesja niepotrzebna. Po expirze klient musi wypełnić formularz od nowa.
      expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
    }, {
      // FAZA 3c — Stripe idempotency key chroni przed double-click + retry.
      idempotencyKey,
    });

    if (!session.client_secret) {
      console.error(
        `[create-checkout-session] Stripe returned session without client_secret: ${session.id}`,
      );
      return NextResponse.json(
        { error: "Stripe nie zwrócił client_secret. Spróbuj ponownie." },
        { status: 502 },
      );
    }

    // Legacy audit (tylko jeśli voucher) — zapis PO Stripe success, żeby nie
    // utworzyć rekordu dla Session której nie udało się stworzyć.
    // UWAGA: insertLegacyMeta przyjmuje paymentIntentId, ale Session jeszcze
    // nie ma PI (PI jest tworzony przy faktycznej płatności). Używamy session.id
    // jako tymczasowy placeholder — webhook upsertEarlyLateMeta poprawi
    // właściwym PI ID po sukcesie. Schema bookings_legacy_meta przyjmuje string
    // więc cs_xxx też przejdzie (NOT NULL constraint OK).
    if (voucherCode && voucherUserId !== undefined) {
      try {
        insertLegacyMeta({
          bookingId,
          paymentIntentId: session.id,  // cs_xxx tymczasowo, webhook zaktualizuje
          voucherUserId,
          voucherCode,
          originalAccommodationGr: accommodationGr,
        });
      } catch (e) {
        console.error(
          `[create-checkout-session] legacy audit insert failed for ${bookingId}:`,
          e,
        );
      }
    }

    console.log(
      `[create-checkout-session] session created: ${session.id} ` +
        `booking=${bookingId} total=${totalGr / 100} PLN ` +
        `line_items=${lineItems.length}`,
    );

    return NextResponse.json({
      clientSecret: session.client_secret,
      sessionId: session.id,
      bookingId,
      accountCreated: createdUserId !== undefined,
      welcomeVoucher: welcomeVoucherCode
        ? { code: welcomeVoucherCode, percentage: welcomeVoucherPercent }
        : undefined,
    });
  } catch (e) {
    const msg = (e as Error).message;
    console.error("[stripe] create-checkout-session failed:", msg);
    return NextResponse.json(
      { error: `Stripe error: ${msg}` },
      { status: 502 },
    );
  }
}

/**
 * Normalizuje numer telefonu z formatu wolnego tekstu do E.164.
 * Akceptuje: "+48 501 234 567", "501-234-567", "48501234567", "+15551234567".
 * Zwraca format pasujący do regex E.164 (`^\+[1-9]\d{6,14}$`).
 */
function normalizeToE164(phone: string): string {
  const stripped = phone.replace(/[\s\-()]/g, "");
  if (stripped.startsWith("+")) return stripped;
  if (stripped.startsWith("48") && stripped.length === 11) return `+${stripped}`;
  return `+48${stripped}`;
}

/**
 * Helper — przesuwa datę YYYY-MM-DD o N dni (dodatnio / ujemnie).
 * Używane w server-side re-check Hostify availability dla sąsiednich nocy.
 */
function addDaysISO(dateStr: string, days: number): string {
  const d = new Date(dateStr + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
