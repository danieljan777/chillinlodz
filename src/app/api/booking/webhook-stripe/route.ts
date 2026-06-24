import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { markVoucherUsed } from "../../../../lib/voucher";
import {
  notifyNewBooking,
  notifyStripePayment,
  notifyEarlyLateCheckout,
  notifyServerError,
} from "../../../../lib/notifications/telegram";
import {
  sendBookingConfirmationEmail,
  sendBookingRefundedEmail,
  sendRefundAdminEmail,
  sendBookingCancelledEmail,
  sendCancellationAdminEmail,
  sendBookingAdminEmail,
} from "../../../../lib/email";
import {
  markEventReceived,
  markEventProcessed,
  hasProcessedSessionEventForBooking,
  claimBookingProcessing,
  setBookingHostifyId,
} from "../../../../lib/webhook-dedup";
import {
  fromStripeMetadata,
  type RawBookingMetadata,
} from "../../../../lib/stripe-metadata";
import { upsertEarlyLateMeta } from "../../../../lib/bookings-legacy-meta";
import {
  insertBooking,
  markBookingRefunded,
  updateBookingHostifyId,
} from "../../../../lib/bookings";
import {
  findGroupByLeadingId,
  distributeGuests,
  studioLabel,
} from "../../../../lib/multi-unit";
import { getGroupAvailability, setListingCalendarStatus } from "../../../../lib/hostify";
import { getOfferByToken, markOfferPaid } from "../../../../lib/offers";

/**
 * Identyfikator strony — musi być identyczny z `SITE_ID` w
 * /api/booking/create-checkout-session. Webhook akceptuje tylko płatności
 * stworzone z tej strony (sprawdza `metadata.site`).
 *
 * Zapobiega "wyciekowi" eventów między markami na tym samym koncie Stripe
 * (np. pietrynaapartments.pl używa tego samego konta).
 */
const SITE_ID = "chillinlodz.pl";

/**
 * POST /api/booking/webhook-stripe
 *
 * Stripe webhook endpoint. Configured in Stripe Dashboard:
 *   Developers → Webhooks → Add endpoint
 *   URL: https://chillinlodz.pl/api/booking/webhook-stripe
 *   Events:
 *     - checkout.session.completed       (PRIMARY, od migracji 2026-05-28)
 *     - payment_intent.succeeded         (LEGACY safety net + dedup z session.completed)
 *     - charge.refunded                  (refund flow — bez zmian)
 *
 * Od migracji 2026-05-28 (Embedded Checkout Sessions, ADR 2026-05-28-migration-checkout-sessions.md):
 * Nowe rezerwacje są tworzone przez Checkout Sessions, więc głównym handlerem jest
 * checkout.session.completed. payment_intent.succeeded zostawiamy jako safety net —
 * Stripe wysyła oba eventy, markEventReceived deduplikuje (pierwszy wygrywa, drugi
 * skipped). Reszta logiki (Hostify, voucher, email) identyczna w obu ścieżkach.
 *
 * IMPORTANT: this route reads the raw request body for signature verification.
 * In the App Router we use req.text() and pass the string straight to
 * stripe.webhooks.constructEvent.
 */
