"use client";

import { useCallback, useMemo, useState } from "react";
import {
  EmbeddedCheckoutProvider,
  EmbeddedCheckout,
} from "@stripe/react-stripe-js";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Users,
  Moon,
  CheckCircle2,
} from "lucide-react";

/**
 * Dane oferty przekazywane do panelu (bez wrażliwych pól). Kwoty w groszach.
 */
export interface OfferPublicData {
  token: string;
  apartmentName: string;
  checkin: string;
  checkout: string;
  nights: number;
  guests: number;
  regularNightlyAvgGr: number;
  promoNightlyGr: number;
  promoAccommodationGr: number;
  cleaningFeeGr: number;
  extras: { name: string; amountGr: number }[];
  regularTotalGr: number;
  promoTotalGr: number;
  currency: string;
  customerFirstName: string;
  customerLastName: string;
  customerEmail: string;
  customerPhone: string | null;
  invoiceRequested: boolean;
  companyName: string | null;
  nip: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  postalCode: string | null;
  city: string | null;
}

const stripePromise: Promise<Stripe | null> = loadStripe(
  process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || "",
);

const fmtGr = (gr: number) =>
  (gr / 100).toLocaleString("pl-PL", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const fmtDate = (iso: string) => {
  try {
    return new Date(iso + "T00:00:00").toLocaleDateString("pl-PL", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    });
  } catch {
    return iso;
  }
};

export function OfferCheckoutPanel({ offer }: { offer: OfferPublicData }) {
  const [step, setStep] = useState<"details" | "payment">("details");

  const [firstName, setFirstName] = useState(offer.customerFirstName);
  const [lastName, setLastName] = useState(offer.customerLastName);
  const [email, setEmail] = useState(offer.customerEmail);
  const [phone, setPhone] = useState(offer.customerPhone ?? "");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [termsAcceptedAt, setTermsAcceptedAt] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const savingsGr = Math.max(0, offer.regularTotalGr - offer.promoTotalGr);
  const nightsLabel =
    offer.nights === 1 ? "noc" : offer.nights < 5 ? "noce" : "nocy";

  const requestBody = useMemo(
    () => ({
      token: offer.token,
      guest: {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim(),
        phone: phone.trim(),
      },
      terms_accepted_at: termsAcceptedAt ?? new Date().toISOString(),
    }),
    [offer.token, firstName, lastName, email, phone, termsAcceptedAt],
  );

  function handleProceed() {
    setFormError(null);
    if (!firstName.trim() || !lastName.trim()) {
      setFormError("Podaj imię i nazwisko.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFormError("Podaj prawidłowy adres email.");
      return;
    }
    if (!acceptedTerms) {
      setFormError("Zaakceptuj regulamin i politykę prywatności.");
      return;
    }
    setTermsAcceptedAt(new Date().toISOString());
    setStep("payment");
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-8 items-start">
      {/* ── Lewa kolumna: dane / płatność ───────────────────────────── */}
      <div className="order-2 lg:order-1">
        {step === "details" && (
          <div className="rounded-2xl border border-neutral-200 bg-white p-6 space-y-5">
            <div>
              <h2 className="text-lg font-semibold text-brand-dark">
                Dane do rezerwacji
              </h2>
              <p className="text-sm text-neutral-500 mt-1">
                Sprawdź i w razie potrzeby popraw dane, a następnie przejdź do
                bezpiecznej płatności.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Imię">
                <input
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="form-input"
                />
              </Field>
              <Field label="Nazwisko">
                <input
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="form-input"
                />
              </Field>
              <Field label="Email">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="form-input"
                />
              </Field>
              <Field label="Telefon">
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="form-input"
                />
              </Field>
            </div>

            {offer.invoiceRequested && (
              <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-2">
                  Dane do faktury
                </p>
                <div className="text-sm text-neutral-700 leading-relaxed">
                  {offer.companyName && <p className="font-medium">{offer.companyName}</p>}
                  {offer.nip && <p>NIP: {offer.nip}</p>}
                  {offer.addressLine1 && <p>{offer.addressLine1}</p>}
                  {offer.addressLine2 && <p>{offer.addressLine2}</p>}
                  {(offer.postalCode || offer.city) && (
                    <p>
                      {offer.postalCode} {offer.city}
                    </p>
                  )}
                </div>
              </div>
            )}

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-neutral-300 text-brand-dark focus:ring-brand-dark"
              />
              <span className="text-sm text-neutral-600 leading-relaxed">
                Akceptuję{" "}
                <a
                  href="/regulamin"
                  target="_blank"
                  className="underline hover:text-brand-dark"
                >
                  regulamin
                </a>{" "}
                oraz{" "}
                <a
                  href="/polityka-prywatnosci"
                  target="_blank"
                  className="underline hover:text-brand-dark"
                >
                  politykę prywatności
                </a>
                .
              </span>
            </label>

            {formError && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                <AlertCircle size={16} className="mt-0.5 shrink-0" />
                {formError}
              </div>
            )}

            <button
              type="button"
              onClick={handleProceed}
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-brand-dark px-6 py-3.5 text-sm font-medium text-white hover:bg-neutral-700 transition-colors"
            >
              Przejdź do płatności
              <ArrowRight size={16} />
            </button>
          </div>
        )}

        {step === "payment" && (
          <OfferPaymentStep
            requestBody={requestBody}
            onBack={() => setStep("details")}
          />
        )}
      </div>

      {/* ── Prawa kolumna: podsumowanie oferty ──────────────────────── */}
      <aside className="order-1 lg:order-2 lg:sticky lg:top-24">
        <div className="rounded-2xl border border-neutral-200 bg-white overflow-hidden">
          <div className="bg-brand-dark px-6 py-5 text-white">
            <p className="text-xs uppercase tracking-wider text-white/50 mb-1">
              Oferta indywidualna
            </p>
            <h3 className="text-lg font-semibold leading-snug">
              {offer.apartmentName}
            </h3>
          </div>

          <div className="px-6 py-5 space-y-3 text-sm">
            <div className="flex items-center gap-2 text-neutral-600">
              <CalendarDays size={15} className="text-neutral-400" />
              {fmtDate(offer.checkin)} → {fmtDate(offer.checkout)}
            </div>
            <div className="flex items-center gap-4 text-neutral-600">
              <span className="flex items-center gap-2">
                <Moon size={15} className="text-neutral-400" />
                {offer.nights} {nightsLabel}
              </span>
              <span className="flex items-center gap-2">
                <Users size={15} className="text-neutral-400" />
                {offer.guests} gości
              </span>
            </div>

            <div className="border-t border-neutral-100 pt-3 space-y-2">
              <Row
                label={`Nocleg (${offer.nights} × ${fmtGr(offer.promoNightlyGr)} ${offer.currency})`}
                value={`${fmtGr(offer.promoAccommodationGr)} ${offer.currency}`}
              />
              {offer.regularNightlyAvgGr > offer.promoNightlyGr && (
                <p className="text-xs text-neutral-400">
                  Cena standardowa: {fmtGr(offer.regularNightlyAvgGr)} {offer.currency}/noc
                </p>
              )}
              {offer.cleaningFeeGr > 0 && (
                <Row
                  label="Sprzątanie końcowe"
                  value={`${fmtGr(offer.cleaningFeeGr)} ${offer.currency}`}
                />
              )}
              {offer.extras.map((ex, i) => (
                <Row
                  key={i}
                  label={ex.name}
                  value={`${fmtGr(ex.amountGr)} ${offer.currency}`}
                />
              ))}
            </div>

            {savingsGr > 0 && (
              <div className="flex items-center gap-2 rounded-lg bg-green-50 border border-green-100 px-3 py-2 text-sm text-green-700">
                <CheckCircle2 size={15} />
                Oszczędzasz {fmtGr(savingsGr)} {offer.currency}
              </div>
            )}

            <div className="border-t border-neutral-200 pt-3 flex items-end justify-between">
              <span className="text-sm font-medium text-neutral-600">
                Do zapłaty
              </span>
              <span className="text-2xl font-semibold text-brand-dark">
                {fmtGr(offer.promoTotalGr)} {offer.currency}
              </span>
            </div>
            {savingsGr > 0 && (
              <p className="text-right text-xs text-neutral-400 line-through">
                {fmtGr(offer.regularTotalGr)} {offer.currency}
              </p>
            )}
          </div>
        </div>
      </aside>

      <style jsx>{`
        :global(.form-input) {
          width: 100%;
          border-radius: 0.75rem;
          border: 1px solid #e5e5e5;
          padding: 0.55rem 0.75rem;
          font-size: 0.875rem;
          color: #1f2937;
          outline: none;
          transition: border-color 0.15s;
        }
        :global(.form-input:focus) {
          border-color: #4a4a4a;
        }
      `}</style>
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="block text-xs font-medium text-neutral-500 mb-1.5">
        {label}
      </label>
      {children}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="text-neutral-600">{label}</span>
      <span className="text-neutral-900 font-medium whitespace-nowrap">{value}</span>
    </div>
  );
}

