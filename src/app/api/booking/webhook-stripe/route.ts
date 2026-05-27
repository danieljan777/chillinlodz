import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { markVoucherUsed } from "../../../../lib/voucher";
import {
  sendBookingConfirmationEmail,
  sendBookingRefundedEmail,
  sendRefundAdminEmail,
  sendBookingCancelledEmail,
  sendCancellationAdminEmail,
  sendBookingAdminEmail,
} from "../../../../lib/email";
import { markEventReceived, markEventProcessed } from "../../../../lib/webhook-dedup";
import {
  fromStripeMetadata,
  type RawBookingMetadata,
} from "../../../../lib/stripe-metadata";
import { upsertEarlyLateMeta } from "../../../../lib/bookings-legacy-meta";

/**
 * Identyfikator strony — musi być identyczny z `SITE_ID` w
 * /api/booking/create-intent. Webhook akceptuje tylko PaymentIntenty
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
 *   Events: payment_intent.succeeded
 *
 * On a successful payment, we read the booking metadata embedded in the
 * PaymentIntent (set in /api/booking/create-intent) and create the matching
 * reservation in Hostify via POST /reservations.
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

  // We only care about successful payments. Other events (refunds,
  // disputes, etc.) can be added in later iterations.
  if (event.type === "payment_intent.succeeded") {
    const pi = event.data.object as Stripe.PaymentIntent;

    // Parse canonical metadata (schema v1.1). Tolerancyjny parser zwraca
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

    // ── Early/Late check-in audit (FAZA 7, feature 2026-05-27) ──────
    // Zapisujemy 6 pól z Stripe metadata (v1.2) do bookings_legacy_meta
    // dla cockpit display + refund logic. UPSERT — bezpieczny w obecności
    // Stripe retry (idempotent) i dla rezerwacji z voucherem (które już mają
    // rekord z create-intent — wtedy UPDATE existing fields).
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
    let hostifyReservationId: string | number | null = null;
    try {
      hostifyReservationId = await createHostifyReservation(pi, meta);
    } catch (e) {
      const msg = (e as Error).message;
      console.error(
        `[stripe-webhook] reservation creation failed for ${pi.id}:`,
        e,
      );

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

    sendBookingConfirmationEmailSafe(pi, meta, false);
    sendBookingAdminEmailSafe(pi, meta, {
      isTestMode: false,
      hostifyStatus: "ok",
      hostifyReservationId,
    });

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
    listingName: meta.apartmentName,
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
    listingName: meta.apartmentName,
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
 * Czyta typowane metadata z PaymentIntent i POST-uje rezerwację do Hostify.
 *
 * Zwraca `reservationId` zwrócony przez Hostify (do referencji w mailu admina),
 * lub `null` gdy Hostify nie zwróciło ID mimo `success: true` (defensive).
 */
async function createHostifyReservation(
  pi: Stripe.PaymentIntent,
  meta: RawBookingMetadata,
): Promise<string | number | null> {
  const apiKey = process.env.HOSTIFY_API_KEY;
  const apiUrl = process.env.HOSTIFY_API_URL || "https://api-rms.hostify.com";
  if (!apiKey) throw new Error("HOSTIFY_API_KEY missing");

  const reservationBody = {
    listing_id: Number(meta.apartmentId),
    start_date: meta.checkin as string,
    end_date: meta.checkout as string,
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
    `[stripe-webhook] creating Hostify reservation for PI ${pi.id} (booking ${meta.bookingId}):`,
    reservationBody,
  );

  const res = await fetch(`${apiUrl}/reservations`, {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(reservationBody),
  });

  const result = await res.json();

  if (!res.ok || !result?.success) {
    throw new Error(
      `Hostify ${res.status}: ${result?.error || JSON.stringify(result).slice(0, 300)}`,
    );
  }

  const reservationId: string | number | null =
    result?.reservation?.id ?? null;
  console.log(
    `[stripe-webhook] Hostify reservation OK — id=${reservationId} for PI ${pi.id} (booking ${meta.bookingId})`,
  );
  return reservationId;
}