export async function POST(req: NextRequest) {
  const sig = req.headers.get("stripe-signature");
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const stripeKey = process.env.STRIPE_SECRET_KEY;

  if (!stripeKey) {
    console.error("[stripe-webhook] STRIPE_SECRET_KEY missing");
    return NextResponse.json(
      { error: "Server misconfiguration" },
      { status: 500 }
    );
  }
  if (!sig || !webhookSecret) {
    console.warn("[stripe-webhook] missing signature or webhook secret");
    return NextResponse.json(
      { error: "Missing stripe-signature header or STRIPE_WEBHOOK_SECRET" },
      { status: 400 }
    );
  }

  const stripe = new Stripe(stripeKey);
  const rawBody = await req.text();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, sig, webhookSecret);
  } catch (e) {
    console.error("[stripe-webhook] signature verification failed:", e);
    return NextResponse.json(
      { error: "Invalid signature" },
      { status: 400 }
    );
  }

  console.log(`[stripe-webhook] received: ${event.type} (${event.id})`);

  // ── Idempotencja (task #45) ──────────────────────────────────────
  // Stripe gwarantuje at-least-once delivery — ten sam event może przyjść
  // wiele razy (retry sieciowy, replay z Dashboardu, restart procesu).
  // markEventReceived robi atomowy INSERT OR IGNORE; jeśli event był już
  // pomyślnie przetworzony (status 'ok'/'skipped'), pomijamy bez powtarzania
  // pracy. Jeśli był nieukończony lub padł błędem ('received'/'error'),
  // procesujemy ponownie — Stripe retry powinien móc się dokończyć.
  const dedup = markEventReceived(event.id, event.type, event.data);
  if (dedup === "completed") {
    console.log(
      `[stripe-webhook] event ${event.id} already processed — skipping (deduplicated)`
    );
    return NextResponse.json({ received: true, deduplicated: true });
  }
  if (dedup === "retry") {
    console.log(
      `[stripe-webhook] event ${event.id} retry path (previous attempt failed or unfinished)`
    );
  }

  // ── NEW (migracja 2026-05-28) — checkout.session.completed ────────
  // Primary handler dla rezerwacji tworzonych przez Embedded Checkout Sessions.
  // Stripe wysyła ten event PRZED payment_intent.succeeded (zwykle), ale
  // gwarancji kolejności nie ma. markEventReceived dedup zapewnia że tylko
  // jeden z nich (pierwszy który dotrze) przetworzy rezerwację.
  //
  // session.metadata zawiera nasz canonical metadata (schema v1.2), session.payment_intent
  // referencuje utworzonego PI (string lub Stripe.PaymentIntent jeśli expanded).
  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;

    // Defensive: nie procesujemy jeśli session nie jest opłacona.
    // payment_status === 'paid' = klient zapłacił z sukcesem.
    // payment_status === 'unpaid' = session ukończona ale payment failed (rzadkie, BLIK timeout).
    // payment_status === 'no_payment_required' = mode='setup' (nas nie dotyczy).
    if (session.payment_status !== "paid") {
      console.log(
        `[stripe-webhook] checkout.session.completed ${session.id} ` +
          `payment_status=${session.payment_status} — skipping (not paid)`,
      );
      markEventProcessed(
        event.id,
        "skipped",
        `session payment_status: ${session.payment_status}`,
      );
      return NextResponse.json({
        received: true,
        skipped: `not paid: ${session.payment_status}`,
      });
    }

    // Parse canonical metadata z session.metadata (NIE z pi.metadata —
    // PI metadata jest duplikatem ale parser umie czytać oba).
    let meta: RawBookingMetadata;
    try {
      meta = fromStripeMetadata(
        (session.metadata ?? {}) as Record<string, string>,
      );
    } catch {
      console.warn(
        `[stripe-webhook] session ${session.id} metadata not parseable — skipping`,
      );
      markEventProcessed(event.id, "skipped", "metadata schema parse error");
      return NextResponse.json({ received: true, skipped: "bad_metadata" });
    }

    if (!meta.apartmentId || !meta.bookingId) {
      console.log(
        `[stripe-webhook] session ${session.id} has no apartmentId/bookingId metadata — skipping`,
      );
      markEventProcessed(event.id, "skipped", "no apartmentId/bookingId metadata");
      return NextResponse.json({ received: true, skipped: "no metadata" });
    }

    if (meta.site && meta.site !== SITE_ID) {
      console.log(
        `[stripe-webhook] session ${session.id} from site=${meta.site} — skipping (this webhook handles ${SITE_ID})`,
      );
      markEventProcessed(
        event.id,
        "skipped",
        `different brand: ${meta.site}`,
      );
      return NextResponse.json({
        received: true,
        skipped: "different brand",
        site: meta.site,
      });
    }

    // Oferta indywidualna — token (poza kanonicznym schematem metadata).
    const offerToken = (session.metadata?.offerToken as string) || null;

    // Extract payment_intent ID — może być string lub expanded object.
    // Embedded Checkout zawsze tworzy PI, więc to NIE powinno być null po payment_status=paid.
    const paymentIntentId =
      typeof session.payment_intent === "string"
        ? session.payment_intent
        : session.payment_intent?.id ?? session.id; // fallback do session.id jako ostatnia deska ratunku

    // Fake PaymentIntent-like object dla istniejących helperów które przyjmują pi.
    // Większość helperów używa tylko pi.id + pi.metadata — nic więcej.
    const pseudoPi = {
      id: paymentIntentId,
      metadata: session.metadata ?? {},
    } as Stripe.PaymentIntent;

    // ── Early/Late check-in audit ───────────────────────────────────
    if (
      meta.bookingId &&
      ((meta.earlyCheckinHours ?? 0) > 0 || (meta.lateCheckoutHours ?? 0) > 0)
    ) {
      try {
        upsertEarlyLateMeta({
          bookingId: meta.bookingId,
          paymentIntentId,
          earlyHours: meta.earlyCheckinHours ?? 0,
          lateHours: meta.lateCheckoutHours ?? 0,
          earlyGr: meta.earlyCheckinGr ?? 0,
          lateGr: meta.lateCheckoutGr ?? 0,
          actualCheckin: meta.actualCheckinTime ?? null,
          actualCheckout: meta.actualCheckoutTime ?? null,
        });
        console.log(
          `[stripe-webhook] early/late audit saved (via session): booking=${meta.bookingId} ` +
            `early=${meta.earlyCheckinHours ?? 0}h late=${meta.lateCheckoutHours ?? 0}h ` +
            `extras=${((meta.earlyCheckinGr ?? 0) + (meta.lateCheckoutGr ?? 0)) / 100} PLN`,
        );
      } catch (e) {
        console.error(
          `[stripe-webhook] upsertEarlyLateMeta failed for ${meta.bookingId} (session):`,
          e,
        );
      }
    }

    // TEST MODE GUARD — identycznie jak w pi.succeeded
    if (stripeKey.startsWith("sk_test_")) {
      // Cross-event dedup w TEST MODE — ten sam mechanizm co LIVE MODE.
      // Stripe wysyła zarówno checkout.session.completed jak i payment_intent.succeeded.
      // Bez tego guard'u, event który dotrze jako DRUGI wyśle duplikat emaili
      // (markEventReceived deduplikuje tylko po event.id, nie po bookingId).
      if (!claimBookingProcessing(meta.bookingId, event.id, event.type)) {
        console.log(
          `[stripe-webhook] TEST session ${session.id} — booking ${meta.bookingId} ` +
            `już obsłużony przez payment_intent.succeeded — cross-event dedup, skipping`,
        );
        markEventProcessed(
          event.id,
          "skipped",
          `booking already claimed (test): ${meta.bookingId}`,
        );
        return NextResponse.json({
          received: true,
          skipped: "booking_already_claimed_test",
        });
      }

      console.log(
        `[stripe-webhook] TEST MODE — skipping Hostify reservation for session ${session.id}`,
      );
      console.log(
        `[stripe-webhook]   would have created: booking=${meta.bookingId} ` +
          `apartment=${meta.apartmentId} ` +
          `dates=${meta.checkin}→${meta.checkout} guests=${meta.guests} ` +
          `name="${meta.customerName}" email=${meta.customerEmail} ` +
          `amount=${meta.totalGr / 100} ${meta.currency}` +
          (meta.voucherCode
            ? ` voucher=${meta.voucherCode}(-${meta.voucherDiscountPercent ?? "?"}%)`
            : ""),
      );

      // TEST MODE: zapis do lokalnej tabeli bookings (bez Hostify).
      // insertBooking jest INSERT OR IGNORE — idempotent przy retry.
      // Wymagane żeby rezerwacje testowe pojawiały się na /konto/rezerwacje.
      try {
        insertBooking({
          bookingId: meta.bookingId,
          customerEmail: meta.customerEmail,
          customerName: meta.customerName,
          customerPhone: meta.customerPhone,
          apartmentSlug: meta.apartmentSlug,
          apartmentName: meta.apartmentName,
          apartmentId: meta.apartmentId,
          checkin: typeof meta.checkin === "string" ? meta.checkin : (meta.checkin as Date).toISOString().slice(0, 10),
          checkout: typeof meta.checkout === "string" ? meta.checkout : (meta.checkout as Date).toISOString().slice(0, 10),
          nights: meta.nights,
          guests: meta.guests,
          totalGr: meta.totalGr,
          accommodationGr: meta.accommodationPriceGr,
          cleaningFeeGr: meta.cleaningFeeGr ?? 0,
          cityTaxGr: meta.cityTaxGr ?? 0,
          discountGr: meta.discountGr ?? 0,
          earlyHours: meta.earlyCheckinHours ?? 0,
          lateHours: meta.lateCheckoutHours ?? 0,
          earlyGr: meta.earlyCheckinGr ?? 0,
          lateGr: meta.lateCheckoutGr ?? 0,
          actualCheckin: meta.actualCheckinTime ?? null,
          actualCheckout: meta.actualCheckoutTime ?? null,
          voucherCode: meta.voucherCode,
          voucherDiscountPct: meta.voucherDiscountPercent,
          invoiceRequested: meta.invoiceRequested,
          stripeSessionId: session.id,
        });
        console.log(
          `[stripe-webhook] TEST: insertBooking OK for ${meta.bookingId}`,
        );
      } catch (e) {
        console.error(
          `[stripe-webhook] TEST: insertBooking failed for ${meta.bookingId}:`,
          e,
        );
      }

      if (meta.voucherCode) {
        try {
          markVoucherUsed(meta.voucherCode, paymentIntentId);
        } catch (e) {
          console.error(`[stripe-webhook] TEST: voucher mark failed:`, e);
        }
      }

      maybeMarkOfferPaid(offerToken, meta, session.id);

      sendBookingConfirmationEmailSafe(pseudoPi, meta, true);
      sendBookingAdminEmailSafe(pseudoPi, meta, {
        isTestMode: true,
        hostifyStatus: "skipped_test",
        sessionId: session.id,
      });

      markEventProcessed(event.id, "ok");
      return NextResponse.json({
        received: true,
        skipped: "test_mode",
        wouldHaveCreated: {
          bookingId: meta.bookingId,
          apartmentId: meta.apartmentId,
          checkin: meta.checkin,
          checkout: meta.checkout,
          guests: meta.guests,
          customerEmail: meta.customerEmail,
          amount: meta.totalGr / 100,
          currency: meta.currency,
          voucherCode: meta.voucherCode,
          sessionId: session.id,
        },
      });
    }

    // LIVE MODE

    // ── Atomowa blokada cross-event (race condition fix) ─────────────
    // Chroni przed sytuacją gdy checkout.session.completed i payment_intent.succeeded
    // docierają jednocześnie → oba workery Passengera weszłyby do createHostifyReservation.
    // INSERT OR IGNORE na PRIMARY KEY booking_id — tylko jeden INSERT wygrywa.
    // Drugi dostaje changes=0 → pomija Hostify i odpowiada 200 (Stripe nie retry'uje).
    if (!claimBookingProcessing(meta.bookingId, event.id, event.type)) {
      console.log(
        `[stripe-webhook] booking ${meta.bookingId} już zarezerwowany przez inny event ` +
          `(session ${session.id}) — cross-event race guard, skipping Hostify`,
      );
      markEventProcessed(
        event.id,
        "skipped",
        `booking already claimed: ${meta.bookingId}`,
      );
      return NextResponse.json({
        received: true,
        skipped: "booking_already_claimed",
        bookingId: meta.bookingId,
      });
    }

    // ── Zapis do lokalnej tabeli bookings ─────────────────────────────
    // INSERT OR IGNORE — idempotent przy Stripe retry.
    try {
      insertBooking({
        bookingId: meta.bookingId,
        customerEmail: meta.customerEmail,
        customerName: meta.customerName,
        customerPhone: meta.customerPhone,
        apartmentSlug: meta.apartmentSlug,
        apartmentName: meta.apartmentName,
        apartmentId: meta.apartmentId,
        checkin: typeof meta.checkin === "string" ? meta.checkin : (meta.checkin as Date).toISOString().slice(0, 10),
        checkout: typeof meta.checkout === "string" ? meta.checkout : (meta.checkout as Date).toISOString().slice(0, 10),
        nights: meta.nights,
        guests: meta.guests,
        totalGr: meta.totalGr,
        accommodationGr: meta.accommodationPriceGr,
        cleaningFeeGr: meta.cleaningFeeGr ?? 0,
        cityTaxGr: meta.cityTaxGr ?? 0,
        discountGr: meta.discountGr ?? 0,
        earlyHours: meta.earlyCheckinHours ?? 0,
        lateHours: meta.lateCheckoutHours ?? 0,
        earlyGr: meta.earlyCheckinGr ?? 0,
        lateGr: meta.lateCheckoutGr ?? 0,
        actualCheckin: meta.actualCheckinTime ?? null,
        actualCheckout: meta.actualCheckoutTime ?? null,
        voucherCode: meta.voucherCode,
        voucherDiscountPct: meta.voucherDiscountPercent,
        invoiceRequested: meta.invoiceRequested,
        stripeSessionId: session.id,
      });
    } catch (e) {
      console.error(`[stripe-webhook] insertBooking failed for ${meta.bookingId}:`, e);
      // Nie przerywamy — brak wpisu w bookings to nie powód do zwrócenia 500 do Stripe
    }

    // Oferta z ręczną blokadą terminu — zdejmij blokadę PRZED rezerwacją.
    await maybeUnblockOfferDates(offerToken, meta);

    let hostifyReservationId: string | number | null = null;
    try {
      hostifyReservationId = await createHostifyReservation(pseudoPi, meta);
      setBookingHostifyId(meta.bookingId, hostifyReservationId);
      updateBookingHostifyId(meta.bookingId, String(hostifyReservationId));
    } catch (e) {
      const msg = (e as Error).message;
      console.error(
        `[stripe-webhook] reservation creation failed for session ${session.id}:`,
        e,
      );

      // ── Telegram: alert o błędzie Hostify ─────────────────────────
      notifyServerError({
        location: `Stripe Webhook: checkout.session.completed → Hostify`,
        error: msg,
        stack: (e as Error).stack,
        extra: { sessionId: session.id, bookingId: meta.bookingId },
      }).catch(console.error);

      sendBookingAdminEmailSafe(pseudoPi, meta, {
        isTestMode: false,
        hostifyStatus: "failed",
        hostifyError: msg,
        sessionId: session.id,
      });

      markEventProcessed(event.id, "error", msg);
      return NextResponse.json(
        { error: "Reservation creation failed" },
        { status: 500 },
      );
    }

    if (meta.voucherCode) {
      try {
        markVoucherUsed(meta.voucherCode, paymentIntentId, meta.bookingId);
        console.log(
          `[stripe-webhook] voucher ${meta.voucherCode} marked as used (session ${session.id})`,
        );
      } catch (e) {
        console.error(
          `[stripe-webhook] failed to mark voucher ${meta.voucherCode} as used:`,
          e,
        );
      }
    }

    maybeMarkOfferPaid(offerToken, meta, session.id);

    sendBookingConfirmationEmailSafe(pseudoPi, meta, false);
    sendBookingAdminEmailSafe(pseudoPi, meta, {
      isTestMode: false,
      hostifyStatus: "ok",
      hostifyReservationId,
      sessionId: session.id,
    });

    // ── Telegram: powiadomienie o nowej rezerwacji ─────────────────
    notifyNewBooking({
      guestName: meta.customerName || "Nieznany gość",
      apartmentName: meta.apartmentName || "Nieznany apartament",
      checkIn: typeof meta.checkin === "string" ? meta.checkin : "",
      checkOut: typeof meta.checkout === "string" ? meta.checkout : "",
      nights: (() => {
        const ci = typeof meta.checkin === "string" ? meta.checkin : "";
        const co = typeof meta.checkout === "string" ? meta.checkout : "";
        return ci && co
          ? Math.max(0, Math.round((new Date(co + "T00:00:00").getTime() - new Date(ci + "T00:00:00").getTime()) / (24 * 60 * 60 * 1000)))
          : 0;
      })(),
      totalPrice: meta.totalGr / 100,
      bookingSource: meta.site || "chillinlodz.pl",
      bookingId: meta.bookingId,
    }).catch(console.error);

    // ── Telegram: early/late extras ────────────────────────────────
    if ((meta.earlyCheckinHours ?? 0) > 0 || (meta.lateCheckoutHours ?? 0) > 0) {
      if ((meta.earlyCheckinHours ?? 0) > 0) {
        notifyEarlyLateCheckout({
          guestName: meta.customerName || "Nieznany gość",
          apartmentName: meta.apartmentName || "Nieznany apartament",
          type: "early_checkin",
          requestedTime: meta.actualCheckinTime ?? "—",
          hours: meta.earlyCheckinHours ?? 0,
          price: (meta.earlyCheckinGr ?? 0) / 100,
          bookingId: meta.bookingId,
        }).catch(console.error);
      }
      if ((meta.lateCheckoutHours ?? 0) > 0) {
        notifyEarlyLateCheckout({
          guestName: meta.customerName || "Nieznany gość",
          apartmentName: meta.apartmentName || "Nieznany apartament",
          type: "late_checkout",
          requestedTime: meta.actualCheckoutTime ?? "—",
          hours: meta.lateCheckoutHours ?? 0,
          price: (meta.lateCheckoutGr ?? 0) / 100,
          bookingId: meta.bookingId,
        }).catch(console.error);
      }
    }

    markEventProcessed(event.id, "ok");
    return NextResponse.json({ received: true, sessionId: session.id });
  }

  // ── LEGACY (zachowane jako safety net po migracji 2026-05-28) ──────
  // payment_intent.succeeded — Stripe wysyła ten event RAZEM z checkout.session.completed.
  // markEventReceived dedup zapewnia że tylko pierwszy event (zwykle session.completed)
  // tworzy rezerwację, drugi (pi.succeeded) jest skipped.
  // Zostawiamy ten handler dla:
  //   1. Safety net: jeśli session.completed kiedyś nie dotrze (Stripe outage),
  //      pi.succeeded może uratować sytuację
  //   2. Backward compat: jeśli przed migracją powstały PaymentIntenty bez Session
  //      (zaakceptowane ale jeszcze nie zapłacone), ich późne webhook też zadziała
  if (event.type === "payment_intent.succeeded") {
    const pi = event.data.object as Stripe.PaymentIntent;

    // Parse canonical metadata (schema v1.2). Tolerancyjny parser zwraca
    // RawBookingMetadata z brakującymi polami jako undefined — nie crashuje.
    let meta: RawBookingMetadata;
    try {
      meta = fromStripeMetadata(pi.metadata as Record<string, string>);
    } catch {
      console.warn(
        `[stripe-webhook] PI ${pi.id} metadata not parseable — skipping`,
      );
      markEventProcessed(event.id, "skipped", "metadata schema parse error");
      return NextResponse.json({ received: true, skipped: "bad_metadata" });
    }

    // Test events z Dashboard "Send test events" lub PaymentIntents stworzone
    // poza naszym flow nie mają apartmentId/bookingId — pomijamy graceful.
    if (!meta.apartmentId || !meta.bookingId) {
      console.log(
        `[stripe-webhook] PI ${pi.id} has no apartmentId/bookingId metadata — skipping (likely test/dashboard event)`,
      );
      markEventProcessed(event.id, "skipped", "no apartmentId/bookingId metadata");
      return NextResponse.json({ received: true, skipped: "no metadata" });
    }

    // Multi-brand guard — to samo konto Stripe obsługuje Pietrynę.
    if (meta.site && meta.site !== SITE_ID) {
      console.log(
        `[stripe-webhook] PI ${pi.id} from site=${meta.site} — skipping (this webhook handles ${SITE_ID})`,
      );
      markEventProcessed(
        event.id,
        "skipped",
        `different brand: ${meta.site}`,
      );
      return NextResponse.json({
        received: true,
        skipped: "different brand",
        site: meta.site,
      });
    }

    // Oferta indywidualna — token (poza kanonicznym schematem metadata).
    const offerToken = (pi.metadata?.offerToken as string) || null;

    // ── Cross-event dedup (migracja 2026-05-28 Embedded Checkout) ─────
    // Stripe wysyła checkout.session.completed I payment_intent.succeeded dla
    // każdej udanej rezerwacji. Bez tego guardu klient + admin dostają DWA emaile
    // (jeden z każdego eventu) i Hostify dostaje DWA POST /reservations →
    // duplicate booking.
    //
    // markEventReceived deduplikuje tylko po event.id (różne dla obu eventów),
    // więc tutaj dodajemy dedup po bookingId: jeśli session.completed dla tego
    // bookingId ma już status='ok' w webhook_events → pi.succeeded jest skip.
    //
    // Safety net path zachowany: gdy session.completed NIE dotarł (Stripe outage,
    // bug po stronie Stripe), ten warunek false → pi.succeeded zadziała normalnie.
    if (hasProcessedSessionEventForBooking(meta.bookingId)) {
      console.log(
        `[stripe-webhook] PI ${pi.id} skipped — booking ${meta.bookingId} ` +
          `już obsłużony przez checkout.session.completed (cross-event dedup)`,
      );
      markEventProcessed(
        event.id,
        "skipped",
        `duplicate of checkout.session.completed for ${meta.bookingId}`,
      );
      return NextResponse.json({
        received: true,
        skipped: "duplicate_of_session_completed",
        bookingId: meta.bookingId,
      });
    }

    // ── Early/Late check-in audit (FAZA 7, feature 2026-05-27) ──────
    // Zapisujemy 6 pól z Stripe metadata (v1.2) do bookings_legacy_meta
    // dla cockpit display + refund logic. UPSERT — bezpieczny w obecności
    // Stripe retry (idempotent) i dla rezerwacji z voucherem (które już mają
    // rekord z create-checkout-session — wtedy UPDATE existing fields).
    //
    // Robimy PRZED ciężkimi operacjami (Hostify create, email) bo jest tani
    // (single SQL upsert) i wartość audyt ma niezależnie od czy reszta flow
    // pójdzie OK.
    if (
      meta.bookingId &&
      ((meta.earlyCheckinHours ?? 0) > 0 || (meta.lateCheckoutHours ?? 0) > 0)
    ) {
      try {
        upsertEarlyLateMeta({
          bookingId: meta.bookingId,
          paymentIntentId: pi.id,
          earlyHours: meta.earlyCheckinHours ?? 0,
          lateHours: meta.lateCheckoutHours ?? 0,
          earlyGr: meta.earlyCheckinGr ?? 0,
          lateGr: meta.lateCheckoutGr ?? 0,
          actualCheckin: meta.actualCheckinTime ?? null,
          actualCheckout: meta.actualCheckoutTime ?? null,
        });
        console.log(
          `[stripe-webhook] early/late audit saved: booking=${meta.bookingId} ` +
            `early=${meta.earlyCheckinHours ?? 0}h late=${meta.lateCheckoutHours ?? 0}h ` +
            `extras=${((meta.earlyCheckinGr ?? 0) + (meta.lateCheckoutGr ?? 0)) / 100} PLN ` +
            `actual ${meta.actualCheckinTime ?? "16:00"} → ${meta.actualCheckoutTime ?? "11:00"}`,
        );
      } catch (e) {
        // NIE blokuj webhook'a — audit fail jest tolerowany, ważne że Stripe payment OK.
        console.error(
          `[stripe-webhook] upsertEarlyLateMeta failed for ${meta.bookingId}:`,
          e,
        );
      }
    }

    // TEST MODE GUARD — Hostify ma jedną bazę produkcyjną, więc każda rezerwacja
    // jest "prawdziwa". Gdy używamy testowych kluczy Stripe (sk_test_…), nie
    // chcemy tworzyć rzeczywistych rezerwacji. Logujemy co BY zostało utworzone
    // i odpowiadamy 200, żeby Stripe nie retry'ował. Po przełączeniu kluczy na
    // sk_live_… ten guard automatycznie się wyłączy.
    if (stripeKey.startsWith("sk_test_")) {
      // Cross-event dedup w TEST MODE — symetrycznie do checkout.session.completed.
      // Gdy payment_intent.succeeded dotrze PRZED session.completed, musi zarezerwować
      // booking atomowo; gdy session.completed dotrze PRZED nami, blokujemy tutaj.
      // hasProcessedSessionEventForBooking() powyżej łapie odwrotną kolejność (session
      // zakończone → my skipped), ale jeśli oba nadejdą prawie jednocześnie, ten guard
      // dopiero finalizuje ochronę przez claimBookingProcessing.
      if (!claimBookingProcessing(meta.bookingId, event.id, event.type)) {
        console.log(
          `[stripe-webhook] TEST PI ${pi.id} — booking ${meta.bookingId} ` +
            `już obsłużony przez checkout.session.completed — cross-event dedup, skipping`,
        );
        markEventProcessed(
          event.id,
          "skipped",
          `booking already claimed (test): ${meta.bookingId}`,
        );
        return NextResponse.json({
          received: true,
          skipped: "booking_already_claimed_test",
        });
      }

      console.log(
        `[stripe-webhook] TEST MODE — skipping Hostify reservation for PI ${pi.id}`,
      );
      console.log(
        `[stripe-webhook]   would have created: booking=${meta.bookingId} ` +
          `apartment=${meta.apartmentId} ` +
          `dates=${meta.checkin}→${meta.checkout} guests=${meta.guests} ` +
          `name="${meta.customerName}" email=${meta.customerEmail} ` +
          `amount=${meta.totalGr / 100} ${meta.currency}` +
          (meta.voucherCode
            ? ` voucher=${meta.voucherCode}(-${meta.voucherDiscountPercent ?? "?"}%)`
            : ""),
      );

      // TEST MODE: zapis do lokalnej tabeli bookings — wymagane gdy PI dotrze
      // przed checkout.session.completed i wygra claimBookingProcessing().
      // session.completed zostanie wtedy zablokowany przez dedup i NIE wywoła insertBooking.
      try {
        insertBooking({
          bookingId: meta.bookingId,
          customerEmail: meta.customerEmail,
          customerName: meta.customerName,
          customerPhone: meta.customerPhone,
          apartmentSlug: meta.apartmentSlug,
          apartmentName: meta.apartmentName,
          apartmentId: meta.apartmentId,
          checkin: typeof meta.checkin === "string" ? meta.checkin : (meta.checkin as Date).toISOString().slice(0, 10),
          checkout: typeof meta.checkout === "string" ? meta.checkout : (meta.checkout as Date).toISOString().slice(0, 10),
          nights: meta.nights,
          guests: meta.guests,
          totalGr: meta.totalGr,
          accommodationGr: meta.accommodationPriceGr,
          cleaningFeeGr: meta.cleaningFeeGr ?? 0,
          cityTaxGr: meta.cityTaxGr ?? 0,
          discountGr: meta.discountGr ?? 0,
          earlyHours: meta.earlyCheckinHours ?? 0,
          lateHours: meta.lateCheckoutHours ?? 0,
          earlyGr: meta.earlyCheckinGr ?? 0,
          lateGr: meta.lateCheckoutGr ?? 0,
          actualCheckin: meta.actualCheckinTime ?? null,
          actualCheckout: meta.actualCheckoutTime ?? null,
          voucherCode: meta.voucherCode,
          voucherDiscountPct: meta.voucherDiscountPercent,
          invoiceRequested: meta.invoiceRequested,
          stripeSessionId: pi.id,
        });
        console.log(
          `[stripe-webhook] TEST: insertBooking OK for ${meta.bookingId} (PI path)`,
        );
      } catch (e) {
        console.error(
          `[stripe-webhook] TEST: insertBooking failed for ${meta.bookingId} (PI path):`,
          e,
        );
      }

      if (meta.voucherCode) {
        try {
          markVoucherUsed(meta.voucherCode, pi.id);
          console.log(
            `[stripe-webhook] TEST: voucher ${meta.voucherCode} marked as used`,
          );
        } catch (e) {
          console.error(`[stripe-webhook] TEST: voucher mark failed:`, e);
        }
      }

      maybeMarkOfferPaid(offerToken, meta, pi.id);

      sendBookingConfirmationEmailSafe(pi, meta, true);
      sendBookingAdminEmailSafe(pi, meta, {
        isTestMode: true,
        hostifyStatus: "skipped_test",
      });

      markEventProcessed(event.id, "ok");
      return NextResponse.json({
        received: true,
        skipped: "test_mode",
        wouldHaveCreated: {
          bookingId: meta.bookingId,
          apartmentId: meta.apartmentId,
          checkin: meta.checkin,
          checkout: meta.checkout,
          guests: meta.guests,
          customerEmail: meta.customerEmail,
          amount: meta.totalGr / 100,
          currency: meta.currency,
          voucherCode: meta.voucherCode,
        },
      });
    }

    // LIVE MODE — actually provision the reservation in Hostify.

    // ── Atomowa blokada cross-event (race condition fix) ─────────────
    // Drugi poziom obrony po hasProcessedSessionEventForBooking() powyżej.
    // Chroni przed edge case'em gdy oba eventy (session.completed + pi.succeeded)
    // docierają JEDNOCZEŚNIE — session.completed nie zdążył ustawić status='ok'
    // w webhook_events zanim pi.succeeded sprawdził hasProcessedSessionEventForBooking().
    // INSERT OR IGNORE na PRIMARY KEY booking_id — tylko jeden INSERT wygrywa.
    if (!claimBookingProcessing(meta.bookingId, event.id, event.type)) {
      console.log(
        `[stripe-webhook] PI ${pi.id} — booking ${meta.bookingId} już zarezerwowany ` +
          `przez inny event (cross-event race guard), skipping Hostify`,
      );
      markEventProcessed(
        event.id,
        "skipped",
        `booking already claimed: ${meta.bookingId}`,
      );
      return NextResponse.json({
        received: true,
        skipped: "booking_already_claimed",
        bookingId: meta.bookingId,
      });
    }

    // ── Zapis do lokalnej tabeli bookings (legacy PI path) ────────────
    // INSERT OR IGNORE — bezpieczne przy retry. Jeśli session.completed już
    // zapisał ten booking, ten INSERT jest no-op.
    try {
      insertBooking({
        bookingId: meta.bookingId,
        customerEmail: meta.customerEmail,
        customerName: meta.customerName,
        customerPhone: meta.customerPhone,
        apartmentSlug: meta.apartmentSlug,
        apartmentName: meta.apartmentName,
        apartmentId: meta.apartmentId,
        checkin: typeof meta.checkin === "string" ? meta.checkin : (meta.checkin as Date).toISOString().slice(0, 10),
        checkout: typeof meta.checkout === "string" ? meta.checkout : (meta.checkout as Date).toISOString().slice(0, 10),
        nights: meta.nights,
        guests: meta.guests,
        totalGr: meta.totalGr,
        accommodationGr: meta.accommodationPriceGr,
        cleaningFeeGr: meta.cleaningFeeGr ?? 0,
        cityTaxGr: meta.cityTaxGr ?? 0,
        discountGr: meta.discountGr ?? 0,
        earlyHours: meta.earlyCheckinHours ?? 0,
        lateHours: meta.lateCheckoutHours ?? 0,
        earlyGr: meta.earlyCheckinGr ?? 0,
        lateGr: meta.lateCheckoutGr ?? 0,
        actualCheckin: meta.actualCheckinTime ?? null,
        actualCheckout: meta.actualCheckoutTime ?? null,
        voucherCode: meta.voucherCode,
        voucherDiscountPct: meta.voucherDiscountPercent,
        invoiceRequested: meta.invoiceRequested,
      });
    } catch (e) {
      console.error(`[stripe-webhook] insertBooking failed (PI path) for ${meta.bookingId}:`, e);
    }

    // Oferta z ręczną blokadą terminu — zdejmij blokadę PRZED rezerwacją.
    await maybeUnblockOfferDates(offerToken, meta);

    let hostifyReservationId: string | number | null = null;
    try {
      hostifyReservationId = await createHostifyReservation(pi, meta);
      setBookingHostifyId(meta.bookingId, hostifyReservationId);
      updateBookingHostifyId(meta.bookingId, String(hostifyReservationId));
    } catch (e) {
      const msg = (e as Error).message;
      console.error(
        `[stripe-webhook] reservation creation failed for ${pi.id}:`,
        e,
      );

      // ── Telegram: alert o błędzie Hostify (legacy PI path) ───────
      notifyServerError({
        location: `Stripe Webhook: payment_intent.succeeded → Hostify`,
        error: msg,
        stack: (e as Error).stack,
        extra: { paymentIntentId: pi.id, bookingId: meta.bookingId },
      }).catch(console.error);

      // PRZED return 500 — wyślij admin email z czerwonym warningiem
      // ("⚠ HOSTIFY FAIL — utwórz ręcznie!"), bo Stripe retry może zająć
      // minuty/godziny. Klient już zapłacił, kalendarz Hostify wolny —
      // ryzyko double-booking dopóki admin ręcznie nie zarezerwuje.
      // Fire-and-forget — nie blokuje response do Stripe (retry handler).
      sendBookingAdminEmailSafe(pi, meta, {
        isTestMode: false,
        hostifyStatus: "failed",
        hostifyError: msg,
      });

      markEventProcessed(event.id, "error", msg);
      return NextResponse.json(
        { error: "Reservation creation failed" },
        { status: 500 },
      );
    }

    if (meta.voucherCode) {
      try {
        markVoucherUsed(meta.voucherCode, pi.id);
        console.log(
          `[stripe-webhook] voucher ${meta.voucherCode} marked as used (PI ${pi.id})`,
        );
      } catch (e) {
        console.error(
          `[stripe-webhook] failed to mark voucher ${meta.voucherCode} as used:`,
          e,
        );
      }
    }

    maybeMarkOfferPaid(offerToken, meta, pi.id);

    sendBookingConfirmationEmailSafe(pi, meta, false);
    sendBookingAdminEmailSafe(pi, meta, {
      isTestMode: false,
      hostifyStatus: "ok",
      hostifyReservationId,
    });

    // ── Telegram: powiadomienie o płatności (legacy PI path) ───────
    notifyStripePayment({
      guestName: meta.customerName || "Nieznany gość",
      amount: meta.totalGr,
      currency: meta.currency || "pln",
      description: meta.apartmentName || "Rezerwacja",
      paymentIntentId: pi.id,
    }).catch(console.error);

    markEventProcessed(event.id, "ok");
    return NextResponse.json({ received: true });
  }

  // ── Sub-faza 48C #48 — refund handler ─────────────────────────
  // charge.refunded fire'uje przy każdym refundzie (pełnym lub częściowym).
  // event.data.object to Charge object z .refunds.data (zawiera nowo
  // utworzony refund + ewentualne wcześniejsze).
  if (event.type === "charge.refunded") {
    const charge = event.data.object as Stripe.Charge;

    // Canonical metadata jest na PaymentIntent (nie na Charge), więc trzeba
    // ją pobrać przez Stripe API. To 1 dodatkowe wywołanie ale bez niej
    // nie wiemy do której rezerwacji refund należy.
    const paymentIntentId =
      typeof charge.payment_intent === "string"
        ? charge.payment_intent
        : charge.payment_intent?.id ?? null;

    if (!paymentIntentId) {
      console.warn(
        `[stripe-webhook] charge.refunded ${charge.id} bez payment_intent — skipping`
      );
      markEventProcessed(event.id, "skipped", "charge.payment_intent missing");
      return NextResponse.json({ received: true, skipped: "no PI" });
    }

    let pi: Stripe.PaymentIntent;
    try {
      pi = await stripe.paymentIntents.retrieve(paymentIntentId);
    } catch (err) {
      console.error(
        `[stripe-webhook] cannot retrieve PI ${paymentIntentId} for refund:`,
        err
      );
      const msg = err instanceof Error ? err.message : String(err);
      markEventProcessed(event.id, "error", `PI retrieve failed: ${msg}`);
      return NextResponse.json(
        { received: false, error: msg },
        { status: 500 }
      );
    }

    let meta: RawBookingMetadata;
    try {
      meta = fromStripeMetadata(
        (pi.metadata ?? {}) as Record<string, string>
      );
    } catch {
      console.warn(
        `[stripe-webhook] PI ${pi.id} metadata not parseable for refund — skipping`
      );
      markEventProcessed(event.id, "skipped", "metadata schema parse error");
      return NextResponse.json({ received: true, skipped: "bad_metadata" });
    }

    if (meta.site && meta.site !== SITE_ID) {
      console.log(
        `[stripe-webhook] refund event for different site=${meta.site} — skipping`
      );
      markEventProcessed(
        event.id,
        "skipped",
        `different brand: ${meta.site}`
      );
      return NextResponse.json({
        received: true,
        skipped: "different brand",
        site: meta.site,
      });
    }

    if (!meta.apartmentId || !meta.bookingId) {
      console.log(
        `[stripe-webhook] charge ${charge.id} bez metadata — skipping refund`
      );
      markEventProcessed(event.id, "skipped", "no metadata");
      return NextResponse.json({ received: true, skipped: "no metadata" });
    }

    // Wybierz "TEN" refund: najnowszy w refunds.data (Stripe sortuje od
    // najnowszego, ale sortujemy explicite po created desc dla pewności).
    const refunds = charge.refunds?.data ?? [];
    const currentRefund =
      refunds.length > 0
        ? [...refunds].sort((a, b) => b.created - a.created)[0]
        : null;

    if (!currentRefund) {
      console.error(
        `[stripe-webhook] charge ${charge.id} fired charge.refunded but refunds list empty`
      );
      markEventProcessed(event.id, "error", "charge.refunds empty");
      return NextResponse.json(
        { received: false, error: "no refund in charge" },
        { status: 500 }
      );
    }

    // Oblicz kwoty (PLN)
    const originalTotalGr = charge.amount;
    const totalRefundedGr = charge.amount_refunded;
    const refundedNowGr = currentRefund.amount;
    const isFullRefund =
      charge.refunded === true || totalRefundedGr >= originalTotalGr;

    const originalTotal = originalTotalGr / 100;
    const totalRefunded = totalRefundedGr / 100;
    const refundedNow = refundedNowGr / 100;

    // Map cockpit_reason → cockpit category (4 wartości); default
    // requested_by_customer dla refundów stworzonych poza cockpit.
    const cockpitReason: "duplicate" | "fraudulent" | "requested_by_customer" | "other" =
      currentRefund.metadata?.cockpit_reason === "duplicate" ||
      currentRefund.metadata?.cockpit_reason === "fraudulent" ||
      currentRefund.metadata?.cockpit_reason === "requested_by_customer" ||
      currentRefund.metadata?.cockpit_reason === "other"
        ? currentRefund.metadata.cockpit_reason as
            | "duplicate"
            | "fraudulent"
            | "requested_by_customer"
            | "other"
        : "requested_by_customer";

    const customerEmail = meta.customerEmail || charge.receipt_email || null;

    // Voucher: jeśli pełen refund + voucher był użyty → przywróć go (#48 future
    // enhancement, not in scope dla 48C). Dla 48C tylko logujemy intencję.
    if (isFullRefund && meta.voucherCode) {
      console.log(
        `[stripe-webhook] full refund for ${pi.id} — voucher ${meta.voucherCode} pozostawiony jako USED ` +
          `(future: można rozważyć przywrócenie po decyzji biznesowej)`
      );
    }

    // Sub-faza 48I-1 #48 — anulacja vs zwykły refund (z flag w metadata)
    const isCancellation =
      currentRefund.metadata?.cockpit_cancel_reservation === "true" &&
      isFullRefund;

    // ── Email do klienta — fire-and-forget ──────────────────────
    if (!customerEmail) {
      console.warn(
        `[stripe-webhook] no customer email for refund ${currentRefund.id} — skipping client email`
      );
    } else {
      const firstName = meta.customerName.split(" ")[0] || undefined;
      const checkinStr = typeof meta.checkin === "string" ? meta.checkin : "";
      const checkoutStr = typeof meta.checkout === "string" ? meta.checkout : "";

      const clientEmailPromise = isCancellation
        ? sendBookingCancelledEmail({
            to: customerEmail,
            firstName,
            listingName: meta.apartmentName,
            checkin: checkinStr,
            checkout: checkoutStr,
            originalTotal,
            refundedNow,
            currency: meta.currency.toUpperCase(),
            refundId: currentRefund.id,
          })
        : sendBookingRefundedEmail({
            to: customerEmail,
            firstName,
            listingName: meta.apartmentName,
            checkin: checkinStr,
            checkout: checkoutStr,
            originalTotal,
            refundedNow,
            totalRefunded,
            currency: meta.currency.toUpperCase(),
            isFullRefund,
            refundId: currentRefund.id,
          });

      clientEmailPromise
        .then((ok) => {
          console.log(
            `[stripe-webhook] ${isCancellation ? "cancellation" : "refund"} client email ${ok ? "sent" : "failed"} → ${customerEmail}`
          );
        })
        .catch((e) => {
          console.error(
            `[stripe-webhook] ${isCancellation ? "cancellation" : "refund"} client email exception:`,
            e
          );
        });
    }

    // ── Email do admina (PL only) ────────────────────────────────
    const adminAddress = process.env.EMAIL_ADMIN;
    if (adminAddress && customerEmail) {
      const checkinStr = typeof meta.checkin === "string" ? meta.checkin : "";
      const checkoutStr = typeof meta.checkout === "string" ? meta.checkout : "";

      const adminEmailPromise = isCancellation
        ? sendCancellationAdminEmail({
            to: adminAddress,
            customerName: meta.customerName,
            customerEmail,
            customerPhone: meta.customerPhone || "",
            listingName: meta.apartmentName,
            checkin: checkinStr,
            checkout: checkoutStr,
            originalTotal,
            refundedNow,
            currency: meta.currency.toUpperCase(),
            reason: cockpitReason,
            adminNote: currentRefund.metadata?.cockpit_note || undefined,
            adminEmail: currentRefund.metadata?.cockpit_admin || undefined,
            refundId: currentRefund.id,
            paymentIntentId,
            replyTo: customerEmail,
          })
        : sendRefundAdminEmail({
            to: adminAddress,
            customerName: meta.customerName,
            customerEmail,
            customerPhone: meta.customerPhone || "",
            listingName: meta.apartmentName,
            checkin: checkinStr,
            checkout: checkoutStr,
            originalTotal,
            refundedNow,
            totalRefunded,
            currency: meta.currency.toUpperCase(),
            isFullRefund,
            reason: cockpitReason,
            adminNote: currentRefund.metadata?.cockpit_note || undefined,
            adminEmail: currentRefund.metadata?.cockpit_admin || undefined,
            refundId: currentRefund.id,
            paymentIntentId,
            replyTo: customerEmail,
          });

      adminEmailPromise
        .then((ok) => {
          console.log(
            `[stripe-webhook] ${isCancellation ? "cancellation" : "refund"} admin email ${ok ? "sent" : "failed"} → ${adminAddress}`
          );
        })
        .catch((e) => {
          console.error(
            `[stripe-webhook] ${isCancellation ? "cancellation" : "refund"} admin email exception:`,
            e
          );
        });
    } else if (!adminAddress) {
      console.warn(
        `[stripe-webhook] EMAIL_ADMIN not configured — skipping admin ${isCancellation ? "cancellation" : "refund"} notification`
      );
    }

    // ── Aktualizacja statusu rezerwacji w tabeli bookings ─────────────
    if (isFullRefund && meta.bookingId) {
      try {
        markBookingRefunded(meta.bookingId);
      } catch (e) {
        console.error(`[stripe-webhook] markBookingRefunded failed for ${meta.bookingId}:`, e);
      }
    }

    markEventProcessed(event.id, "ok");
    return NextResponse.json({
      received: true,
      refundId: currentRefund.id,
      refundedNow,
      isFullRefund,
      isCancellation,
    });
  }

  // Eventy spoza payment_intent.succeeded / charge.refunded. Zapisujemy
  // jako 'skipped', żeby kolejne przyjścia tego samego eventu nie generowały
  // zbędnej pracy.
  markEventProcessed(
    event.id,
    "skipped",
    `event type '${event.type}' not handled in current version`
  );
  return NextResponse.json({ received: true });
}