/**
 * Krok płatności — mountuje Stripe Embedded Checkout posting token oferty.
 * Wzorowany na EmbeddedCheckoutPanel (rezerwacja standardowa).
 */
function OfferPaymentStep({
  requestBody,
  onBack,
}: {
  requestBody: unknown;
  onBack: () => void;
}) {
  const [fetchError, setFetchError] = useState<string | null>(null);

  const fetchClientSecret = useCallback(async (): Promise<string> => {
    setFetchError(null);
    let res: Response;
    try {
      res = await fetch("/api/offer/create-checkout-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      });
    } catch (e) {
      const msg = `Błąd połączenia: ${(e as Error).message}`;
      setFetchError(msg);
      throw new Error(msg);
    }
    // Czytamy jako tekst i dopiero próbujemy sparsować — gdy serwer zwróci
    // nie-JSON (np. stronę błędu 500), pokażemy treść zamiast ogólnego błędu Stripe.
    const text = await res.text();
    let data: { clientSecret?: string; error?: string } | null = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!res.ok || !data?.clientSecret) {
      const msg =
        data?.error ||
        `Błąd ${res.status}: ${(text || "pusta odpowiedź serwera").slice(0, 300)}`;
      setFetchError(msg);
      throw new Error(msg);
    }
    return data.clientSecret as string;
  }, [requestBody]);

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
          <AlertCircle size={18} className="text-red-500 mt-0.5 flex-shrink-0" />
          <div className="text-sm text-red-700">
            <p className="font-semibold mb-1">Nie udało się przygotować płatności</p>
            <p className="leading-relaxed">{fetchError}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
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
      <div className="pb-12">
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
