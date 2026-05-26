import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";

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

  // We only care about successful payments. Other events (refunds,
  // disputes, etc.) can be added in later iterations.
  if (event.type === "payment_intent.succeeded") {
    const pi = event.data.object as Stripe.PaymentIntent;
    try {
      await createHostifyReservation(pi);
    } catch (e) {
      console.error(
        `[stripe-webhook] reservation creation failed for ${pi.id}:`,
        e
      );
      // Return 500 so Stripe retries. Idempotency: Hostify might create
      // the reservation twice, which we'd need to dedupe. For MVP we
      // accept that risk — manual cleanup is rare.
      return NextResponse.json(
        { error: "Reservation creation failed" },
        { status: 500 }
      );
    }
  }

  return NextResponse.json({ received: true });
}

/**
 * Read booking metadata off a PaymentIntent and POST it to Hostify.
 */
async function createHostifyReservation(pi: Stripe.PaymentIntent) {
  const md = pi.metadata || {};
  const apiKey = process.env.HOSTIFY_API_KEY;
  const apiUrl = process.env.HOSTIFY_API_URL || "https://api-rms.hostify.com";
  if (!apiKey) throw new Error("HOSTIFY_API_KEY missing");

  // Validate required metadata
  for (const k of ["listing_id", "checkin", "checkout", "guests", "guest_email"] as const) {
    if (!md[k]) {
      throw new Error(`PaymentIntent ${pi.id} missing metadata.${k}`);
    }
  }

  const totalPLN = pi.amount / 100; // grosze → PLN
  const fullName = `${md.guest_first_name || ""} ${md.guest_last_name || ""}`.trim();

  const reservationBody = {
    listing_id: Number(md.listing_id),
    start_date: md.checkin,
    end_date: md.checkout,
    guests: Number(md.guests),
    name: fullName || "Guest",
    email: md.guest_email,
    phone: md.guest_phone || "",
    note: md.guest_notes || "",
    source: "Direct booking — chillinlodz.pl",
    status: "accepted",
    total_price: totalPLN,
    payout_price: totalPLN,
    skip_restrictions: false,
  };

  console.log(
    `[stripe-webhook] creating Hostify reservation for PI ${pi.id}:`,
    reservationBody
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
      `Hostify ${res.status}: ${result?.error || JSON.stringify(result).slice(0, 300)}`
    );
  }

  console.log(
    `[stripe-webhook] Hostify reservation OK — id=${result?.reservation?.id} for PI ${pi.id}`
  );
}