/**
 * Wyślij email potwierdzenia — wraper który czyta typowane metadata
 * z `RawBookingMetadata` i obsługuje wszystkie błędy locally (nie rzuca dalej,
 * nie blokuje webhooka). Wywoływany w obu ścieżkach (test mode + live mode).
 */
function sendBookingConfirmationEmailSafe(
  pi: Stripe.PaymentIntent,
  meta: RawBookingMetadata,
  isTestMode: boolean,
): void {
  if (!meta.customerEmail) {
    console.warn(
      `[stripe-webhook] no customerEmail in PI ${pi.id} metadata — skipping confirmation email`,
    );
    return;
  }
  const firstName = meta.customerName.split(" ")[0] || undefined;
  sendBookingConfirmationEmail({
    to: meta.customerEmail,
    firstName,
    listingName:
      (meta.quantity ?? 1) > 1
        ? `${meta.apartmentName} — ${meta.quantity} ${studioLabel(meta.quantity ?? 1)}`
        : meta.apartmentName,
    checkin: meta.checkin as string,
    checkout: meta.checkout as string,
    guests: meta.guests,
    total: meta.totalGr / 100,
    currency: meta.currency,
    paymentId: pi.id,
    bookingId: meta.bookingId,
    isTestMode,
    // Early/Late check-in (FAZA 8) — przekazujemy tylko gdy klient wybrał extras.
    earlyLate:
      (meta.earlyCheckinHours ?? 0) > 0 || (meta.lateCheckoutHours ?? 0) > 0
        ? {
            earlyHours: meta.earlyCheckinHours ?? 0,
            lateHours: meta.lateCheckoutHours ?? 0,
            earlyGr: meta.earlyCheckinGr ?? 0,
            lateGr: meta.lateCheckoutGr ?? 0,
            actualCheckin: meta.actualCheckinTime ?? "16:00",
            actualCheckout: meta.actualCheckoutTime ?? "11:00",
          }
        : undefined,
  })
    .then((ok) => {
      console.log(
        `[stripe-webhook] confirmation email ${ok ? "sent" : "failed"} → ${meta.customerEmail}${isTestMode ? " [TEST]" : ""}`,
      );
    })
    .catch((e) => {
      console.error(`[stripe-webhook] confirmation email exception:`, e);
    });
}

