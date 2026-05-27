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

/** Walidacja format email — identyczna jak w /api/auth/register dla spójności. */
const isValidEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

interface IntentRequestBody {
  listing_id: string;
  listing_name?: string;
  apartment_slug: string;                 // NEW — z URL /rezerwacja/{slug}
  checkin: string;
  checkout: string;
  guests: number;
  accommodation_price: number;            // NEW — PLN, frontend ma z /api/booking/price
  cleaning_fee?: number;                  // NEW — PLN, opcjonalne
  currency: string;                       // 'PLN'
  voucher_code?: string | null;
  guest: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    notes?: string;                       // mapuje na customerNotes (schema 1.1)
  };
  terms_accepted_at: string;              // NEW — ISO 8601 z 'Z'

  // ── Faktura VAT (Sub-faza 47G+47H #47) ─────────────────────────
  // Nested obiekt — zgodnie z konwencją chillinlodz (`guest:` też nested).
  // Wszystkie pola opcjonalne. Gdy `invoice.invoiceRequested=false`,
  // reszta pól pominięta i `toStripeMetadata` zapisuje invoiceRequested=false.
  invoice?: {
    invoiceRequested: boolean;
    invoiceType?: "private" | "company";
    invoiceCompanyName?: string;
    invoiceNip?: string;
    invoiceAddressLine1?: string;
    invoiceAddressLine2?: string;
    invoicePostalCode?: string;
    invoiceCity?: string;
    invoiceCountry?: string; // ISO 3166-1 alpha-2 uppercase, default 'PL'
  };

  // ── Utworzenie konta (Sub-faza #11) ─────────────────────────────
  // Gdy klient zaznaczy checkbox "Utwórz konto" w formularzu rezerwacji,
  // frontend wysyła `createAccount=true` + hasło. Backend:
  //   - sprawdza czy email już zarejestrowany (jeśli tak → 409)
  //   - tworzy user + welcome voucher w jednej transakcji
  //   - ustawia session cookie (klient natychmiast zalogowany)
  //   - wysyła welcome email z voucher code (fire-and-forget, jak register)
  // Gdy `createAccount=false`/undefined → zwykły guest checkout (bez konta).
  // Hasło NIE trafia do Stripe metadata — hash zostaje tylko w lokalnej DB.
  createAccount?: boolean;
  password?: string;

  // ── Early/Late check-in (Sub-faza Early/Late FAZA 4) ────────────
  // Optional — frontend wysyła gdy klient wybrał wcześniejsze meldowanie
  // lub późniejsze wymeldowanie w `EarlyLateCheckinPicker.tsx` (FAZA 5).
  // Walidacja: zakres 0-3, edge case 1-noc + 6h blocked, server-side re-check
  // Hostify availability (defense in depth — frontend mógł być stale).
  // Wartości undefined / 0 = standardowe godziny (check-in 16:00 / check-out 11:00).
  earlyCheckinHours?: number;             // 0-3
  lateCheckoutHours?: number;             // 0-3
}

/**
 * POST /api/booking/create-intent
 *
 * Creates a Stripe PaymentIntent with all booking metadata embedded
 * using canonical schema v1.1.
 * The webhook will later read that metadata to provision the
 * reservation in Hostify.
 *
 * Returns: { clientSecret: string, paymentIntentId: string, bookingId: string }
 */
