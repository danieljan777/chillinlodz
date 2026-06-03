import type { Metadata } from "next";
import { Award } from "lucide-react";
import { getListings, getStayInfo, type StayInfo } from "../../lib/hostify";
import { ApartmentsBrowser } from "../../components/ApartmentsBrowser";
import { SearchBar } from "../../components/SearchBar";
import { ActiveFiltersBanner } from "../../components/ActiveFiltersBanner";
import { FeaturedScroller } from "../../components/FeaturedScroller";
import {
  getStrictFeaturedListings,
  getFeaturedListings,
} from "../../lib/listing-badges";

export const metadata: Metadata = {
  title: "Apartamenty na wynajem w Łodzi",
  description:
    "Przeglądaj nasze luksusowe apartamenty na wynajem krótkoterminowy w Łodzi. Ponad 20 lokali w najlepszych lokalizacjach. Sprawdź dostępność i ceny.",
  alternates: {
    canonical: "https://chillinlodz.pl/apartamenty",
  },
};

interface SearchParams {
  checkin?: string;
  checkout?: string;
  guests?: string;
}

/** Quick sanity check on YYYY-MM-DD strings before sending them to Hostify. */
const isIsoDate = (s: string | undefined): s is string =>
  typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

export default async function ApartamentyPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const checkin = isIsoDate(params.checkin) ? params.checkin : undefined;
  const checkout = isIsoDate(params.checkout) ? params.checkout : undefined;
  const guests =
    params.guests && /^\d+$/.test(params.guests)
      ? Math.max(1, Math.min(20, parseInt(params.guests, 10)))
      : undefined;

  // Validate date order — checkout must be strictly after checkin.
  const datesValid =
    checkin && checkout
      ? new Date(checkin + "T00:00:00") < new Date(checkout + "T00:00:00")
      : false;

  // Step 1 — pull every listing (cached 5 min).
  const allApartments = await getListings();

  // Step 2 — narrow by guest capacity (cheap, no network).
  let filtered = guests
    ? allApartments.filter((apt) => apt.maxGuests >= guests)
    : allApartments;

  // Step 3 — narrow by availability + compute total stay price.
  // Jeden fetch /calendar per apartament (cached 5 min) służy obu celom:
  //   (a) sprawdzeniu czy WSZYSTKIE noce są wolne
  //   (b) zsumowaniu cen per noc + dodaniu cleaning fee
  // Mapa `priceByListingId` jest potem propagowana w dół do kart, żeby
  // pokazać "X PLN za 3 noce" zamiast "od X / noc".
  let priceByListingId: Map<string, StayInfo> | undefined;
  if (datesValid && checkin && checkout) {
    const stays = await Promise.all(
      filtered.map((apt) =>
        getStayInfo(apt.id, apt.basePrice, apt.cleaningFee, checkin, checkout)
      )
    );
    const filteredWithStay: typeof filtered = [];
    const map = new Map<string, StayInfo>();
    filtered.forEach((apt, i) => {
      const s = stays[i];
      if (s && s.available) {
        filteredWithStay.push(apt);
        map.set(apt.id, s);
      }
    });
    filtered = filteredWithStay;
    priceByListingId = map;
  }

  // Has the user actively narrowed the search?
  const hasActiveSearch = Boolean(datesValid || guests);

  return (
    <div className="pt-20">
      {/* Search header */}
      <div className="border-b border-neutral-100 bg-white">
        <div className="mx-auto max-w-7xl px-6 py-8 lg:px-8">
          <h1 className="text-3xl md:text-4xl text-brand-dark mb-2">
            Apartamenty w Łodzi
          </h1>
          <p className="text-neutral-500 mb-6">
            {hasActiveSearch
              ? `${filtered.length} z ${allApartments.length} apartamentów pasuje do Twojego wyszukiwania`
              : `${allApartments.length} apartamentów dostępnych do wynajęcia`}
          </p>

          {/* SearchBar pre-filled with the current URL state, so editing
              picks up where the guest left off. */}
          <SearchBar
            defaultCheckin={checkin}
            defaultCheckout={checkout}
            defaultGuests={guests}
          />

          {/* Active filters chip-row, only when search is active. */}
          {hasActiveSearch && (
            <div className="mt-5">
              <ActiveFiltersBanner
                checkin={datesValid ? checkin : undefined}
                checkout={datesValid ? checkout : undefined}
                guests={guests}
                resultCount={filtered.length}
              />
            </div>
          )}
        </div>
      </div>

      {/* Filters + list/map view (everything client-side).
          FiltersBar is sticky inside ApartmentsBrowser — must render first
          so it's visible without scrolling on direct /apartamenty navigation.
          We forward the date+guest context so apartment cards can deep-link
          straight into a pre-filled BookingWidget. priceByListingId pozwala
          kartom pokazać total price zamiast "od X / noc" gdy daty wybrane. */}
      <ApartmentsBrowser
        apartments={filtered}
        searchCheckin={datesValid ? checkin : undefined}
        searchCheckout={datesValid ? checkout : undefined}
        searchGuests={guests}
        unfilteredCount={allApartments.length}
        hasActiveSearch={hasActiveSearch}
        priceByListingId={
          priceByListingId
            ? Object.fromEntries(priceByListingId)
            : undefined
        }
      />

      {/* Sekcja "Wyróżnione" — pokazujemy TYLKO gdy brak active search i są wyniki.
          Renderujemy PO ApartmentsBrowser, żeby FiltersBar (sticky) był zawsze
          widoczny u góry strony bez scrollowania.
          Gdy gość filtruje po datach/gościach, listingi są ograniczone do
          tych co pasują, więc featured-by-rating mogłyby wprowadzać szum. */}
      {!hasActiveSearch && allApartments.length > 0 && (() => {
        const featuredStrict = getStrictFeaturedListings(allApartments);
        const featuredFinal = featuredStrict.length > 0
          ? featuredStrict
          : getFeaturedListings(allApartments, 4);
        return (
          <section className="bg-neutral-50 border-t border-neutral-100">
            <div className="mx-auto max-w-7xl px-6 py-10 lg:px-8">
              <div className="flex items-center gap-2 mb-1">
                <Award size={20} className="text-brand-warm" />
                <h2 className="text-xl md:text-2xl font-medium text-brand-dark">
                  Polecane przez gości
                </h2>
              </div>
              <p className="text-sm text-neutral-500 mb-6">
                Apartamenty z najwyższymi ocenami na Booking.com
                {featuredStrict.length > 0 && (
                  <span className="text-neutral-400">
                    {" "}· {featuredStrict.length}{" "}
                    {featuredStrict.length === 1
                      ? "apartament"
                      : featuredStrict.length < 5
                        ? "apartamenty"
                        : "apartamentów"}
                  </span>
                )}
              </p>
              <FeaturedScroller apartments={featuredFinal} />
            </div>
          </section>
        );
      })()}
    </div>
  );
}
