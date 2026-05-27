"use client";

import { useState } from "react";
import {
  PaymentElement,
  ExpressCheckoutElement,
  useStripe,
  useElements,
} from "@stripe/react-stripe-js";
import type {
  StripeExpressCheckoutElementClickEvent,
  StripeExpressCheckoutElementConfirmEvent,
} from "@stripe/stripe-js";
import { Loader2, AlertCircle, Lock } from "lucide-react";
import { isValidNipPl } from "../lib/stripe-metadata";

const IS_TEST_MODE = (
  process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || ""
).startsWith("pk_test_");

interface GuestData {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  notes: string;
  acceptedTerms: boolean;
}

/**
 * Pola faktury VAT przekazywane z CheckoutForm (Sub-faza 47G #47).
 * Type re-defined lokalnie zamiast import — żeby UnifiedCheckout pozostał
 * niezależny od CheckoutForm w sensie modułowym.
 */
interface InvoiceDataProp {
  invoiceRequested: boolean;
  invoiceType: "private" | "company";
  companyName: string;
  nip: string;
  addressLine1: string;
  addressLine2: string;
  postalCode: string;
  city: string;
  country: string;
}

/**
 * Walidacja invoice — duplikat z CheckoutForm.validateInvoice ale lokalny
 * w UnifiedCheckout. Defensywnie wywoływana przed `proceedWithPayment` —
 * gdyby UI nie zwalidował (race condition, edit fields a then click pay),
 * server-side validation w `toStripeMetadata` byłby też OK ale tu blokujemy
 * z lepszym UX (highlight pola via callback do parent + error inline).
 */
function validateInvoiceProp(
  data: InvoiceDataProp
): { field: string; message: string } | null {
  if (!data.invoiceRequested) return null;
  if (!data.addressLine1.trim()) return { field: "addressLine1", message: "Adres jest wymagany." };
  if (!data.postalCode.trim()) return { field: "postalCode", message: "Kod pocztowy jest wymagany." };
  if (data.country === "PL" && !/^\d{2}-\d{3}$/.test(data.postalCode.trim())) {
    return { field: "postalCode", message: "Format kodu pocztowego w Polsce: XX-XXX." };
  }
  if (!data.city.trim()) return { field: "city", message: "Miasto jest wymagane." };
  // 47U: pola firmy ZAWSZE wymagane (invoiceType zawsze 'company').
  if (!data.companyName.trim()) return { field: "companyName", message: "Nazwa firmy jest wymagana." };
  if (!data.nip.trim()) return { field: "nip", message: "Numer NIP/VAT jest wymagany." };
  if (data.country === "PL") {
    if (!/^\d{10}$/.test(data.nip.trim())) return { field: "nip", message: "NIP w Polsce to dokładnie 10 cyfr." };
    if (!isValidNipPl(data.nip.trim())) return { field: "nip", message: "Niepoprawny NIP — checksum fail." };
  }
  return null;
}

interface UnifiedCheckoutProps {
  /** Kwota końcowa (po voucherze) — pokazywana na przycisku. */
  total: number;
  currency: string;
  guestData: GuestData;
  guestFormValid: boolean;
  listingId: string;
  listingName: string;
  listingSlug: string;
  checkin: string;
  checkout: string;
  guests: number;
  voucherCode: string | null;
  /** Cena samego pobytu w PLN (bez sprzątania, przed rabatem). Idzie do create-intent. */
  accommodationPrice: number;
  /** Opłata za sprzątanie w PLN. 0 jeśli brak. Idzie do create-intent. */
  cleaningFee: number;
  /** ISO timestamp pierwszego zaznaczenia terms checkboxa; null jeśli nieklikany. */
  termsAcceptedAt: string | null;
  /** Pola faktury VAT (Sub-faza 47G #47). Gdy invoiceRequested=false, reszta ignorowana. */
  invoiceData: InvoiceDataProp;
  /** Callback wywoływany przy walidacji invoice — pozwala parent (CheckoutForm)
   * przewinąć do sekcji faktury i podświetlić błędne pole. */
  onInvoiceValidationError?: (err: { field: string; message: string }) => void;
  /**
   * Sub-faza #11 — opcjonalne utworzenie konta podczas rezerwacji.
   * Gdy `createAccount=true`, backend przy create-intent: sprawdzi czy email
   * już zarejestrowany (jeśli tak → 409), inaczej utworzy user + welcome
   * voucher + ustawi session cookie. Hasło wysyłane jest plaintext przez
   * HTTPS (jak w `/api/auth/register`) — backend hashuje przez bcrypt.
   * Gdy createAccount=false, hasło ignored.
   */
  createAccount: boolean;
  password: string;
  /**
   * Early/Late check-in (Sub-faza FAZA 6 — feature 2026-05-27).
   * Liczba godzin wcześniejszego/późniejszego meldowania wybrana przez klienta
   * w `EarlyLateCheckinPicker`. 0 = standard (16:00 / 11:00). Default w parent: 0.
   * Wartości > 0 są wysyłane w body create-intent (backend doliczy do totalGr).
   */
  earlyCheckinHours: number;
  lateCheckoutHours: number;
}

