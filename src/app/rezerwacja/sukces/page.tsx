import type { Metadata } from "next";
import Link from "next/link";
import Stripe from "stripe";
import {
  CheckCircle2,
  AlertTriangle,
  Loader2,
  CalendarDays,
  Users,
  Mail,
  Receipt,
  Home,
  MessageCircle,
  Clock,
} from "lucide-react";

/**
 * Identyfikator strony — musi być identyczny z `SITE_ID` w
 * /api/booking/create-checkout-session. Sukces page weryfikuje, że płatność
 * pochodzi z TEJ marki, a nie z pietryny (która korzysta z tego samego
 * konta Stripe).
 */
const SITE_ID = "chillinlodz.pl";

/**
 * Po migracji 2026-05-28 (Embedded Checkout Sessions) Stripe redirect-uje
 * na return_url z `?session_id=cs_xxx` (nie `?payment_intent=`).
 * Zachowujemy też obsługę `?payment_intent=` jako fallback dla:
 *   1. Linków z emaila potwierdzenia (jeśli kiedyś zaczniemy dodawać PI URL)
 *   2. Legacy zakładek otwartych w trakcie deployu migracji
 */
interface PageProps {
  searchParams: Promise<{
    listing?: string;
    session_id?: string;                  // NEW (Embedded Checkout)
    payment_intent?: string;              // LEGACY (PaymentElement)
    payment_intent_client_secret?: string; // LEGACY
    redirect_status?: string;             // LEGACY (Stripe Embedded nie dodaje)
  }>;
}

export const metadata: Metadata = {
  title: "Rezerwacja potwierdzona",
  robots: { index: false, follow: false },
};

type FinalStatus = "succeeded" | "processing" | "failed";

interface BookingDetails {
  status: FinalStatus;
  amount: number; // major units (PLN)
  currency: string;
  listingName?: string;
  listingSlug?: string;
  checkin?: string;
  checkout?: string;
  guests?: string;
  guestEmail?: string;
  guestFirstName?: string;
  paymentId: string;
  errorMessage?: string;
  actualCheckinTime?: string;  // "HH:MM" — ustawione gdy early check-in
  actualCheckoutTime?: string; // "HH:MM" — ustawione gdy late check-out
}

/**
 * Server-side: pobiera PaymentIntent ze Stripe i mapuje do uniform
 * BookingDetails. Wymusza multi-brand guard — odrzuca PaymentIntenty z innej
 * marki (np. pietrynaapartments.pl). Zwraca null gdy:
 *   - brak STRIPE_SECRET_KEY (dev misconfiguration)
 *   - PI z innej marki
 *   - błąd API
 */
/**
 * NEW (migracja 2026-05-28) — pobiera Stripe Checkout Session + expanded PI
 * i mapuje do uniform BookingDetails. Używane jako primary path po Embedded Checkout.
 *
 * Multi-brand guard: tylko Session z naszej marki (sprawdzane przez session.metadata.site).
 * Session.payment_status: 'paid' → 'succeeded', 'unpaid' → 'failed', inne → 'processing'.
 */
async function fetchCheckoutSession(
  sessionId: string,
): Promise<BookingDetails | null> {
  const stripeKey = process.env.STRIPE_SECRET_KEY;
  if (!stripeKey) {
    console.warn("[sukces] STRIPE_SECRET_KEY missing — skipping session fetch");
    return null;
  }

  try {
    const stripe = new Stripe(stripeKey);
    // Expand payment_intent żeby dostać amount + status + last_payment_error
    // bez dodatkowego API call.
    const session = await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ["payment_intent"],
    });

    // Multi-brand guard: tylko Session z naszej marki.
    if (session.metadata?.site && session.metadata.site !== SITE_ID) {
      console.warn(
        `[sukces] session ${sessionId} from site=${session.metadata.site} — refusing to render`,
      );
      return null;
    }

    // Mapowanie statusu — session.payment_status jest najważniejsze.
    let status: FinalStatus = "failed";
    if (session.payment_status === "paid") {
      status = "succeeded";
    } else if (session.payment_status === "unpaid") {
      // Session zakończona ale payment nie przeszedł (np. BLIK timeout, karta odrzucona).
      // Stripe Embedded Checkout normalnie zatrzyma użytkownika w iframe i nie redirect,
      // ale jeśli ktoś tu dotarł = był forced redirect po wielu próbach.
      status = "failed";
    } else {
      // 'no_payment_required' — nie powinno się zdarzyć dla mode='payment'
      status = "processing";
    }

    // PI może być stringiem lub expanded object.
    const pi = typeof session.payment_intent === "object" && session.payment_intent
      ? session.payment_intent
      : null;
    const piId = pi?.id ?? (typeof session.payment_intent === "string" ? session.payment_intent : session.id);

    // Amount: preferuj amount_total z session (po line_items), fallback do pi.amount
    const amountGr = session.amount_total ?? pi?.amount ?? 0;
    const currency = (session.currency || pi?.currency || "pln").toUpperCase();

    const md = session.metadata || {};

    return {
      status,
      amount: amountGr / 100,
      currency,
      listingName: md.listing_name || undefined,
      listingSlug: md.apartment_slug || undefined,
      checkin: md.checkin || undefined,
      checkout: md.checkout || undefined,
      guests: md.guests || undefined,
      guestEmail: md.guest_email || session.customer_details?.email || undefined,
      guestFirstName: md.guest_first_name || undefined,
      paymentId: piId,
      errorMessage: pi?.last_payment_error?.message,
      actualCheckinTime: md.actualCheckinTime || undefined,
      actualCheckoutTime: md.actualCheckoutTime || undefined,
    };
  } catch (e) {
    console.error("[sukces] failed to retrieve session:", e);
    return null;
  }
}