/**
 * Wyślij email powiadomienia ADMINA o nowej rezerwacji — wraper który
 * obsługuje try/catch lokalnie (nie blokuje webhooka) i sprawdza
 * `EMAIL_ADMIN` env. Wywoływany w 3 miejscach:
 *   1) TEST MODE branch — z `hostifyStatus: "skipped_test"`
 *   2) LIVE MODE po sukcesie createHostifyReservation — z `hostifyStatus: "ok"`
 *      + hostifyReservationId zwróconym przez Hostify API
 *   3) LIVE MODE w catch — z `hostifyStatus: "failed"` + treścią błędu
 */
function sendBookingAdminEmailSafe(
  pi: Stripe.PaymentIntent,
  meta: RawBookingMetadata,
  opts: {
    isTestMode: boolean;
    hostifyStatus: "ok" | "skipped_test" | "failed";
    hostifyError?: string;
    hostifyReservationId?: string | number | null;
    /** Stripe Checkout Session ID (cs_xxx) — propagowane od migracji 2026-05-28.
     *  W ścieżce payment_intent.succeeded (legacy) zostaje undefined. */
    sessionId?: string;
  },
): void {
  const adminAddress = process.env.EMAIL_ADMIN;
  if (!adminAddress) {
    console.warn(
      `[stripe-webhook] EMAIL_ADMIN not configured — skipping admin booking notification (PI ${pi.id})`,
    );
    return;
  }

  // Liczba nocy z dat (analogiczne do nightsLabel w confirmation emailu klienta).
  const checkinStr = typeof meta.checkin === "string" ? meta.checkin : "";
  const checkoutStr = typeof meta.checkout === "string" ? meta.checkout : "";
  const nights =
    checkinStr && checkoutStr
      ? Math.max(
          0,
          Math.round(
            (new Date(checkoutStr + "T00:00:00").getTime() -
              new Date(checkinStr + "T00:00:00").getTime()) /
              (24 * 60 * 60 * 1000),
          ),
        )
      : 0;

  sendBookingAdminEmail({
    to: adminAddress,
    customerName: meta.customerName,
    customerEmail: meta.customerEmail || "",
    customerPhone: meta.customerPhone || "",
    listingName:
      (meta.quantity ?? 1) > 1
        ? `${meta.apartmentName} — ${meta.quantity} ${studioLabel(meta.quantity ?? 1)}`
        : meta.apartmentName,
    checkin: checkinStr,
    checkout: checkoutStr,
    guests: meta.guests,
    nights,
    total: meta.totalGr / 100,
    currency: meta.currency,
    voucherCode: meta.voucherCode || undefined,
    voucherDiscountPercent: meta.voucherDiscountPercent ?? undefined,
    customerNotes: meta.customerNotes || undefined,
    // Early/Late check-in (FAZA 8) — admin widzi godziny + breakdown ceny
    // dla coordynacji housekeeping + accounting.
    earlyLate:
      (meta.earlyCheckinHours ?? 0) > 0 || (meta.lateCheckoutHours ?? 0) > 0
        ? {
            earlyHours: meta.earlyCheckinHours ?? 0,
            lateHours: meta.lateCheckoutHours ?? 0,
            earlyGr: meta.earlyCheckinGr ?? 0,
            lateGr: meta.lateCheckoutGr ?? 0,
            actualCheckin: meta.actualCheckinTime ?? "16:00",
            actualCheckout: meta.actualCheckoutTime ?? "11:00",
          }
        : undefined,
    paymentIntentId: pi.id,
    bookingId: meta.bookingId,
    isTestMode: opts.isTestMode,
    hostifyStatus: opts.hostifyStatus,
    hostifyError: opts.hostifyError,
    hostifyReservationId: opts.hostifyReservationId ?? undefined,
    sessionId: opts.sessionId,
    replyTo: meta.customerEmail || undefined,
  })
    .then((ok) => {
      console.log(
        `[stripe-webhook] admin booking email ${ok ? "sent" : "failed"} → ${adminAddress} (hostify=${opts.hostifyStatus}${opts.isTestMode ? ", TEST" : ""})`,
      );
    })
    .catch((e) => {
      console.error(`[stripe-webhook] admin booking email exception:`, e);
    });
}