/**
 * Unified checkout — Express Checkout (Apple Pay/Google Pay/Link)
 * + standardowy PaymentElement (karta, BLIK, P24) + jeden submit.
 *
 * Flow:
 *   1. PaymentElement i ExpressCheckoutElement renderowane od razu
 *      (bez potrzeby tworzenia PaymentIntent z góry).
 *   2. User klika Apple Pay LUB wpisuje kartę i klika "Zarezerwuj i zapłać".
 *   3. Walidacja formularza gościa (jeśli nie wypełniony — error i przewinięcie
 *      do góry).
 *   4. `elements.submit()` — Stripe waliduje wpisane dane.
 *   5. POST /api/booking/create-intent — server tworzy PI z metadata, voucher
 *      jest weryfikowany i applied server-side.
 *   6. `stripe.confirmPayment()` — finalizacja, Stripe robi redirect na
 *      /rezerwacja/sukces.
 *
 * Skrócenie kliknięć: stary flow miał "Przejdź do płatności" + "Zapłać"
 * (2 kliki). Nowy ma jeden "Zarezerwuj i zapłać". Plus 1-tap pay przez
 * Apple/Google Pay dla mobile users.
 */
export function UnifiedCheckout({
  total,
  currency,
  guestData,
  guestFormValid,
  listingId,
  listingName,
  listingSlug,
  checkin,
  checkout,
  guests,
  voucherCode,
  accommodationPrice,
  cleaningFee,
  termsAcceptedAt,
  invoiceData,
  onInvoiceValidationError,
  createAccount,
  password,
  earlyCheckinHours,
  lateCheckoutHours,
}: UnifiedCheckoutProps) {
  const stripe = useStripe();
  const elements = useElements();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const returnUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/rezerwacja/sukces?listing=${encodeURIComponent(listingSlug)}`
      : "";

  /**
   * Wspólny flow konfirmacji — używany zarówno przez submit standardowego
   * formularza (PaymentElement) jak i przez ExpressCheckoutElement.onConfirm.
   */
  const proceedWithPayment = async (): Promise<{
    ok: boolean;
    error?: string;
  }> => {
    if (!stripe || !elements) {
      return { ok: false, error: "Stripe nie jest gotowy" };
    }

    // 1a. Walidacja faktury (Sub-faza 47G #47) — przed submit Stripe Elements
    //     żeby nie marnować czasu na walidację karty gdy invoice ma błąd.
    //     Callback do parent (CheckoutForm) pozwala przewinąć + highlight pola.
    const invoiceError = validateInvoiceProp(invoiceData);
    if (invoiceError) {
      if (onInvoiceValidationError) onInvoiceValidationError(invoiceError);
      return { ok: false, error: `Faktura: ${invoiceError.message}` };
    }

    // 1b. elements.submit() — Stripe waliduje dane wpisane w PaymentElement.
    //     Express Checkout (Apple Pay) sam to robi wewnętrznie, ale wywołanie
    //     submit() tutaj jest bezpieczne i wymagane przed confirmPayment.
    const { error: submitError } = await elements.submit();
    if (submitError) {
      return {
        ok: false,
        error: submitError.message || "Błąd walidacji danych płatności",
      };
    }

    // 2. Create PaymentIntent on demand — wraz z guest data + voucher.
    //    Voucher jest weryfikowany server-side (security: nie ufamy klientowi
    //    co do procentu zniżki).
    const res = await fetch("/api/booking/create-intent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        listing_id: listingId,
        listing_name: listingName,
        apartment_slug: listingSlug,
        checkin,
        checkout,
        guests,
        accommodation_price: accommodationPrice,
        cleaning_fee: cleaningFee || undefined,
        currency,
        voucher_code: voucherCode,
        guest: {
          firstName: guestData.firstName.trim(),
          lastName: guestData.lastName.trim(),
          email: guestData.email.trim(),
          phone: guestData.phone.trim(),
          notes: guestData.notes.trim(),
        },
        terms_accepted_at: termsAcceptedAt,
        // Faktura VAT — nested obiekt zgodnie z konwencją chillinlodz.
        // 47U: invoiceType zawsze 'company', pola firmy zawsze wysyłane
        // (validateInvoiceProp już sprawdził że są wypełnione).
        invoice: invoiceData.invoiceRequested
          ? {
              invoiceRequested: true,
              invoiceType: invoiceData.invoiceType, // zawsze 'company' po 47U
              invoiceCompanyName: invoiceData.companyName.trim(),
              invoiceNip: invoiceData.nip.trim(),
              invoiceAddressLine1: invoiceData.addressLine1.trim(),
              invoiceAddressLine2:
                invoiceData.addressLine2.trim() || undefined,
              invoicePostalCode: invoiceData.postalCode.trim(),
              invoiceCity: invoiceData.city.trim(),
              invoiceCountry: invoiceData.country,
            }
          : { invoiceRequested: false },
        // Sub-faza #11 — opcjonalne utworzenie konta. Hasło wysyłane
        // TYLKO gdy createAccount=true (defensywnie nie wysyłamy
        // przypadkowo). Backend hashuje przez bcrypt.
        ...(createAccount
          ? { createAccount: true, password }
          : { createAccount: false }),
        // Early/Late check-in (FAZA 6) — wysyłamy TYLKO gdy klient wybrał
        // godziny > 0. Backend (create-intent FAZA 4) waliduje + doliczy
        // do totalGr + zapisze 6 pól do Stripe metadata (schema v1.2).
        ...(earlyCheckinHours > 0 ? { earlyCheckinHours } : {}),
        ...(lateCheckoutHours > 0 ? { lateCheckoutHours } : {}),
      }),
    });

    const d = await res.json();
    if (!res.ok || !d.clientSecret) {
      // Sub-faza #11 — dedykowany komunikat dla "email już zarejestrowany".
      // Klient widzi przyjazną wiadomość zamiast generic error.
      // Backend zwraca code='EMAIL_ALREADY_REGISTERED' przy 409.
      if (d.code === "EMAIL_ALREADY_REGISTERED") {
        return {
          ok: false,
          error:
            d.error ||
            "Konto z tym emailem już istnieje. Zaloguj się i kontynuuj rezerwację (link do logowania w prawym górnym rogu strony).",
        };
      }
      return { ok: false, error: d.error || `HTTP ${res.status}` };
    }

    // 3. Confirm payment — Stripe robi redirect na return_url po sukcesie.
    //    3DS / BLIK confirmation modale są zarządzane przez Stripe wewnętrznie.
    const { error: confirmError } = await stripe.confirmPayment({
      elements,
      clientSecret: d.clientSecret,
      confirmParams: { return_url: returnUrl },
    });

    if (confirmError) {
      return {
        ok: false,
        error: confirmError.message || "Płatność nie powiodła się",
      };
    }
    return { ok: true };
  };

  /** Walidacja formularza gościa przed submit. */
  const getValidationError = (): string | null => {
    if (!guestFormValid) {
      return "Uzupełnij dane kontaktowe i zaakceptuj regulamin powyżej.";
    }
    if (!termsAcceptedAt) {
      return "Zaznacz akceptację regulaminu i polityki prywatności.";
    }
    if (total <= 0) {
      return "Kwota rezerwacji jest nieprawidłowa.";
    }
    return null;
  };

  /** Handler dla głównego przycisku "Zarezerwuj i zapłać". */
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const validationError = getValidationError();
    if (validationError) {
      setError(validationError);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    setSubmitting(true);
    setError(null);

    const result = await proceedWithPayment();
    if (!result.ok) {
      setError(result.error || "Płatność nie powiodła się");
      setSubmitting(false);
    }
    // Sukces → Stripe redirects to return_url
  };

  /** Handler kliknięcia Express Checkout (Apple Pay etc.) — guard przed
   *  otwarciem wallet'u jeśli formularz gościa nie wypełniony. */
  const handleExpressClick = (
    event: StripeExpressCheckoutElementClickEvent
  ) => {
    const validationError = getValidationError();
    if (validationError) {
      setError(validationError);
      window.scrollTo({ top: 0, behavior: "smooth" });
      // Nie wywołujemy event.resolve() — wallet się nie otworzy
      return;
    }
    // OK — pozwól otworzyć wallet z domyślnymi opcjami
    event.resolve({});
  };

  /** Handler po kliknięciu "Zapłać" w Apple Pay / Google Pay. */
  const handleExpressConfirm = async (
    _event: StripeExpressCheckoutElementConfirmEvent
  ) => {
    setSubmitting(true);
    setError(null);

    const result = await proceedWithPayment();
    if (!result.ok) {
      setError(result.error || "Płatność nie powiodła się");
      setSubmitting(false);
    }
    // Sukces → Stripe redirects
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Express Checkout — Apple Pay / Google Pay / Link.
          Renderuje się TYLKO jeśli urządzenie / przeglądarka wspiera
          (Apple Pay tylko na Apple devices, Google Pay na Chrome/Android). */}
      <div>
        <ExpressCheckoutElement
          onClick={handleExpressClick}
          onConfirm={handleExpressConfirm}
          options={{
            buttonHeight: 48,
            paymentMethods: {
              applePay: "always",
              googlePay: "always",
            },
          }}
        />
      </div>

      {/* Divider — "lub zapłać kartą" */}
      <div className="relative my-2">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-neutral-200"></div>
        </div>
        <div className="relative flex justify-center">
          <span className="bg-white px-3 text-[11px] text-neutral-400 uppercase tracking-wider">
            lub zapłać innym sposobem
          </span>
        </div>
      </div>

      {/* Standard PaymentElement (karta + BLIK po aktywacji 2026-05-27).
          P24 wyłączone (decyzja Daniela: branża accommodation nie wspierana).
          BLIK pierwszy w kolejności — preferowane dla polskich klientów (~70% trafficu chillin).

          defaultValues.billingDetails.address.country = "PL" (2026-05-27):
          KRYTYCZNE dla BLIK detection — Stripe Elements nie pokazuje BLIK gdy
          nie wie że klient jest z Polski. Geo IP (localhost na dev) + currency PLN
          + locale PL nie wystarczają. Explicit country="PL" → BLIK się pojawia.
          Plus na produkcji to też przyspiesza loading bo Stripe nie musi czekać
          na browser geo detection. */}
      <PaymentElement
        options={{
          layout: { type: "tabs", defaultCollapsed: false },
          paymentMethodOrder: ["blik", "card"],
          defaultValues: {
            billingDetails: {
              address: {
                country: "PL",
              },
            },
          },
        }}
      />

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3">
          <AlertCircle
            size={16}
            className="text-red-500 mt-0.5 flex-shrink-0"
          />
          <div className="text-xs text-red-700">{error}</div>
        </div>
      )}

      <button
        type="submit"
        disabled={!stripe || submitting}
        className={`w-full rounded-lg py-3.5 text-sm font-semibold text-white transition-all flex items-center justify-center gap-2 ${
          !stripe || submitting
            ? "bg-neutral-300 cursor-not-allowed"
            : "bg-brand-dark hover:bg-neutral-800 active:scale-[0.99]"
        }`}
      >
        {submitting ? (
          <>
            <Loader2 size={16} className="animate-spin" />
            Przetwarzanie płatności…
          </>
        ) : (
          <>
            <Lock size={14} />
            Zarezerwuj i zapłać {total} {currency}
            {IS_TEST_MODE && (
              <span className="ml-1 rounded bg-amber-300 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                TEST
              </span>
            )}
          </>
        )}
      </button>

      <p className="text-center text-xs text-neutral-500">
        Twoje dane karty są przetwarzane przez Stripe i nigdy nie trafiają na
        nasze serwery.
      </p>
    </form>
  );
}