/**
 * LEGACY — pobiera PaymentIntent bezpośrednio (stary flow PaymentElement).
 * Zachowane jako fallback gdy URL ma `?payment_intent=` zamiast `?session_id=`.
 * Po pełnej migracji można usunąć, ale obecnie chronimy legacy zakładki/linki.
 */
async function fetchPaymentIntent(
  piId: string
): Promise<BookingDetails | null> {
  const stripeKey = process.env.STRIPE_SECRET_KEY;
  if (!stripeKey) {
    console.warn("[sukces] STRIPE_SECRET_KEY missing — skipping PI fetch");
    return null;
  }

  try {
    const stripe = new Stripe(stripeKey);
    const pi = await stripe.paymentIntents.retrieve(piId);

    // Multi-brand guard: tylko PI z naszej marki (lub legacy bez metadata.site).
    if (pi.metadata?.site && pi.metadata.site !== SITE_ID) {
      console.warn(
        `[sukces] PI ${piId} from site=${pi.metadata.site} — refusing to render`
      );
      return null;
    }

    let status: FinalStatus = "failed";
    if (pi.status === "succeeded") status = "succeeded";
    else if (pi.status === "processing" || pi.status === "requires_action")
      status = "processing";

    const md = pi.metadata || {};

    return {
      status,
      amount: pi.amount / 100,
      currency: pi.currency.toUpperCase(),
      listingName: md.listing_name || undefined,
      listingSlug: undefined, // not in metadata yet
      checkin: md.checkin || undefined,
      checkout: md.checkout || undefined,
      guests: md.guests || undefined,
      guestEmail: md.guest_email || undefined,
      guestFirstName: md.guest_first_name || undefined,
      paymentId: pi.id,
      errorMessage: pi.last_payment_error?.message,
    };
  } catch (e) {
    console.error("[sukces] failed to retrieve PI:", e);
    return null;
  }
}

