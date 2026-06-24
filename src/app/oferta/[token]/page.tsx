import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Clock, Ban, CheckCircle2, ChevronLeft } from "lucide-react";
import {
  getOfferByToken,
  getOfferRedeemability,
  parseOfferExtras,
} from "../../../lib/offers";
import {
  OfferCheckoutPanel,
  type OfferPublicData,
} from "../../../components/OfferCheckoutPanel";

interface PageProps {
  params: Promise<{ token: string }>;
}

export const metadata: Metadata = {
  title: "Twoja oferta",
  robots: { index: false, follow: false },
};

export default async function OfferPage({ params }: PageProps) {
  const { token } = await params;

  const offer = getOfferByToken(token);
  if (!offer) notFound();

  const redeem = getOfferRedeemability(offer);

  // ── Oferta niedostępna (opłacona / anulowana / wygasła) ──────────
  if (!redeem.ok) {
    const icon =
      redeem.reason === "paid" ? (
        <CheckCircle2 size={32} className="text-green-500" />
      ) : redeem.reason === "cancelled" ? (
        <Ban size={32} className="text-red-400" />
      ) : (
        <Clock size={32} className="text-amber-500" />
      );
    const title =
      redeem.reason === "paid"
        ? "Oferta została już opłacona"
        : redeem.reason === "cancelled"
          ? "Oferta anulowana"
          : "Oferta wygasła";

    return (
      <div className="pt-28 min-h-screen bg-neutral-50">
        <div className="mx-auto max-w-xl px-6 py-12 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-white border border-neutral-200">
            {icon}
          </div>
          <h1 className="text-2xl text-brand-dark mb-3">{title}</h1>
          <p className="text-neutral-500 mb-8">{redeem.message}</p>
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-full bg-brand-dark px-6 py-3 text-sm font-medium text-white hover:bg-neutral-700 transition-colors"
          >
            <ChevronLeft size={16} />
            Strona główna
          </Link>
        </div>
      </div>
    );
  }

  // ── Oferta aktywna — render panelu ───────────────────────────────
  const offerData: OfferPublicData = {
    token: offer.token,
    apartmentName: offer.apartment_name,
    checkin: offer.checkin,
    checkout: offer.checkout,
    nights: offer.nights,
    guests: offer.guests,
    regularNightlyAvgGr: offer.regular_nightly_avg_gr,
    promoNightlyGr: offer.promo_nightly_gr,
    promoAccommodationGr: offer.promo_accommodation_gr,
    cleaningFeeGr: offer.cleaning_fee_gr,
    extras: parseOfferExtras(offer),
    regularTotalGr: offer.regular_total_gr,
    promoTotalGr: offer.promo_total_gr,
    currency: offer.currency,
    customerFirstName: offer.customer_first_name,
    customerLastName: offer.customer_last_name,
    customerEmail: offer.customer_email,
    customerPhone: offer.customer_phone,
    invoiceRequested: offer.invoice_requested === 1,
    companyName: offer.company_name,
    nip: offer.nip,
    addressLine1: offer.address_line1,
    addressLine2: offer.address_line2,
    postalCode: offer.postal_code,
    city: offer.city,
  };

  const expiryNote = offer.expires_at
    ? `Oferta ważna do ${new Date(offer.expires_at + "T00:00:00").toLocaleDateString("pl-PL", { day: "2-digit", month: "long", year: "numeric" })}.`
    : null;

  return (
    <div className="pt-20 min-h-screen bg-neutral-50">
      <div className="mx-auto max-w-6xl px-6 py-8 lg:px-8">
        <div className="mb-8">
          <h1 className="text-3xl md:text-4xl text-brand-dark">
            Specjalna oferta dla Ciebie
          </h1>
          <p className="text-neutral-500 mt-2">
            Przygotowaliśmy dla Ciebie indywidualną propozycję pobytu.
            {expiryNote ? ` ${expiryNote}` : ""}
          </p>
        </div>

        <OfferCheckoutPanel offer={offerData} />
      </div>
    </div>
  );
}
