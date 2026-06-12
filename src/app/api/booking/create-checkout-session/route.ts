import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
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
import {
  getListingBySlug,
  isAvailable,
  getGroupAvailability,
} from "../../../../lib/hostify";
import {
  findGroupByLeadingId,
  unitsForGuests,
  studioLabel,
} from "../../../../lib/multi-unit";

/**
 * Walidacja format email — identyczna jak w /api/auth/register dla spójności.
 */
const isValidEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MIN_NIGHTS = 1;
const MAX_NIGHTS = 90;
const CHECKOUT_ATTEMPT_TTL_MS = 30 * 60 * 1000;

const trustedSiteUrl = () => {
  const raw = process.env.SITE_URL || "https://chillinlodz.pl";
  try {
    const url = new URL(raw);
    return `${url.protocol}//${url.host}`;
  } catch {
    return "https://chillinlodz.pl";
  }
};

function isRealIsoDate(s: string): boolean {
  if (!ISO_DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function validateBasicBookingInput(
  body: CheckoutSessionRequestBody,
): NextResponse | null {
  if (!isRealIsoDate(body.checkin) || !isRealIsoDate(body.checkout)) {
    return NextResponse.json(
      { error: "Daty muszą być w formacie YYYY-MM-DD.", code: "INVALID_DATE" },
      { status: 400 },
    );
  }

  const nights = calcNights(body.checkin, body.checkout);
  if (nights < MIN_NIGHTS || nights > MAX_NIGHTS) {
    return NextResponse.json(
      {
        error: `Długość pobytu musi wynosić od ${MIN_NIGHTS} do ${MAX_NIGHTS} nocy.`,
        code: "INVALID_STAY_LENGTH",
      },
      { status: 400 },
    );
  }

  if (!Number.isInteger(body.guests) || body.guests < 1) {
    return NextResponse.json(
      { error: "Liczba gości jest nieprawidłowa.", code: "INVALID_GUESTS" },
      { status: 400 },
    );
  }

  if (String(body.currency).toUpperCase() !== "PLN") {
    return NextResponse.json(
      { error: "Obsługiwana waluta rezerwacji to PLN.", code: "INVALID_CURRENCY" },
      { status: 400 },
    );
  }

  const cleaningFee = body.cleaning_fee ?? 0;
  if (
    !Number.isFinite(body.accommodation_price) ||
    body.accommodation_price <= 0 ||
    !Number.isFinite(cleaningFee) ||
    cleaningFee < 0
  ) {
    return NextResponse.json(
      { error: "Kwota rezerwacji jest nieprawidłowa.", code: "INVALID_PRICE" },
      { status: 400 },
    );
  }

  if (Number.isNaN(Date.parse(body.terms_accepted_at))) {
    return NextResponse.json(
      { error: "Brak prawidłowej daty akceptacji regulaminu.", code: "INVALID_TERMS_ACCEPTED_AT" },
      { status: 400 },
    );
  }

  return null;
}

interface CheckoutAttemptRow {
  booking_id: string;
  stripe_session_id: string | null;
  client_secret: string | null;
  status: "pending" | "ready" | "error";
  created_at: number;
}

function ensureCheckoutAttemptsTable() {
  getDb().exec(`
    CREATE TABLE IF NOT EXISTS checkout_attempts (
      attempt_key       TEXT PRIMARY KEY,
      booking_id        TEXT NOT NULL,
      stripe_session_id TEXT,
      client_secret     TEXT,
      status            TEXT NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending', 'ready', 'error')),
      error_msg         TEXT,
      created_at        INTEGER NOT NULL,
      updated_at        INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_checkout_attempts_created_at ON checkout_attempts(created_at);
    CREATE INDEX IF NOT EXISTS idx_checkout_attempts_status ON checkout_attempts(status);
  `);
}

function buildCheckoutAttemptKey(
  body: CheckoutSessionRequestBody,
  totalGr: number,
): string {
  const payload = {
    site: "chillinlodz.pl",
    listingId: String(body.listing_id),
    slug: body.apartment_slug,
    checkin: body.checkin,
    checkout: body.checkout,
    guests: body.guests,
    email: body.guest.email.trim().toLowerCase(),
    firstName: body.guest.firstName.trim(),
    lastName: body.guest.lastName.trim(),
    phone: body.guest.phone.trim().replace(/\s+/g, ""),
    voucherCode: body.voucher_code?.trim().toUpperCase() || null,
    createAccount: Boolean(body.createAccount),
    earlyCheckinHours: body.earlyCheckinHours ?? 0,
    lateCheckoutHours: body.lateCheckoutHours ?? 0,
    invoice: body.invoice ?? null,
    totalGr,
  };

  return createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex")
    .slice(0, 40);
}

function claimCheckoutAttempt(attemptKey: string):
  | { kind: "new"; bookingId: string }
  | { kind: "ready"; bookingId: string; sessionId: string; clientSecret: string }
  | { kind: "pending"; bookingId: string } {
  ensureCheckoutAttemptsTable();
  const db = getDb();
  const now = Date.now();
  const bookingId = nextBookingId();
  const insert = db
    .prepare(
      `INSERT OR IGNORE INTO checkout_attempts
        (attempt_key, booking_id, status, created_at, updated_at)
       VALUES (?, ?, 'pending', ?, ?)`,
    )
    .run(attemptKey, bookingId, now, now);

  if (insert.changes === 1) return { kind: "new", bookingId };

  const row = db
    .prepare<[string], CheckoutAttemptRow>(
      `SELECT booking_id, stripe_session_id, client_secret, status, created_at
       FROM checkout_attempts WHERE attempt_key = ?`,
    )
    .get(attemptKey);

  if (
    row?.status === "ready" &&
    row.stripe_session_id &&
    row.client_secret &&
    now - row.created_at < CHECKOUT_ATTEMPT_TTL_MS
  ) {
    return {
      kind: "ready",
      bookingId: row.booking_id,
      sessionId: row.stripe_session_id,
      clientSecret: row.client_secret,
    };
  }

  if (row?.status === "pending" && now - row.created_at < CHECKOUT_ATTEMPT_TTL_MS) {
    return { kind: "pending", bookingId: row.booking_id };
  }

  const freshBookingId = row?.status === "error" ? nextBookingId() : bookingId;
  db.prepare(
    `UPDATE checkout_attempts
     SET booking_id = ?, stripe_session_id = NULL, client_secret = NULL,
         status = 'pending', error_msg = NULL, created_at = ?, updated_at = ?
     WHERE attempt_key = ?`,
  ).run(freshBookingId, now, now, attemptKey);
  return { kind: "new", bookingId: freshBookingId };
}

function markCheckoutAttemptReady(
  attemptKey: string,
  sessionId: string,
  clientSecret: string,
) {
  getDb()
    .prepare(
      `UPDATE checkout_attempts
       SET stripe_session_id = ?, client_secret = ?, status = 'ready',
           error_msg = NULL, updated_at = ?
       WHERE attempt_key = ?`,
    )
    .run(sessionId, clientSecret, Date.now(), attemptKey);
}

function markCheckoutAttemptError(attemptKey: string, errorMsg: string) {
  getDb()
    .prepare(
      `UPDATE checkout_attempts
       SET status = 'error', error_msg = ?, updated_at = ?
       WHERE attempt_key = ?`,
    )
    .run(errorMsg.slice(0, 500), Date.now(), attemptKey);
}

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
 * Request body zgodny z checkoutowym formularzem rezerwacji.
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
  /** Multi-Unit: liczba studiów/jednostek (>1 ⇒ N rezerwacji). Domyślnie 1.
   *  Server i tak wylicza ją autorytatywnie z liczby gości. */
  quantity?: number;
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
 * Migracja 2026-05-28: zastępuje dawny PaymentIntent flow.
 * Powód: BLIK nie jest wspierany w deferred PaymentIntent flow (potwierdzone
 * przez Stripe Support 2026-05-28). Embedded Checkout Sessions wspierają
 * BLIK + wallets (Apple Pay/Google Pay) out-of-the-box.
 *
 * Spec: /home/dj/Dokumenty/Claude/Projects/Płatności Stripe/docs/decisions/
 *       2026-05-28-migration-checkout-sessions.md
 *
 * Walidacja, voucher, account creation, early/late, Hostify re-check, override
 * STRIPE_LIVE_TEST_PRICE_PLN — finalnie tworzy Stripe Checkout Session
 * przez stripe.checkout.sessions.create() + line_items mapping.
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

  const basicInputError = validateBasicBookingInput(body);
  if (basicInputError) return basicInputError;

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

  // ── Multi-Unit: detekcja grupy + liczba jednostek z liczby gości ──
  // quantity wyliczamy AUTORYTATYWNIE z liczby gości (nie ufamy wartości
  // z klienta) = ile studiów, by zmieścić gości przy ≤ pojemność/studio.
  const muGroup = findGroupByLeadingId(String(apartment.id));
  const isMultiUnit = !!muGroup;
  const unitCapacity = apartment.maxGuests;
  const quantity = isMultiUnit ? unitsForGuests(body.guests, unitCapacity) : 1;

  // Limit gości: single-listing = pojemność apartamentu. Multi-unit = liczba
  // wolnych jednostek × pojemność (egzekwowane w FAZIE 2 przez quantity ≤ wolne).
  if (!isMultiUnit && body.guests > apartment.maxGuests) {
    return NextResponse.json(
      {
        error: `Ten apartament przyjmuje maksymalnie ${apartment.maxGuests} gości.`,
        code: "GUESTS_EXCEED_CAPACITY",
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

  const nights = calcNights(body.checkin, body.checkout);
  if (serverPrice.nights !== nights) {
    console.warn(
      `[create-checkout-session] NIGHTS_MISMATCH: ` +
        `client dates=${body.checkin}→${body.checkout} calc=${nights}, Hostify=${serverPrice.nights}`,
    );
    return NextResponse.json(
      {
        error: "Hostify zwrócił inną długość pobytu niż wybrane daty. Odśwież stronę i spróbuj ponownie.",
        code: "NIGHTS_MISMATCH",
      },
      { status: 400 },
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
    if (isMultiUnit) {
      // Multi-Unit: policz wolne jednostki grupy; quantity musi się zmieścić.
      const { availableCount } = await getGroupAvailability(
        muGroup!,
        body.checkin,
        body.checkout,
      );
      if (quantity > availableCount) {
        console.warn(
          `[create-checkout-session] NOT_ENOUGH_UNITS: grupa=${muGroup!.id} ` +
            `potrzeba=${quantity} wolne=${availableCount} dates=${body.checkin}→${body.checkout}`,
        );
        return NextResponse.json(
          {
            error:
              availableCount === 0
                ? "Wszystkie studia są zajęte w tym terminie. Wybierz inny termin."
                : `W tym terminie wolne są tylko ${availableCount} ${studioLabel(availableCount)} — zmniejsz liczbę gości.`,
            code: "NOT_ENOUGH_UNITS",
            availableCount,
          },
          { status: 409 },
        );
      }
    } else {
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
    }
  } catch (e) {
    console.error("[create-checkout-session] availability check failed:", e);
    return NextResponse.json(
      {
        error:
          "Tymczasowy problem z weryfikacją dostępności. Spróbuj ponownie za chwilę.",
        code: "AVAILABILITY_CHECK_FAILED",
      },
      { status: 503 },
    );
  }

  // ── Multi-Unit: pomnóż cenę ×quantity PO weryfikacji per-unit ──────
  // FAZA 1 porównała cenę PER JEDNOSTKĘ z Hostify; teraz cena całkowita =
  // ×N studiów. accommodationGr/cleaningFeeGr stają się SUMĄ za N jednostek,
  // więc voucher, total i metadata operują na wartościach ×N spójnie.
  if (isMultiUnit && quantity > 1) {
    accommodationGr *= quantity;
    cleaningFeeGr *= quantity;
  }

  // ════════════════════════════════════════════════════════════════
  // Po tym punkcie WSZYSTKIE wartości są verified server-side.
  // Reszta logiki (account creation, voucher, early/late) operuje na
  // zaufanych danych.
  // ════════════════════════════════════════════════════════════════

  // ── Utworzenie konta (Sub-faza #11) ────────────────────────────────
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
    welcomeVoucherPercent = voucher.percentage ?? undefined;

    await setSessionCookie(userRow);

    sendWelcomeEmail({
      to: emailLower,
      firstName: body.guest.firstName,
      voucherCode: voucher.code,
      voucherPercentage: voucher.percentage ?? 5,
    }).catch((e) =>
      console.error("[create-checkout-session] welcome email failed:", e)
    );

    console.log(
      `[create-checkout-session] new user created (id=${createdUserId}) with welcome voucher ${welcomeVoucherCode} (-${welcomeVoucherPercent}%)`
    );
  }

  // ── Walidacja vouchera (server-side) ────────────────────────────────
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
      // Kwota w PLN dla walidatora (discountAmount zwracany w PLN)
      (accommodationGr * quantity) / 100,
    );
    if (!result.valid) {
      return NextResponse.json(
        { error: `Voucher nieprawidłowy: ${result.reason || "unknown"}` },
        { status: 400 },
      );
    }
    // discountAmount jest w PLN → konwertujemy do groszy
    discountGr = Math.round((result.discountAmount ?? 0) * 100);
    voucherCode = result.voucher!.code;
    // Dla fixed — voucherPercent = undefined (nie wysyłamy do metadanych)
    voucherPercent = result.type === "percentage" ? result.percentage : undefined;
    voucherUserId = user.id;
    console.log(
      `[create-checkout-session] voucher ${voucherCode} (${result.type}) applied for user ${user.id}: ` +
        `-${discountGr / 100} PLN, final=${(accommodationGr + cleaningFeeGr - discountGr) / 100} PLN`,
    );
  }

  // ── Early/Late check-in ─────────────────────────────────────────────
  // Multi-Unit (v1): early/late check-in niedostępny dla grup — wymuszamy 0.
  const earlyHours = isMultiUnit ? 0 : (body.earlyCheckinHours ?? 0);
  const lateHours = isMultiUnit ? 0 : (body.lateCheckoutHours ?? 0);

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

  // ── #52E LIVE switch test override ─────────────────────────────────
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

  const attemptKey = buildCheckoutAttemptKey(body, totalGr);
  const attempt = claimCheckoutAttempt(attemptKey);
  if (attempt.kind === "ready") {
    console.log(
      `[create-checkout-session] reused checkout attempt ${attemptKey} ` +
        `booking=${attempt.bookingId} session=${attempt.sessionId}`,
    );
    return NextResponse.json({
      clientSecret: attempt.clientSecret,
      sessionId: attempt.sessionId,
      bookingId: attempt.bookingId,
      accountCreated: false,
    });
  }
  if (attempt.kind === "pending") {
    return NextResponse.json(
      {
        error:
          "Płatność dla tej rezerwacji jest już przygotowywana. Odczekaj kilka sekund i spróbuj ponownie.",
        code: "CHECKOUT_ATTEMPT_PENDING",
        bookingId: attempt.bookingId,
      },
      { status: 409 },
    );
  }

  const bookingId = attempt.bookingId;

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
    quantity,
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
      markCheckoutAttemptError(attemptKey, e.message);
      return NextResponse.json(
        { error: e.message, field: e.field, code: e.code },
        { status: 400 },
      );
    }
    markCheckoutAttemptError(attemptKey, (e as Error).message);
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
        description: `${body.checkin} → ${body.checkout} · ${body.guests} ${guestsLabel}${quantity > 1 ? ` · ${quantity} studiów` : ""}`,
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
    const error =
      "Wewnętrzny błąd kalkulacji ceny. Skontaktuj się z nami, podając kod " +
      bookingId;
    markCheckoutAttemptError(attemptKey, error);
    return NextResponse.json(
      {
        error,
      },
      { status: 500 },
    );
  }

  // ── Return URL z placeholder Stripe ────────────────────────────────
  // Stripe podstawia {CHECKOUT_SESSION_ID} (literally — uppercase) za prawdziwe cs_xxx.
  // Strona sukcesu używa session_id żeby zweryfikować payment_status przed
  // pokazaniem confirmation (przeciwko fake URL manipulation).
  const origin = trustedSiteUrl();
  const returnUrl =
    `${origin}/rezerwacja/sukces` +
    `?session_id={CHECKOUT_SESSION_ID}` +
    `&listing=${encodeURIComponent(body.apartment_slug)}`;

  const stripe = new Stripe(secretKey);

  try {
    // FAZA 3c (security 2026-05-30) — deterministyczny Stripe idempotency key.
    // Chroni przed:
    //   - Double-click "Zarezerwuj" w 0.5s → 2 sessions, 2 PI, możliwe 2 charge'y
    //   - Network retry (klient timeout, retry, server tworzy 2 sessions)
    // Stripe deduplikuje requests z tym samym idempotency key w okresie 24h
    // i zwraca tę samą session zamiast tworzyć nową. Klucz jest oparty o hash
    // koszyka i danych gościa, a lokalna tabela checkout_attempts pilnuje
    // żeby ten sam payload dostał ten sam bookingId/client_secret.
    const idempotencyKey = `chillin-${attemptKey}-create-session`;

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
      const error = "Stripe nie zwrócił client_secret. Spróbuj ponownie.";
      markCheckoutAttemptError(attemptKey, error);
      return NextResponse.json(
        { error },
        { status: 502 },
      );
    }

    markCheckoutAttemptReady(attemptKey, session.id, session.client_secret);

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
    markCheckoutAttemptError(attemptKey, msg);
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
