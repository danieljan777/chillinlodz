import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { ChevronLeft, Calendar } from "lucide-react";
import { getCurrentUser } from "../../../lib/auth";

export const metadata: Metadata = {
  title: "Moje rezerwacje",
  robots: { index: false, follow: false },
};

export default async function ReservationsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  // Świadomy placeholder: Hostify reservations endpoint nie daje dziś taniego
  // filtrowania po emailu, więc nie pobieramy pełnej historii rezerwacji w SSR.
  // Widok zostaje ukryty przed indeksacją i gotowy na przyszły lokalny cache.
  const reservations: never[] = [];

  return (
    <div className="pt-24 min-h-screen bg-neutral-50 pb-16">
      <div className="mx-auto max-w-3xl px-6 py-8 lg:px-8">
        <Link
          href="/konto"
          className="inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-brand-dark transition-colors mb-6"
        >
          <ChevronLeft size={16} />
          Moje konto
        </Link>

        <h1 className="text-3xl md:text-4xl text-brand-dark mb-2">
          Moje rezerwacje
        </h1>
        <p className="text-neutral-500 mb-8">
          Twoje pobyty w apartamentach Chill In Łódź.
        </p>

        {reservations.length === 0 && (
          <div className="rounded-2xl border border-neutral-200 bg-white p-12 text-center">
            <Calendar size={32} className="mx-auto mb-3 text-neutral-300" />
            <p className="text-neutral-600 mb-2">
              Nie masz jeszcze żadnych rezerwacji.
            </p>
            <p className="text-xs text-neutral-400 mb-6">
              Lista rezerwacji zostanie podpięta do Hostify w kolejnym etapie —
              wszystkie Twoje pobyty pojawią się tutaj automatycznie po
              skojarzeniu po adresie email.
            </p>
            <Link
              href="/apartamenty"
              className="inline-flex items-center gap-2 rounded-full bg-brand-dark px-5 py-2.5 text-sm font-medium text-white hover:bg-neutral-700 transition-colors"
            >
              Wybierz apartament
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
