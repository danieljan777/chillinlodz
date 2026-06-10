"use client";

import { useCallback, useState } from "react";
import {
  EmbeddedCheckoutProvider,
  EmbeddedCheckout,
} from "@stripe/react-stripe-js";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { AlertCircle, Loader2, ArrowLeft } from "lucide-react";

/**
 * Pełen request body do /api/booking/create-checkout-session.
 * Re-typed lokalnie (zamiast import z route.ts) — komponent client-side,
 * route.ts to server-side. Identyczny shape co interface w route.ts.
 */
export interface CreateCheckoutSessionBody {
  listing_id: string;
  listing_name?: string;
  apartment_slug: string;
  checkin: string;
  checkout: string;
  guests: number;
  /** Multi-Unit: liczba jednostek/studiów (>1 ⇒ N rezerwacji). Domyślnie 1. */
  quantity?: number;
  /** Cena PER JEDNOSTKĘ (server mnoży ×quantity po weryfikacji). */
  accommodation_price: number;
  /** Opłata sprzątania PER JEDNOSTKĘ. */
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

interface EmbeddedCheckoutPanelProps {
  /** Pełen request body do /api/booking/create-checkout-session. */
  requestBody: CreateCheckoutSessionBody;
  /** Callback gdy klient kliknie "← Wróć do danych" — parent ustawi step='details'. */
  onBack: () => void;
}

/**
 * Initialise Stripe.js exactly once on module load.
 * Identyczne do CheckoutForm — używamy tej samej publishable key.
 */
const stripePromise: Promise<Stripe | null> = loadStripe(
  process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || ""
);

/**
 * EmbeddedCheckoutPanel — opakowuje Stripe Embedded Checkout.
 *
 * Migracja 2026-05-28: zastępuje stary `<Elements>` + `<UnifiedCheckout>` pipeline.
 * Powód: BLIK nie działał w deferred PaymentIntent flow (potwierdzone przez Stripe Support).
 * Embedded Checkout Sessions wspierają BLIK + wallets out-of-the-box.
 *
 * Flow:
 *   1. Komponent się mountuje (po przejściu z STEP 1 do STEP 2 w CheckoutForm)
 *   2. fetchClientSecret POST-uje requestBody do /api/booking/create-checkout-session
 *   3. Endpoint zwraca {clientSecret, sessionId, bookingId} → przekazujemy clientSecret
 *      do EmbeddedCheckoutProvider
 *   4. Stripe renderuje swój iframe z całym checkoutem (karta + BLIK + Apple/Google Pay)
 *   5. Po sukcesie Stripe robi redirect na return_url ustawiony w sesji
 *      (= /rezerwacja/sukces?session_id=cs_xxx&listing=slug)
 *   6. Webhook checkout.session.completed tworzy rezerwację w Hostify + wysyła emaile
 *
 * Spec: docs/decisions/2026-05-28-migration-checkout-sessions.md
 */
export function EmbeddedCheckoutPanel({
  requestBody,
  onBack,
}: EmbeddedCheckoutPanelProps) {
  // Local error state — tylko dla błędów PRZED utworzeniem sesji (np. backend
  // walidacja, network fail). Po utworzeniu sesji Stripe sam pokazuje błędy
  // wewnątrz swojego iframe.
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [fetchInProgress, setFetchInProgress] = useState(false);

  /**
   * Callback wywoływany przez EmbeddedCheckoutProvider gdy iframe się mountuje.
   * MUSI zwrócić Promise<string> z clientSecret.
   *
   * useCallback z dependencies = [requestBody] — Stripe wywołuje to raz przy mount.
   * Gdy requestBody się zmieni (parent re-render), provider się remountuje (key
   * w parencie) i fetch poleci ponownie z nowym body.
   */
  const fetchClientSecret = useCallback(async (): Promise<string> => {
    setFetchInProgress(true);
    setFetchError(null);

    try {
      const res = await fetch("/api/booking/create-checkout-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      });

      const data = await res.json();

      if (!res.ok || !data.clientSecret) {
        // Dedykowany komunikat dla "email już zarejestrowany" (z #11 sub-faza).
        if (data.code === "EMAIL_ALREADY_REGISTERED") {
          const msg =
            data.error ||
            "Konto z tym emailem już istnieje. Zaloguj się i kontynuuj rezerwację " +
              "(link do logowania w prawym górnym rogu strony).";
          setFetchError(msg);
          throw new Error(msg);
        }
        const msg = data.error || `HTTP ${res.status} — nie udało się utworzyć sesji płatności`;
        setFetchError(msg);
        throw new Error(msg);
      }

      return data.clientSecret as string;
    } catch (e) {
      // Rzucamy dalej — Stripe SDK to obsłuży (pokaże swój error w iframe)
      // ale my też trzymamy error w state dla naszego UI fallback (gdyby
      // Stripe nie pokazał czytelnego komunikatu).
      if (!fetchError) {
        setFetchError((e as Error).message);
      }
      throw e;
    } finally {
      setFetchInProgress(false);
    }
  }, [requestBody, fetchError]);

  // Gdy fetch failuje (np. backend 400 z błędem walidacji), pokazujemy
  // własny error panel + przycisk "Wróć do danych" żeby klient mógł poprawić.
  if (fetchError) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1.5 text-sm text-neutral-600 hover:text-brand-dark transition"
        >
          <ArrowLeft size={14} />
          Wróć do danych
        </button>
        <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4">
          <AlertCircle
            size={18}
            className="text-red-500 mt-0.5 flex-shrink-0"
          />
          <div className="text-sm text-red-700">
            <p className="font-semibold mb-1">
              Nie udało się przygotować płatności
            </p>
            <p className="leading-relaxed">{fetchError}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Back button — sticky na górze panelu płatności.
          Klik czyści sessionData w parent → następne wejście do STEP 2
          tworzy nową Session (stara expiruje sama po 30 min, no harm). */}
      <button
        type="button"
        onClick={onBack}
        className="flex items-center gap-1.5 text-sm text-neutral-600 hover:text-brand-dark transition group"
      >
        <ArrowLeft
          size={14}
          className="transition-transform group-hover:-translate-x-0.5"
        />
        Wróć do danych
      </button>

      {/* Loading state PRZED tym jak Stripe iframe się załaduje.
          fetchClientSecret jest wywoływany synchronicznie przez Stripe Provider,
          ale request HTTP może trwać ~500ms-2s. Bez tego widać puste miejsce. */}
      {fetchInProgress && (
        <div className="flex items-center justify-center gap-3 py-12 text-sm text-neutral-500">
          <Loader2 size={18} className="animate-spin" />
          Przygotowuję bezpieczną płatność…
        </div>
      )}

      {/* Embedded Stripe Checkout iframe.
          Renderuje się w div automatycznie. Wysokość auto-adjust przez Stripe.
          Po sukcesie Stripe robi redirect (return_url ustawiony w sesji),
          więc NIE potrzebujemy własnego onComplete handler.

          UWAGA STYLOWANIE: kolory/fonty Embedded Checkout konfiguruje się
          po stronie Stripe Dashboard → Settings → Branding (theme: Light,
          brand color: #4a4a4a). NIE w kodzie — Stripe ma osobne API niż
          PaymentElement i nie wspiera `appearance` w options.

          pb-12 (3rem padding bottom) — odstęp pod iframem żeby formularz
          nie kończył się na samym dole strony. Daniel UX feedback 2026-05-28. */}
      <div className={`pb-12 ${fetchInProgress ? "min-h-0" : ""}`}>
        <EmbeddedCheckoutProvider
          stripe={stripePromise}
          options={{ fetchClientSecret }}
        >
          <EmbeddedCheckout />
        </EmbeddedCheckoutProvider>
      </div>
    </div>
  );
}