export async function POST(req: NextRequest) {
  let body: IntentRequestBody;
  try {
    body = (await req.json()) as IntentRequestBody;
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

  // ── Utworzenie konta (Sub-faza #11) ───────────────────────────────
  // Klient zaznaczył checkbox "Utwórz konto" w formularzu rezerwacji.
  // Tworzymy user + welcome voucher PRZED Stripe PaymentIntent — żeby:
  //   1. Jak Stripe payment padnie, klient ma konto i może próbować
  //      ponownie (już zalogowany, dane wpisane).
  //   2. Voucher istnieje od razu — gdy klient odwiedzi /konto/vouchers
  //      po sukcesie, dostanie info od razu.
  //   3. Session cookie ustawiony przed Stripe → po sukcesie klient
  //      automatycznie zalogowany na stronie potwierdzenia.
  //
  // Hasło NIE trafia do Stripe metadata (bezpieczeństwo) — hash tylko
  // w lokalnej DB. Wzorzec identyczny jak `/api/auth/register`.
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

    // Hash + INSERT user + welcome voucher w jednej transakcji (atomicznie).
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

    // Ustaw session cookie — klient natychmiast zalogowany.
    await setSessionCookie(userRow);

    // Welcome email — fire-and-forget (wzorzec z /api/auth/register).
    // Failure NIE blokuje rezerwacji — voucher widoczny w /konto/vouchers
    // niezależnie od dostarczenia maila.
    sendWelcomeEmail({
      to: emailLower,
      firstName: body.guest.firstName,
      voucherCode: voucher.code,
      voucherPercentage: voucher.percentage,
    }).catch((e) =>
      console.error("[create-intent] welcome email failed:", e)
    );

    console.log(
      `[create-intent] new user created (id=${createdUserId}) with welcome voucher ${welcomeVoucherCode} (-${welcomeVoucherPercent}%)`
    );
  }

  // ── Walidacja vouchera (server-side, NIGDY nie ufamy klientowi) ─
  let discountGr = 0;
  let voucherCode: string | undefined;
  let voucherPercent: number | undefined;
  let voucherUserId: number | undefined;

  // ── Auto-apply welcome voucher (Wariant C/D, Sub-faza #11) ──────
  // Gdy klient utworzył konto w tym requestcie (createdUserId set),
  // automatycznie aplikujemy welcome voucher do BIEŻĄCEJ rezerwacji
  // (zamiast zostawiać na "następny pobyt"). Marketing message:
  // "Utwórz konto + odbierz -5% od razu".
  //
  // Konflikt z voucher_code: jeśli klient JEDNOCZEŚNIE wysłał voucher_code
  // (rzadkie ale możliwe), odrzucamy 400. Klient musi wybrać jeden voucher.
  // W praktyce niezalogowany nie ma jak wpisać voucher_code (validateVoucher
  // wymaga zalogowania), więc taki konflikt powstaje tylko gdy klient
  // żongluje state w UI.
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
    // Apply welcome voucher do accommodation only (zgodne z istniejącą
    // logiką validateVoucher — discount of accommodation, NOT total).
    discountGr = Math.round((accommodationGr * welcomeVoucherPercent) / 100);
    voucherCode = welcomeVoucherCode;
    voucherPercent = welcomeVoucherPercent;
    voucherUserId = createdUserId;
    console.log(
      `[create-intent] welcome voucher ${welcomeVoucherCode} auto-applied to current booking ` +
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
      `[create-intent] voucher ${voucherCode} applied for user ${user.id}: ` +
        `${body.accommodation_price} → ${(accommodationGr + cleaningFeeGr - discountGr) / 100} PLN`,
    );
  }

  // ── Early/Late check-in compute + walidacja (Sub-faza FAZA 4) ────
  // Walidacja zakresu godzin, edge case 1-noc + 6h+, server-side re-check
  // Hostify (defense in depth). Wynik: extrasGr + actualCheckinTime + actualCheckoutTime.
  const earlyHours = body.earlyCheckinHours ?? 0;
  const lateHours = body.lateCheckoutHours ?? 0;
  const nights = calcNights(body.checkin, body.checkout);

  let extrasGr = 0;
  let earlyCheckinGr = 0;
  let lateCheckoutGr = 0;
  let actualCheckinTime: string | undefined;
  let actualCheckoutTime: string | undefined;

  if (earlyHours > 0 || lateHours > 0) {
    // 1. Walidacja zakresu + edge case D12 (1-noc + 6h+ = blocked)
    try {
      validateEarlyLate(earlyHours, lateHours, nights);
    } catch (e) {
      if (e instanceof EarlyLateValidationError) {
        console.warn(
          `[create-intent] early/late validation failed: [${e.code}] ${e.message}`
        );
        return NextResponse.json(
          { error: e.message, code: e.code },
          { status: 400 },
        );
      }
      throw e;
    }

    // 2. Fetch apartament dla TIER pricing (maxGuests → A: 50zł/h vs B: 100zł/h)
    let apartment;
    try {
      apartment = await getListingBySlug(body.apartment_slug);
    } catch (e) {
      console.error("[create-intent] getListingBySlug failed:", e);
      return NextResponse.json(
        { error: "Błąd komunikacji z Hostify (apartament). Spróbuj ponownie." },
        { status: 503 },
      );
    }
    if (!apartment) {
      return NextResponse.json(
        { error: `Apartament "${body.apartment_slug}" nie istnieje` },
        { status: 404 },
      );
    }

    // 3. Compute extras (TIER A/B logic)
    const extras = calculateExtras(earlyHours, lateHours, apartment.maxGuests);
    earlyCheckinGr = extras.earlyGr;
    lateCheckoutGr = extras.lateGr;
    extrasGr = extras.totalExtrasGr;
    actualCheckinTime = extras.actualTimes.checkin;
    actualCheckoutTime = extras.actualTimes.checkout;

    // 4. Server-side re-check Hostify availability (defense in depth)
    //    Klient mógł mieć stale frontend / ktoś inny zabookował sąsiednią noc
    //    w międzyczasie. Sprawdzamy ponownie żeby uniknąć konfliktu housekeeping.
    //    Logika identyczna jak w /api/booking/check-early-late (FAZA 3):
    //    early > 0 wymaga że poprzednia noc jest WOLNA, late > 0 wymaga że następna jest WOLNA.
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
      console.error("[create-intent] Hostify availability re-check failed:", e);
      // Defensywnie: gdy Hostify pada, blokujemy żeby nie zrobić overbookingu
      // housekeeping. Klient widzi błąd zamiast paymentu który mógłby się
      // skończyć konfliktem.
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
      `[create-intent] early/late: ${earlyHours}h early + ${lateHours}h late, ` +
        `tier=${extras.tier}, extras=${extrasGr / 100} PLN, ` +
        `actual ${actualCheckinTime} → ${actualCheckoutTime}`,
    );
  }

  // ── #52 LIVE switch test override ─────────────────────────────────
  //
  // ENV `STRIPE_LIVE_TEST_PRICE_PLN` (np. "2") nadpisuje totalGr na podaną
  // kwotę W ZŁOTYCH. Używane RAZ przy switch TEST→LIVE żeby pierwszy real
  // payment Twoją kartą był mały (2 zł zamiast pełnej ceny apartamentu).
  //
  // **BEZPIECZEŃSTWO:**
  //   - Działa TYLKO gdy env explicit ustawione (brak env = normalny flow)
  //   - Stripe min charge PLN = 200 gr (2 zł) — mniej i tak odrzuci
  //   - Loguje WYRAŹNIE w stderr — łatwo zauważyć w monitoringu
  //   - Po teście USUWASZ env z .env.local + restart Passenger → koniec override
  //
  // **JAK UŻYĆ:**
  //   1. Na vh.pl edytuj .env.local, dodaj linię: STRIPE_LIVE_TEST_PRICE_PLN=2
  //   2. touch tmp/restart.txt (Passenger reload)
  //   3. Zrób TESTOWĄ rezerwację Twoją prawdziwą kartą (zapłaci 2 zł, NIE
  //      kwotę z Hostify)
  //   4. Po sukcesie zwrot przez Stripe Dashboard refund
  //   5. **USUŃ linię STRIPE_LIVE_TEST_PRICE_PLN= z .env.local**
  //   6. touch tmp/restart.txt znowu
  //   7. Od tego momentu real klienci płacą normalne ceny
  //
  // Po zakończeniu switch'a TEST→LIVE ten kod można zostawić — nieaktywny
  // bez env. Albo usunąć w cleanup'ie. Decyzja na potem.
  let totalGr =
    accommodationGr + cleaningFeeGr - discountGr + extrasGr;
  const overrideRaw = process.env.STRIPE_LIVE_TEST_PRICE_PLN;
  if (overrideRaw) {
    const overridePln = Number(overrideRaw);
    if (Number.isFinite(overridePln) && overridePln >= 2 && overridePln < 100) {
      const overrideGr = Math.round(overridePln * 100);
      console.warn(
        `⚠️  [create-intent] STRIPE_LIVE_TEST_PRICE_PLN override ACTIVE: ` +
          `real total ${totalGr / 100} PLN → CHARGED ${overridePln} PLN. ` +
          `USUŃ env po teście!`
      );
      // Override TOTAL + spójne pola żeby walidator `toStripeMetadata`
      // (TOTAL_MISMATCH check) zaakceptował metadata. Inaczej:
      //   "totalGr (200) ≠ accommodation + cleaning + cityTax - discount + extras (50000)"
      // Stosujemy najprostszy układ: cała kwota jako accommodation, reszta 0
      // (early/late extras też wyzerowane — 2 zł flat).
      totalGr = overrideGr;
      accommodationGr = overrideGr;
      cleaningFeeGr = 0;
      discountGr = 0;
      extrasGr = 0;
      earlyCheckinGr = 0;
      lateCheckoutGr = 0;
      // UWAGA: voucherCode + voucherPercent + earlyHours + lateHours zostają
      // w metadata — audit trail się zachowuje (klient wybrał early/late,
      // tylko CHARGE jest zoverridden do 2 zł).
    } else {
      console.error(
        `[create-intent] STRIPE_LIVE_TEST_PRICE_PLN=${overrideRaw} jest niepoprawne ` +
          `(wymagane: 2-99 PLN). Override IGNOROWANY, charging normal totalGr.`
      );
    }
  }

  const bookingId = nextBookingId();

  // ── Build canonical metadata payload (schema v1.1) ──────────────
  const raw: RawBookingMetadata = {
    site: "chillinlodz.pl",
    bookingId,
    source: "website",
    apartmentId: String(body.listing_id),
    apartmentSlug: body.apartment_slug,
    apartmentName: body.listing_name ?? `Apartament ${body.listing_id}`,
    checkin: body.checkin,
    checkout: body.checkout,
    nights,  // computed wcześniej w bloku early/late dla walidacji edge case D12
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
    // Faktura VAT — odzwierciedla wybór klienta z formularza (Sub-faza 47G #47).
    // Conditional walidacja w `toStripeMetadata`: gdy invoiceRequested=true,
    // wymaga invoiceType + addressLine1 + postalCode + city, dodatkowo
    // gdy type='company' wymaga companyName + nip (z NIP checksum dla PL).
    invoiceRequested: body.invoice?.invoiceRequested ?? false,
    // 47U: default 'company' gdy invoiceRequested=true ale brak invoiceType
    // w body (nowy klient po 47U deploy). Akceptujemy też 'private' z historic
    // body żeby nie zepsuć klientów z otwartą starą zakładką w trakcie deploy.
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

    // ── Early/Late check-in (canonical schema v1.2, sekcja 4.9) ─────
    // Wszystkie 6 pól optional — zero / undefined gdy klient nie wybrał extras.
    // Walidator `toStripeMetadata`:
    //   - Range check (0-3)
    //   - Sanity: hours == 0 ⇔ gr == 0
    //   - Edge case D12: 1-noc + 6h+ → block (już złapane wcześniej w validateEarlyLate)
    //   - totalGr formula z extras: total = acc + cleaning + cityTax - discount + earlyGr + lateGr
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
        `[create-intent] metadata validation failed: [${e.code}] ${e.field}: ${e.message}`,
      );
      return NextResponse.json(
        { error: e.message, field: e.field, code: e.code },
        { status: 400 },
      );
    }
    throw e;
  }

  const stripe = new Stripe(secretKey);

  try {
    const paymentIntent = await stripe.paymentIntents.create({
      amount: totalGr,
      currency: "pln",
      // automatic_payment_methods (przywrócone 2026-05-27 po próbie explicit BLIK):
      // Stripe sam decyduje co pokazać na bazie:
      //   - aktywnych metod w Dashboard (Settings → Payment methods)
      //   - currency PLN → polish methods (BLIK gdy account MCC OK)
      //   - geo IP klienta + capabilities account
      // BLIK pojawi się AUTOMATYCZNIE gdy Stripe Support ustawi business_profile.mcc=7011
      // dla konta (acct_1TWBwaBms03Oe2kS) — bez kolejnego deployu.
      automatic_payment_methods: { enabled: true },
      receipt_email: body.guest.email,
      description: `${raw.apartmentName} (${body.checkin} → ${body.checkout})`,
      // Statement descriptor: klient widzi "LODZ* CHILLIN" na wyciągu bankowym.
      // Prefix "LODZ*" ustawiony w Stripe Dashboard → Settings → Public details.
      // Suffix max 22 znaków łącznie z prefiksem, tylko ASCII.
      statement_descriptor_suffix: "CHILLIN",
      metadata,
    });

    // Legacy audit (tylko jeśli voucher) — zapis PO Stripe success, żeby nie
    // utworzyć rekordu dla PI którego nie udało się stworzyć.
    if (voucherCode && voucherUserId !== undefined) {
      try {
        insertLegacyMeta({
          bookingId,
          paymentIntentId: paymentIntent.id,
          voucherUserId,
          voucherCode,
          // accommodationGr to już pełna cena pre-discount (body.accommodation_price
          // jest subtotalem PRZED voucher — patrz validateVoucher i komentarze
          // w `bookings-legacy-meta.ts` przy `originalAccommodationGr`).
          originalAccommodationGr: accommodationGr,
        });
      } catch (e) {
        // Nie blokuj rezerwacji jeśli audit failuje — log + idziemy.
        console.error(
          `[create-intent] legacy audit insert failed for ${bookingId}:`,
          e,
        );
      }
    }

    return NextResponse.json({
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
      bookingId,
      // Sub-faza #11 — info dla frontend: czy konto się utworzyło + voucher.
      // Frontend pokazuje confirmation "Konto utworzone, voucher -X% dostępny
      // w panelu" po pomyślnej rezerwacji. Undefined gdy createAccount=false.
      accountCreated: createdUserId !== undefined,
      welcomeVoucher: welcomeVoucherCode
        ? { code: welcomeVoucherCode, percentage: welcomeVoucherPercent }
        : undefined,
    });
  } catch (e) {
    const msg = (e as Error).message;
    console.error("[stripe] create-intent failed:", msg);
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
 *
 * Jeśli wynik nie pasuje, walidator schematu rzuci INVALID_PHONE
 * w toStripeMetadata — klient dostanie 400 z dokładnym kodem błędu.
 */
function normalizeToE164(phone: string): string {
  const stripped = phone.replace(/[\s\-()]/g, "");
  if (stripped.startsWith("+")) return stripped;
  // Polski numer bez `+` to dokładnie 11 cyfr: "48" + 9 cyfr ("48501234567").
  // Dłuższe / krótsze ciągi z prefiksem "48" są niejednoznaczne — wpadają w
  // domyślną gałąź, walidator schematu zgłasza INVALID_PHONE z konkretnym kodem.
  if (stripped.startsWith("48") && stripped.length === 11) return `+${stripped}`;
  return `+48${stripped}`;
}

/**
 * Helper — przesuwa datę YYYY-MM-DD o N dni (dodatnio / ujemnie).
 * Używane w server-side re-check Hostify availability dla sąsiednich nocy.
 *
 * @example
 *   addDaysISO("2026-06-10", -1)  // → "2026-06-09" (poprzedni dzień)
 *   addDaysISO("2026-06-10", +1)  // → "2026-06-11" (następny dzień)
 */
function addDaysISO(dateStr: string, days: number): string {
  const d = new Date(dateStr + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