const fmtPolish = (s?: string) => {
  if (!s) return "—";
  const d = new Date(s + "T00:00:00");
  return d.toLocaleDateString("pl-PL", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
};

const nightsBetween = (a?: string, b?: string) => {
  if (!a || !b) return 0;
  const ad = new Date(a + "T00:00:00").getTime();
  const bd = new Date(b + "T00:00:00").getTime();
  return Math.max(0, Math.round((bd - ad) / (1000 * 60 * 60 * 24)));
};

const nightsLabel = (n: number) =>
  n === 1 ? "noc" : n < 5 ? "noce" : "nocy";

const guestsLabel = (g: string) => (g === "1" ? "gość" : "gości");

const IS_TEST_MODE = (process.env.STRIPE_SECRET_KEY || "").startsWith(
  "sk_test_"
);

export default async function CheckoutSuccessPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const urlStatus = sp.redirect_status || "succeeded";
  const sessionId = sp.session_id;
  const paymentId = sp.payment_intent;
  const listingSlug = sp.listing;

  // Preferuj session_id (Embedded Checkout od migracji 2026-05-28).
  // Fallback do payment_intent (legacy PaymentElement / linki z emaila).
  // Gdy oba undefined → details=null, status z URL param albo 'succeeded' default.
  const details = sessionId
    ? await fetchCheckoutSession(sessionId)
    : paymentId
      ? await fetchPaymentIntent(paymentId)
      : null;

  // Determine final status: prefer fetched details, fallback to URL param.
  const finalStatus: FinalStatus = details
    ? details.status
    : urlStatus === "succeeded"
      ? "succeeded"
      : urlStatus === "processing"
        ? "processing"
        : "failed";

  const nights = nightsBetween(details?.checkin, details?.checkout);

  // Build a "try again" URL preserving dates/guests from the failed payment.
  // Wykorzystuj listingSlug z URL OR z details (Session metadata zawiera apartment_slug).
  const effectiveSlug = listingSlug || details?.listingSlug;
  const tryAgainHref =
    effectiveSlug && details?.checkin && details?.checkout
      ? `/rezerwacja/${effectiveSlug}?checkin=${details.checkin}&checkout=${details.checkout}&guests=${details.guests || 2}`
      : effectiveSlug
        ? `/apartamenty/${effectiveSlug}`
        : "/apartamenty";

  return (
    <div className="pt-28 min-h-screen bg-neutral-50 pb-16">
      <div className="mx-auto max-w-2xl px-6 py-8">
        {/* ── HEADER ──────────────────────────────────────────── */}
        {finalStatus === "succeeded" && (
          <div className="text-center mb-10">
            <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-emerald-50 mb-5">
              <CheckCircle2
                size={48}
                className="text-emerald-500"
                strokeWidth={1.5}
              />
            </div>
            <h1 className="text-3xl md:text-4xl text-brand-dark mb-3">
              {details?.guestFirstName
                ? `Dziękujemy, ${details.guestFirstName}!`
                : "Rezerwacja potwierdzona!"}
            </h1>
            <p className="text-neutral-600 leading-relaxed max-w-md mx-auto">
              Otrzymaliśmy Twoją płatność. W ciągu kilku minut prześlemy
              potwierdzenie rezerwacji
              {details?.guestEmail ? (
                <>
                  {" "}
                  na <span className="font-medium text-neutral-900">
                    {details.guestEmail}
                  </span>
                </>
              ) : (
                " na Twój email"
              )}
              .
            </p>
            {IS_TEST_MODE && (
              <p className="mt-3 inline-block rounded-full bg-amber-100 text-amber-900 text-xs font-semibold px-3 py-1">
                TEST MODE — Twoja karta nie została obciążona
              </p>
            )}
          </div>
        )}

        {finalStatus === "processing" && (
          <div className="text-center mb-10">
            <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-amber-50 mb-5">
              <Loader2
                size={48}
                className="text-amber-500 animate-spin"
                strokeWidth={1.5}
              />
            </div>
            <h1 className="text-3xl md:text-4xl text-brand-dark mb-3">
              Przetwarzamy Twoją płatność
            </h1>
            <p className="text-neutral-600 leading-relaxed max-w-md mx-auto">
              To zwykle trwa kilka minut (np. przy płatności BLIK). Gdy
              płatność zostanie potwierdzona, automatycznie wyślemy Ci email.
              Możesz spokojnie zamknąć tę stronę.
            </p>
          </div>
        )}

        {finalStatus === "failed" && (
          <div className="text-center mb-10">
            <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-red-50 mb-5">
              <AlertTriangle
                size={48}
                className="text-red-500"
                strokeWidth={1.5}
              />
            </div>
            <h1 className="text-3xl md:text-4xl text-brand-dark mb-3">
              Płatność nie powiodła się
            </h1>
            <p className="text-neutral-600 leading-relaxed max-w-md mx-auto">
              Twoje konto NIE zostało obciążone.{" "}
              {details?.errorMessage ? (
                <>
                  Powód:{" "}
                  <span className="text-red-700 font-medium">
                    {details.errorMessage}
                  </span>
                </>
              ) : (
                "Spróbuj ponownie lub wybierz inną metodę płatności."
              )}
            </p>
          </div>
        )}

        {/* ── DETAILS CARD — gdy mamy dane i nie failed ───────── */}
        {details && finalStatus !== "failed" && (
          <div className="rounded-2xl bg-white border border-neutral-200 overflow-hidden mb-6 shadow-sm">
            <div className="p-6 border-b border-neutral-100">
              <h2 className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-4">
                Szczegóły rezerwacji
              </h2>
              {details.listingName && (
                <p className="text-lg font-medium text-brand-dark mb-5">
                  {details.listingName}
                </p>
              )}
              <div className="space-y-4 text-sm">
                <div className="flex items-start gap-3">
                  <CalendarDays
                    size={18}
                    className="text-neutral-400 mt-0.5 flex-shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-neutral-900">
                      {fmtPolish(details.checkin)} →{" "}
                      {fmtPolish(details.checkout)}
                    </div>
                    {nights > 0 && (
                      <div className="text-xs text-neutral-500 mt-0.5">
                        {nights} {nightsLabel(nights)}
                      </div>
                    )}
                  </div>
                </div>

                {/* Early check-in / Late check-out — tylko gdy wybrane */}
                {(details.actualCheckinTime || details.actualCheckoutTime) && (
                  <div className="flex items-start gap-3">
                    <Clock
                      size={18}
                      className="text-emerald-500 mt-0.5 flex-shrink-0"
                    />
                    <div className="min-w-0 space-y-0.5">
                      {details.actualCheckinTime && details.actualCheckinTime !== "16:00" && (
                        <div className="text-neutral-900">
                          Check-in:{" "}
                          <span className="font-medium">{details.actualCheckinTime}</span>
                          <span className="text-xs text-emerald-600 ml-1.5">
                            (wcześniejsze meldowanie)
                          </span>
                        </div>
                      )}
                      {details.actualCheckoutTime && details.actualCheckoutTime !== "11:00" && (
                        <div className="text-neutral-900">
                          Check-out:{" "}
                          <span className="font-medium">{details.actualCheckoutTime}</span>
                          <span className="text-xs text-emerald-600 ml-1.5">
                            (późniejsze wymeldowanie)
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                )}
                {details.guests && (
                  <div className="flex items-center gap-3">
                    <Users
                      size={18}
                      className="text-neutral-400 flex-shrink-0"
                    />
                    <span className="text-neutral-900">
                      {details.guests} {guestsLabel(details.guests)}
                    </span>
                  </div>
                )}
                {details.guestEmail && (
                  <div className="flex items-center gap-3">
                    <Mail
                      size={18}
                      className="text-neutral-400 flex-shrink-0"
                    />
                    <span className="text-neutral-900 break-all">
                      {details.guestEmail}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="p-6 bg-neutral-50 flex items-center justify-between">
              <span className="flex items-center gap-2 text-base font-semibold text-neutral-900">
                <Receipt size={18} className="text-neutral-500" />
                {finalStatus === "succeeded" ? "Zapłacono" : "Do zapłaty"}
              </span>
              <span className="text-base font-semibold text-neutral-900 tabular-nums">
                {details.amount} {details.currency}
              </span>
            </div>
          </div>
        )}

        {/* ── "Co dalej?" — tylko dla succeeded ──────────────── */}
        {finalStatus === "succeeded" && (
          <div className="rounded-2xl bg-white border border-neutral-200 p-6 mb-6 shadow-sm">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-5">
              Co dalej?
            </h2>
            <div className="space-y-4 text-sm text-neutral-700 leading-relaxed">
              <Step n={1}>
                W ciągu kilku minut otrzymasz email z potwierdzeniem
                rezerwacji oraz numerem.
              </Step>
              <Step n={2}>
                Instrukcje check-in prześlemy w dniu przyjazdu po
                przygotowaniu apartamentu.
              </Step>
              <Step n={3}>
                W razie pytań napisz lub zadzwoń — pomożemy z dojazdem,
                parkingiem i atrakcjami w okolicy.
                <br />
                <span className="mt-2 inline-block text-neutral-900">
                  Tel:{" "}
                  <a
                    href="tel:+48539997995"
                    className="font-medium underline decoration-dotted underline-offset-2 hover:text-brand-dark transition-colors"
                  >
                    +48 539 997 995
                  </a>{" "}
                  · Email:{" "}
                  <a
                    href="mailto:kontakt@chillinlodz.pl"
                    className="font-medium underline decoration-dotted underline-offset-2 hover:text-brand-dark transition-colors"
                  >
                    kontakt@chillinlodz.pl
                  </a>
                </span>
              </Step>
            </div>
          </div>
        )}

        {/* ── Payment ID footer ──────────────────────────────── */}
        {/* Preferuj details.paymentId (Session flow z extracted PI), fallback do
            paymentId z URL (legacy). */}
        {(details?.paymentId || paymentId) && (
          <p className="text-center text-xs text-neutral-400 mb-6">
            Numer transakcji:{" "}
            <span className="font-mono">{details?.paymentId || paymentId}</span>
          </p>
        )}

        {/* ── CTAs ───────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          {finalStatus === "failed" ? (
            <>
              <Link
                href={tryAgainHref}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-brand-dark px-6 py-3 text-sm font-medium text-white hover:bg-neutral-700 transition-colors"
              >
                Spróbuj ponownie
              </Link>
              <Link
                href="/kontakt"
                className="inline-flex items-center justify-center gap-2 rounded-full border border-neutral-300 px-6 py-3 text-sm font-medium text-neutral-700 hover:border-brand-dark hover:text-brand-dark transition-colors"
              >
                <MessageCircle size={16} />
                Skontaktuj się z nami
              </Link>
            </>
          ) : (
            <>
              <Link
                href="/"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-brand-dark px-6 py-3 text-sm font-medium text-white hover:bg-neutral-700 transition-colors"
              >
                <Home size={16} />
                Wróć do strony głównej
              </Link>
              <Link
                href="/kontakt"
                className="inline-flex items-center justify-center gap-2 rounded-full border border-neutral-300 px-6 py-3 text-sm font-medium text-neutral-700 hover:border-brand-dark hover:text-brand-dark transition-colors"
              >
                <MessageCircle size={16} />
                Kontakt
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className="flex-shrink-0 w-6 h-6 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold flex items-center justify-center">
        {n}
      </span>
      <p className="pt-0.5">{children}</p>
    </div>
  );
}