/**
 * Oferty indywidualne — gdy płatność dotyczy oferty (metadata.offerToken),
 * a termin był ręcznie zablokowany w Hostify (offers.blocked=1), zdejmujemy
 * blokadę PRZED utworzeniem rezerwacji. createHostifyReservation używa
 * skip_restrictions:false, więc zablokowany termin zostałby odrzucony.
 * Best-effort — błąd logujemy, nie przerywamy (gdyby blokady nie było).
 */
async function maybeUnblockOfferDates(
  offerToken: string | null,
  meta: RawBookingMetadata,
): Promise<void> {
  if (!offerToken) return;
  try {
    const offer = getOfferByToken(offerToken);
    if (offer && offer.blocked === 1) {
      const ci = typeof meta.checkin === "string" ? meta.checkin : String(meta.checkin);
      const co = typeof meta.checkout === "string" ? meta.checkout : String(meta.checkout);
      const ok = await setListingCalendarStatus(
        String(meta.apartmentId),
        ci,
        co,
        "available",
        `Odblokowanie pod rezerwację oferty ${offerToken}`,
      );
      console.log(
        `[stripe-webhook] offer ${offerToken} unblock calendar ${ci}→${co} → ${ok ? "OK" : "FAILED"}`,
      );
    }
  } catch (e) {
    console.error(`[stripe-webhook] maybeUnblockOfferDates failed for ${offerToken}:`, e);
  }
}

