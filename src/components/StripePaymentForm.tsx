"use client";

import { useState } from "react";
import {
  PaymentElement,
  useStripe,
  useElements,
} from "@stripe/react-stripe-js";
import { Loader2, AlertCircle, Lock } from "lucide-react";

const IS_TEST_MODE = (
  process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || ""
).startsWith("pk_test_");

interface StripePaymentFormProps {
  amount: number;
  currency: string;
  listingSlug: string;
}

/**
 * Renders Stripe's PaymentElement (cards + BLIK + Apple/Google Pay + …)
 * and handles the confirm flow. On success, Stripe redirects the user to
 * `${origin}/rezerwacja/sukces?payment_intent=...&payment_intent_client_secret=...`.
 */
export function StripePaymentForm({
  amount,
  currency,
  listingSlug,
}: StripePaymentFormProps) {
  const stripe = useStripe();
  const elements = useElements();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stripe || !elements) return;

    setSubmitting(true);
    setError(null);

    const result = await stripe.confirmPayment({
      elements,
      confirmParams: {
        return_url: `${window.location.origin}/rezerwacja/sukces?listing=${encodeURIComponent(listingSlug)}`,
      },
    });

    // If we get here, there was an error (otherwise Stripe redirects).
    if (result.error) {
      setError(result.error.message || "Błąd płatności");
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <PaymentElement
        options={{
          layout: { type: "tabs", defaultCollapsed: false },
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
            Zapłać {amount} {currency}
            {IS_TEST_MODE && (
              <span className="ml-1 rounded bg-amber-300 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                TEST
              </span>
            )}
          </>
        )}
      </button>

      <p className="text-center text-xs text-neutral-500">
        Twoje dane karty są przetwarzane przez Stripe i nigdy nie trafiają
        na nasze serwery.
      </p>
    </form>
  );
}
