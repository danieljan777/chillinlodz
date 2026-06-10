import type { Metadata } from "next";
import {
  getListings,
  getStayInfo,
  getGroupAvailability,
  type StayInfo,
} from "../../lib/hostify";
import {
  effectiveMaxGuests,
  findGroupByLeadingId,
  unitsForGuests,
} from "../../lib/multi-unit";
import { ApartamentyClient } from "../../components/ApartamentyClient";
import { SearchBar } from "../../components/SearchBar";
import { ActiveFiltersBanner } from "../../components/ActiveFiltersBanner";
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
  // Multi-Unit: leader grupy mieści liczba_jednostek × maxGuests (gość może
  // wziąć kilka identycznych studiów), więc np. 7 osób dalej go znajduje.
  let filtered = guests
    ? allApartments.filter(
        (apt) => effectiveMaxGuests(apt.id, apt.maxGuests) >= guests,
      )
    : allApartments;

  // Step 3 — narrow by availability + compute total stay price.
  // Jeden fetch /calendar per apartament (cached 5 min) służy obu celom:
  //   (a) sprawdzeniu czy WSZYSTKIE noce są wolne
  //   (b) zsumowaniu cen per noc + dodaniu cleaning fee
  // Mapa `priceByListingId` jest potem propagowana w dół do kart, żeby
  // pokazać "X PLN za 3 noce" zamiast "od X / noc".
  let priceByListingId: Map<string, StayInfo> | undefined;
  if (datesValid && checkin && checkout) {
    const ci = checkin;
    const co = checkout;
    const results = await Promise.all(
      filtered.map(async (apt) => {
        const group = findGroupByLeadingId(apt.id);
        if (group) {
          // Multi-Unit: ile studiów potrzeba dla gości (domyślnie 1 gdy brak
          // liczby gości), i czy tyle jest WOLNYCH w grupie dla tych dat.
          const qNeeded = guests ? unitsForGuests(guests, apt.maxGuests) : 1;
          const { availableCount } = await getGroupAvailability(group, ci, co);
          if (availableCount < qNeeded) return null;
          const stay = await getStayInfo(
            apt.id,
            apt.basePrice,
            apt.cleaningFee,
            ci,
            co,
          );
          if (!stay) return null;
          // Cena za potrzebną liczbę studiów (ceny dni są nawet gdy leader zajęty).
          const multiStay: StayInfo = {
            available: true,
            nights: stay.nights,
            accommodation: stay.accommodation * qNeeded,
            cleaning: stay.cleaning * qNeeded,
            total: stay.total * qNeeded,
          };
          return { apt, stay: multiStay };
        }
        // Zwykły apartament — bez zmian.
        const stay = await getStayInfo(
          apt.id,
          apt.basePrice,
          apt.cleaningFee,
          ci,
          co,
        );
        if (stay && stay.available) return { apt, stay };
        return null;
      }),
    );
    const filteredWithStay: typeof filtered = [];
    const map = new Map<string, StayInfo>();
    for (const r of results) {
      if (r) {
        filteredWithStay.push(r.apt);
        map.set(r.apt.id, r.stay);
      }
    }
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

      {/* ApartamentyClient — client wrapper trzymający cały stan filtrów.
          Renderuje w kolejności: FiltersBar (sticky) → Polecane → lista.
          Sekcja "Polecane" jest ukryta gdy active search lub gdy gość
          włączył jakikolwiek filtr (logika wewnątrz ApartamentyClient). */}
      {(() => {
        const featuredStrict = getStrictFeaturedListings(allApartments);
        const featuredFinal = featuredStrict.length > 0
          ? featuredStrict
          : getFeaturedListings(allApartments, 4);
        return (
          <ApartamentyClient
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
            featuredApartments={featuredFinal}
            showFeatured={!hasActiveSearch && allApartments.length > 0}
          />
        );
      })()}
    </div>
  );
}