/** Oznacza ofertę jako opłaconą (idempotentne). No-op gdy brak offerToken. */
function maybeMarkOfferPaid(
  offerToken: string | null,
  meta: RawBookingMetadata,
  sessionId?: string,
): void {
  if (!offerToken) return;
  try {
    markOfferPaid(
      offerToken,
      meta.bookingId,
      sessionId ?? null,
      meta.customerName || null,
      meta.customerEmail || null,
    );
    console.log(
      `[stripe-webhook] offer ${offerToken} marked paid (booking ${meta.bookingId})`,
    );
  } catch (e) {
    console.error(`[stripe-webhook] markOfferPaid failed for ${offerToken}:`, e);
  }
}

/** POST jednej rezerwacji do Hostify. Zwraca id rezerwacji; rzuca przy błędzie. */
async function postHostifyReservation(
  apiUrl: string,
  apiKey: string,
  body: Record<string, unknown>,
): Promise<string | number | null> {
  const res = await fetch(`${apiUrl}/reservations`, {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const result = await res.json();
  if (!res.ok || !result?.success) {
    throw new Error(
      `Hostify ${res.status}: ${result?.error || JSON.stringify(result).slice(0, 300)}`,
    );
  }
  return result?.reservation?.id ?? null;
}

/**
 * Czyta typowane metadata z PaymentIntent i POST-uje rezerwację(-e) do Hostify.
 *
 * Single-listing → jedna rezerwacja na meta.apartmentId.
 * Multi-Unit (grupa + quantity>1) → N rezerwacji na N WOLNYCH jednostek grupy:
 *   - re-check dostępności w webhooku (alokacja leader-first z availableUnitIds),
 *   - podział gości po studiach + podział kwoty na N części (grosze),
 *   - wspólny `bookingId` w nocie każdej rezerwacji (łączy rodzeństwo w Hostify),
 *   - częściowa awaria → rzucamy zbiorczy błąd (admin email + ręczna naprawa),
 *   - oversold (mniej wolnych niż opłacono) → też alert.
 *
 * Zwraca id rezerwacji (single) lub przecinkową listę id (multi), albo `null`.
 * `skip_restrictions:false` daje dodatkową ochronę: gdyby jednostka była jednak
 * zajęta (stale cache), Hostify odrzuci POST zamiast podwójnie zarezerwować.
 */
async function createHostifyReservation(
  pi: Stripe.PaymentIntent,
  meta: RawBookingMetadata,
): Promise<string | number | null> {
  const apiKey = process.env.HOSTIFY_API_KEY;
  const apiUrl = process.env.HOSTIFY_API_URL || "https://api-rms.hostify.com";
  if (!apiKey) throw new Error("HOSTIFY_API_KEY missing");

  const checkin = meta.checkin as string;
  const checkout = meta.checkout as string;
  const group = findGroupByLeadingId(String(meta.apartmentId));
  const quantity = meta.quantity ?? 1;

  // ── Single-listing, ALBO multi-unit z quantity 1 (1 wolna jednostka) ──
  if (!group || quantity <= 1) {
    let listingId = Number(meta.apartmentId);
    if (group) {
      // Multi-unit, 1 studio: bierzemy pierwszą WOLNĄ jednostkę (leader mógł
      // być zajęty), nie ufamy że meta.apartmentId/leader jest wolny.
      const { availableUnitIds } = await getGroupAvailability(
        group,
        checkin,
        checkout,
      );
      if (availableUnitIds.length === 0) {
        throw new Error(
          `Multi-unit ${group.id}: brak wolnych jednostek dla ${checkin}→${checkout} (booking ${meta.bookingId})`,
        );
      }
      listingId = Number(availableUnitIds[0]);
    }
    const body = {
      listing_id: listingId,
      start_date: checkin,
      end_date: checkout,
      guests: meta.guests,
      name: meta.customerName || "Guest",
      email: meta.customerEmail,
      phone: meta.customerPhone || "",
      note: meta.customerNotes || "",
      source: "Direct booking — chillinlodz.pl",
      status: "accepted",
      total_price: meta.totalGr / 100,
      payout_price: meta.totalGr / 100,
      skip_restrictions: false,
    };
    console.log(
      `[stripe-webhook] creating Hostify reservation for PI ${pi.id} (booking ${meta.bookingId}) listing=${listingId}`,
    );
    const id = await postHostifyReservation(apiUrl, apiKey, body);
    console.log(
      `[stripe-webhook] Hostify reservation OK — id=${id} (booking ${meta.bookingId})`,
    );
    return id;
  }

  // ── Multi-Unit: N rezerwacji na N wolnych jednostek ──────────────
  const { availableUnitIds } = await getGroupAvailability(
    group,
    checkin,
    checkout,
  );
  const allocate = availableUnitIds.slice(0, quantity); // leader-first

  // Podział gości po studiach (zbalansowany; każde ≤ ceil(guests/quantity),
  // co jest ≤ pojemności jednostki, bo quantity = ceil(guests/pojemność)).
  const guestSplit = distributeGuests(
    meta.guests,
    quantity,
    Math.ceil(meta.guests / quantity),
  );
  // Podział kwoty (grosze) na N części; reszta po 1 gr do pierwszych jednostek,
  // żeby suma per-unit == totalGr.
  const baseGr = Math.floor(meta.totalGr / quantity);
  const remainderGr = meta.totalGr - baseGr * quantity;

  const createdIds: (string | number)[] = [];
  for (let i = 0; i < allocate.length; i++) {
    const unitGr = baseGr + (i < remainderGr ? 1 : 0);
    const body = {
      listing_id: Number(allocate[i]),
      start_date: checkin,
      end_date: checkout,
      guests: guestSplit[i] ?? 1,
      name: meta.customerName || "Guest",
      email: meta.customerEmail,
      phone: meta.customerPhone || "",
      note:
        `${meta.customerNotes ? meta.customerNotes + " — " : ""}` +
        `Multi-Unit ${meta.bookingId} (studio ${i + 1}/${quantity})`,
      source: "Direct booking — chillinlodz.pl",
      status: "accepted",
      total_price: unitGr / 100,
      payout_price: unitGr / 100,
      skip_restrictions: false,
    };
    try {
      const id = await postHostifyReservation(apiUrl, apiKey, body);
      if (id != null) createdIds.push(id);
      console.log(
        `[stripe-webhook] Multi-Unit ${meta.bookingId} studio ${i + 1}/${quantity} OK — listing=${allocate[i]} id=${id}`,
      );
    } catch (e) {
      // Częściowa awaria — tworzymy ile się da, a potem rzucamy zbiorczy błąd
      // (catch w handlerze → admin email „HOSTIFY FAIL" + ręczna naprawa reszty).
      console.error(
        `[stripe-webhook] Multi-Unit ${meta.bookingId} studio ${i + 1}/${quantity} FAILED listing=${allocate[i]}:`,
        e,
      );
      throw new Error(
        `Multi-unit częściowo nieudane (booking ${meta.bookingId}): utworzono ${createdIds.length}/${quantity} ` +
          `(ids: ${createdIds.join(", ") || "brak"}). Błąd na studio ${i + 1} (listing ${allocate[i]}): ` +
          `${(e as Error).message}. WYMAGANA RĘCZNA NAPRAWA reszty.`,
      );
    }
  }

  // Oversold: mniej wolnych jednostek niż opłacono (rzadki race po payment).
  if (allocate.length < quantity) {
    throw new Error(
      `Multi-unit OVERSOLD (booking ${meta.bookingId}): opłacono ${quantity}, wolne tylko ${allocate.length} ` +
        `(utworzone ids: ${createdIds.join(", ")}). Obsłuż różnicę (refund/alternatywa).`,
    );
  }

  console.log(
    `[stripe-webhook] Multi-Unit ${meta.bookingId} — utworzono ${createdIds.length} rezerwacji: ${createdIds.join(", ")}`,
  );
  return createdIds.join(",");
}
