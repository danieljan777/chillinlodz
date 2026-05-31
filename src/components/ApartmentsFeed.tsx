import Link from "next/link";
import { Briefcase } from "lucide-react";
import { FeaturedScroller } from "./FeaturedScroller";
import { getListings } from "../lib/hostify";
import {
  getStrictFeaturedListings,
  getFeaturedListings,
  getCrewApartments,
} from "../lib/listing-badges";

/**
 * Server Component odpowiedzialny za pobranie danych z Hostify i wyrenderowanie
 * sekcji "Wyróżnione apartamenty" + "Apartamenty dla ekip".
 *
 * Dlaczego osobny komponent?
 * ---------------------------
 * getListings() przy cache miss (co 5 min) zajmuje ~3-4s (Hostify API + BCom ratings).
 * Gdy ta logika była bezpośrednio w page.tsx, CAŁY SSR strony czekał na dane —
 * łącznie z <h1> i SearchBarem. PSI mierzył Render Delay ~4130ms na h1.
 *
 * Teraz page.tsx opakowuje ten komponent w <Suspense fallback={<ApartmentsSkeleton />}>.
 * React streamuje <h1> + hero natychmiast (FCP ~1.1s), a apartamenty dochodzą osobno
 * gdy dane wrócą z API. LCP element (h1) nie czeka na Hostify.
 */
export async function ApartmentsFeed() {
  const apartments = await getListings();

  const featured = getStrictFeaturedListings(apartments);
  const featuredFinal =
    featured.length > 0 ? featured : getFeaturedListings(apartments, 4);

  const crewApartments = getCrewApartments(apartments);

  return (
    <>
      {/* ── Featured Apartments ─────────────────────────── */}
      <section className="py-20 md:py-28">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          <div className="text-center mb-14">
            <h2 className="text-3xl md:text-4xl text-brand-dark">
              Wyróżnione apartamenty
            </h2>
            <p className="mt-4 text-neutral-500 max-w-xl mx-auto">
              Najwyżej oceniane przez gości na Booking.com. Statystycznie
              potwierdzona jakość — minimum 20 opinii i średnia 9.0/10.
            </p>
          </div>

          <FeaturedScroller apartments={featuredFinal} />

          <div className="mt-12 text-center">
            <Link
              href="/apartamenty"
              className="inline-block rounded-sm border border-brand-dark px-8 py-3 text-sm font-medium text-brand-dark transition-all hover:bg-brand-dark hover:text-white"
            >
              Zobacz wszystkie apartamenty
            </Link>
          </div>
        </div>
      </section>

      {/* ── Crew Apartments — B2B segment ──────────────────
          Apartamenty dla ekip pracowniczych. Pokazuje się TYLKO gdy
          mamy ≥1 apartament 8+ osób. */}
      {crewApartments.length > 0 && (
        <section className="bg-[#faf6f1] py-20 md:py-28">
          <div className="mx-auto max-w-7xl px-6 lg:px-8">
            <div className="text-center mb-14">
              <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-brand-warm/20 mb-5">
                <Briefcase size={26} className="text-brand-warm" />
              </div>
              <h2 className="text-3xl md:text-4xl text-brand-dark">
                Apartamenty dla ekip
              </h2>
              <p className="mt-4 text-neutral-500 max-w-2xl mx-auto leading-relaxed">
                Komfortowe noclegi dla 8 lub więcej osób — idealne dla ekip
                pracowniczych, monterów i delegacji firmowych przyjeżdżających
                do Łodzi na kontrakty. Pełna kuchnia, parking, faktura VAT
                — wszystko czego potrzebujesz na dłuższy pobyt.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-neutral-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-brand-warm"></span>
                  Faktura VAT
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-brand-warm"></span>
                  Pełne wyposażenie kuchni
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-brand-warm"></span>
                  Self check-in 24/7
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-brand-warm"></span>
                  Rabaty na dłuższe pobyty
                </span>
              </div>
            </div>

            <FeaturedScroller apartments={crewApartments} />

            <div className="mt-12 text-center">
              <p className="text-sm text-neutral-500 mb-4">
                Potrzebujesz indywidualnej oferty dla zespołu?
              </p>
              <Link
                href="/kontakt"
                className="inline-flex items-center gap-2 rounded-sm border border-brand-dark px-8 py-3 text-sm font-medium text-brand-dark transition-all hover:bg-brand-dark hover:text-white"
              >
                Zapytaj o ofertę grupową
              </Link>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
