import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { getListingBySlug } from "../../../lib/hostify";
import { CheckoutForm } from "../../../components/CheckoutForm";
import { getCurrentUser } from "../../../lib/auth";
import { getActiveVoucherForUser } from "../../../lib/voucher";

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    checkin?: string;
    checkout?: string;
    guests?: string;
    quantity?: string;
  }>;
}

export const metadata: Metadata = {
  title: "Rezerwacja",
  robots: { index: false, follow: false },
};

export default async function CheckoutPage({
  params,
  searchParams,
}: PageProps) {
  const { slug } = await params;
  const sp = await searchParams;

  const apartment = await getListingBySlug(slug);
  if (!apartment) notFound();

  const checkin = sp.checkin || "";
  const checkout = sp.checkout || "";
  const guests = Math.max(1, Number(sp.guests) || 2);
  // Multi-Unit: ile studiów/jednostek (z BookingWidget). Domyślnie 1.
  const quantity = Math.max(1, Number(sp.quantity) || 1);

  // Voucher pre-fill: jeśli gość jest zalogowany, pobieramy jego aktywny
  // voucher i przekazujemy do CheckoutForm. Niezalogowani goście NIE
  // dostają tej informacji w SSR HTML — chronimy parity przed botami BCom.
  const currentUser = await getCurrentUser();
  const activeVoucher = currentUser
    ? getActiveVoucherForUser(currentUser.id)
    : null;

  // Sanity check — if dates missing, redirect back to listing.
  if (!checkin || !checkout) {
    return (
      <div className="pt-28 min-h-screen bg-neutral-50">
        <div className="mx-auto max-w-2xl px-6 py-12 text-center">
          <h1 className="text-2xl text-brand-dark mb-3">
            Brak wybranych dat
          </h1>
          <p className="text-neutral-500 mb-6">
            Wróć do strony apartamentu i wybierz daty pobytu.
          </p>
          <Link
            href={`/apartamenty/${apartment.slug}`}
            className="inline-flex items-center gap-2 rounded-full bg-brand-dark px-6 py-3 text-sm font-medium text-white hover:bg-neutral-700 transition-colors"
          >
            <ChevronLeft size={16} />
            Wróć do apartamentu
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="pt-20 min-h-screen bg-neutral-50">
      <div className="mx-auto max-w-6xl px-6 py-8 lg:px-8">
        <Link
          href={`/apartamenty/${apartment.slug}`}
          className="inline-flex items-center gap-1 text-sm text-neutral-600 hover:text-brand-dark transition-colors mb-6"
        >
          <ChevronLeft size={16} />
          Wróć do apartamentu
        </Link>

        <h1 className="text-3xl md:text-4xl text-brand-dark mb-8">
          Potwierdź i zapłać
        </h1>

        <CheckoutForm
          apartment={apartment}
          checkin={checkin}
          checkout={checkout}
          guests={guests}
          quantity={quantity}
          currentUser={
            currentUser
              ? {
                  firstName: currentUser.firstName,
                  lastName: currentUser.lastName,
                  email: currentUser.email,
                  phone: currentUser.phone,
                }
              : null
          }
          activeVoucher={
            activeVoucher
              ? {
                  code: activeVoucher.code,
                  percentage: activeVoucher.percentage,
                }
              : null
          }
        />
      </div>
    </div>
  );
}
