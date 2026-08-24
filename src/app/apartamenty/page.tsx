import type { Metadata } from "next";
import {
  getListings,
  lookupStay,
  lookupGroupAvailability,
  type Listing,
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

/**
 * Wynik sprawdzenia jednego apartamentu dla wybranych dat.
 *   - "available" — Hostify potwierdził wolny termin, znamy cenę pobytu
 *   - "unknown"   — nie udało się sprawdzić (błąd/timeout Hostify).
 *                   Apartament ZOSTAJE na liście, ale bez ceny za pobyt.
 *   - null        — Hostify odpowiedział i termin jest zajęty → chowamy
 */
type AvailabilityResult =
  | { kind: "available"; apt: Listing; stay: StayInfo }
  | { kind: "unknown"; apt: Listing }
  | null;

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
  //
  // WAŻNE (fix 2026-08-24): rozróżniamy "termin zajęty" od "nie udało się
  // sprawdzić". Wcześniej `getStayInfo` zwracał null w obu przypadkach, więc
  // każdy timeout / HTTP 429 z Hostify chował apartament — a gdy padły
  // wszystkie zapytania naraz (zimny cache + ~30 równoległych fetchy), gość
  // dostawał "Brak dostępnych apartamentów dla wybranych terminów". Drugie
  // wyszukanie działało, bo udane odpowiedzi leżały już w Data Cache Next.js.
  //
  // Teraz apartament o NIEZNANEJ dostępności zostaje na liście (bez ceny za
  // pobyt), a gość dostaje czytelny komunikat zamiast pustej strony.
  let priceByListingId: Map<string, StayInfo> | undefined;
  let unknownAvailabilityCount = 0;

  if (datesValid && checkin && checkout) {
    const ci = checkin;
    const co = checkout;
    const results: AvailabilityResult[] = await Promise.all(
      filtered.map(async (apt): Promise<AvailabilityResult> => {
        const group = findGroupByLeadingId(apt.id);

        if (group) {
          // Multi-Unit: ile studiów potrzeba dla gości (domyślnie 1 gdy brak
          // liczby gości), i czy tyle jest WOLNYCH w grupie dla tych dat.
          const qNeeded = guests ? unitsForGuests(guests, apt.maxGuests) : 1;
          const groupLookup = await lookupGroupAvailability(group, ci, co);
          if (groupLookup.status === "unknown") {
            return { kind: "unknown", apt };
          }
          if (groupLookup.availableCount < qNeeded) return null;

          const stayLookup = await lookupStay(
            apt.id,
            apt.basePrice,
            apt.cleaningFee,
            ci,
            co,
          );
          if (stayLookup.status === "unknown") {
            // Grupa ma wolne studia, ale nie znamy cen → pokaż bez ceny.
            return { kind: "unknown", apt };
          }
          // Cena za potrzebną liczbę studiów (ceny dni są nawet gdy leader zajęty).
          const multiStay: StayInfo = {
            available: true,
            nights: stayLookup.stay.nights,
            accommodation: stayLookup.stay.accommodation * qNeeded,
            cleaning: stayLookup.stay.cleaning * qNeeded,
            total: stayLookup.stay.total * qNeeded,
          };
          return { kind: "available", apt, stay: multiStay };
        }

        // Zwykły apartament.
        const stayLookup = await lookupStay(
          apt.id,
          apt.basePrice,
          apt.cleaningFee,
          ci,
          co,
        );
        if (stayLookup.status === "unknown") return { kind: "unknown", apt };
        if (!stayLookup.stay.available) return null;
        return { kind: "available", apt, stay: stayLookup.stay };
      }),
    );

    const kept: Listing[] = [];
    const map = new Map<string, StayInfo>();
    for (const r of results) {
      if (!r) continue;
      kept.push(r.apt);
      if (r.kind === "available") map.set(r.apt.id, r.stay);
      else unknownAvailabilityCount += 1;
    }
    filtered = kept;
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
            unknownAvailabilityCount={unknownAvailabilityCount}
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
