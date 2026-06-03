"use client";

import { useMemo, useState, useCallback } from "react";
import Link from "next/link";
import { ApartmentsView } from "../components/ApartmentsView";
import {
  FiltersBar,
  type FilterId,
  type SortBy,
} from "../components/FiltersBar";
import { FiltersDrawer } from "../components/FiltersDrawer";
import { isFeaturedListing, CREW_MIN_GUESTS } from "../lib/listing-badges";
import type { Listing, StayInfo } from "../lib/hostify";

interface PriceRange {
  min: number | null;
  max: number | null;
}

interface ApartmentsBrowserProps {
  apartments: Listing[];
  /** Forwarded into ApartmentCard so deep-links pre-fill the BookingWidget. */
  searchCheckin?: string;
  searchCheckout?: string;
  searchGuests?: number;
  /** Total apartments (before any availability/guest filter). */
  unfilteredCount?: number;
  /** True if the URL has any search filter active (dates or guests). */
  hasActiveSearch?: boolean;
  /** Mapa listing_id → StayInfo, gdy daty są wybrane. Karty pokażą total. */
  priceByListingId?: Record<string, StayInfo>;
}

/** Threshold (in PLN per night) above which a listing is considered "Premium". */
const PREMIUM_THRESHOLD = 500;

/** Words that suggest an amenity is some form of parking. */
const PARKING_KEYWORDS = [
  "parking",
  "parkin", // catches "parkingu", "parkingowe"
  "garaż",
  "garaz",
  "garage",
  "stanowisko",
  "miejsce postojowe",
  "postojow", // matches "miejsce postojowe", "stanowisko postojowe"
];

/** Words that suggest an amenity is some form of balcony / terrace. */
const BALCONY_KEYWORDS = [
  "balkon",
  "balcony",
  "taras",
  "terrace",
  "patio",
  "loggia",
];

/** Klimatyzacja — różne warianty PL/EN tłumaczenia z Hostify. */
const AC_KEYWORDS = [
  "klimatyz", // klimatyzacja, klimatyzowany itp.
  "air condition",
  "a/c",
];

/** Apartament przyjazny rodzinom — łóżeczko, krzesełko, plac zabaw, etc. */
const FAMILY_KEYWORDS = [
  "rodzin", // "Przyjazne rodzinom"
  "dziec", // dzieci, dziecięce, dziecięcy
  "łóżeczk", // łóżeczko dziecięce
  "krzesełk", // krzesełko dziecięce
  "kid",
  "child",
  "family",
  "crib",
  "playground",
  "zabaw", // zabawki, plac zabaw
];

/** Self check-in — gość wchodzi sam (smart lock, key safe, kod). */
const SELF_CHECKIN_KEYWORDS = [
  // ── Tłumaczenia PL z AMENITY_MAP w hostify.ts ────────────────────────
  "samodzielne zameldowanie", // "Self check-in"
  "samodzielne",              // broad match na wszelkie warianty PL
  "klawiatur",                // "Klawiatura kodowa" ← "Keypad"
  "inteligentny zamek",       // "Inteligentny zamek" ← "Smartlock"
  "skrytka",                  // "Skrytka na klucze" ← "Lockbox"
  "zameldowanie 24",          // "Zameldowanie 24/7" ← "24 hour check-in"
  "domofon",                  // "Domofon" ← "Buzzer/wireless intercom"
  // ── Angielskie nazwy Hostify bez tłumaczenia (fallback capitalised) ──
  "self check",               // "Self check-in", "Self check in/check out"
  "self-check",
  "host checkin",             // "Host checkin"
  "safety card",              // "Safety card" (karta z instrukcją dostępu)
  // ── Dodatkowe angielskie warianty z nazwy lokalu ─────────────────────
  "keyless",
  "smart lock",
  "key safe",
  "lockbox",
  "keypad",
];

/** Sauna i jacuzzi — luxury feature, jeden chip dla obu. */
const SAUNA_JACUZZI_KEYWORDS = [
  "sauna",
  "jacuzzi",
  "whirlpool",
  "hot tub",
  "hydromasaż", // wanna z hydromasażem
];

/** Apartamenty z widokiem — na miasto, na panoramę itp. */
const CITY_VIEW_KEYWORDS = [
  "widok",
  "view",
  "panoram",
];

/**
 * Case-insensitive substring match against an apartment's amenities list AND
 * its name (some operators encode features into the listing name itself,
 * e.g. "Obywatelska Lotnisko Airport Parking Balkon z widokiem Klima").
 */
function hasAmenity(apt: Listing, keywords: string[]): boolean {
  const haystack = (apt.amenities.join(" ") + " " + apt.name).toLowerCase();
  return keywords.some((k) => haystack.includes(k));
}

// ── Pomocnicza odmiana polska ──────────────────────────────────
// Reguła: nominativus pluralis gdy ostatnia cyfra to 2–4
// ORAZ liczba nie jest z zakresu 11–19 (wyjątki: 12, 13, 14 → dopełniacz).
// Przykłady: 1→"apartament", 2→"apartamenty", 5→"apartamentów",
//            12→"apartamentów", 22→"apartamenty".
function plApartment(n: number): string {
  if (n === 1) return "apartament";
  const lastTwo = n % 100;
  const lastOne = n % 10;
  if (lastOne >= 2 && lastOne <= 4 && !(lastTwo >= 11 && lastTwo <= 19)) {
    return "apartamenty";
  }
  return "apartamentów";
}

/**
 * Filter logic:
 *  - Chipy w grupie "Sypialnie" (1/2/3+) i "Goście" (1-2/3-4/5+) są OR
 *    wewnątrz grupy: wybranie "1 sypialnia" + "2 sypialnie" pokazuje
 *    apartamenty z 1 OR 2 sypialniami (jak na Airbnb/Booking — pomiędzy
 *    poziomami widać więcej, a nie mniej).
 *  - Amenity chips (parking, balcony, AC, family) i pojedyncze chipy
 *    (Wyróżniony, Premium) są AND across groups: każdy zawęża wynik.
 *  - Empty set zwraca wszystko.
 *
 *  Semantyka chipów "Goście" — to filtr WIELKOŚCI apartamentu, nie
 *  "minimum N osób". 1-2 osoby = mały apartament dla dwojga, 5+ = duży
 *  dla grupy. Jeśli gość chce filtru "pomieści mnie" to robi to przez
 *  SearchBar (URL param).
 */
function matches(apt: Listing, active: Set<FilterId>): boolean {
  if (active.size === 0) return true;

  // ── Grupa: sypialnie ──────────────────────────────────────────
  const bedroomFilters: FilterId[] = [
    "1-bedroom",
    "2-bedrooms",
    "3-plus-bedrooms",
  ];
  const activeBedroom = bedroomFilters.filter((f) => active.has(f));
  if (activeBedroom.length > 0) {
    const okBedroom = activeBedroom.some((f) => {
      if (f === "1-bedroom") return apt.bedrooms === 1;
      if (f === "2-bedrooms") return apt.bedrooms === 2;
      if (f === "3-plus-bedrooms") return apt.bedrooms >= 3;
      return false;
    });
    if (!okBedroom) return false;
  }

  // ── Grupa: goście (rozmiar apartamentu) ───────────────────────
  const guestsFilters: FilterId[] = [
    "1-2-guests",
    "3-4-guests",
    "5-plus-guests",
  ];
  const activeGuests = guestsFilters.filter((f) => active.has(f));
  if (activeGuests.length > 0) {
    const okGuests = activeGuests.some((f) => {
      if (f === "1-2-guests") return apt.maxGuests <= 2;
      if (f === "3-4-guests") return apt.maxGuests >= 3 && apt.maxGuests <= 4;
      if (f === "5-plus-guests") return apt.maxGuests >= 5;
      return false;
    });
    if (!okGuests) return false;
  }

  // ── Pojedyncze chipy (AND across) ─────────────────────────────
  if (active.has("parking") && !hasAmenity(apt, PARKING_KEYWORDS)) return false;
  if (active.has("balcony") && !hasAmenity(apt, BALCONY_KEYWORDS)) return false;
  if (active.has("ac") && !hasAmenity(apt, AC_KEYWORDS)) return false;
  if (
    active.has("family-friendly") &&
    !apt.childrenAllowed &&
    !hasAmenity(apt, FAMILY_KEYWORDS)
  )
    return false;
  if (
    active.has("self-checkin") &&
    !hasAmenity(apt, SELF_CHECKIN_KEYWORDS)
  )
    return false;
  if (
    active.has("sauna-jacuzzi") &&
    !hasAmenity(apt, SAUNA_JACUZZI_KEYWORDS)
  )
    return false;
  if (active.has("city-view") && !hasAmenity(apt, CITY_VIEW_KEYWORDS))
    return false;
  if (active.has("featured") && !isFeaturedListing(apt)) return false;
  if (active.has("for-crew") && apt.maxGuests < CREW_MIN_GUESTS) return false;
  if (active.has("premium") && apt.basePrice < PREMIUM_THRESHOLD) return false;

  return true;
}

/**
 * Sprawdza czy basePrice apartamentu mieści się w zakresie z drawera.
 * null oznacza brak limitu (min lub max niedoprecyzowane).
 */
function matchesPrice(apt: Listing, range: PriceRange): boolean {
  if (range.min !== null && apt.basePrice < range.min) return false;
  if (range.max !== null && apt.basePrice > range.max) return false;
  return true;
}

/**
 * Sortuje listę apartamentów wg wybranego kryterium.
 *   - "featured" — domyślne (kolejność z getListings, top-rated/expensive first)
 *   - "rating-desc" — od najwyżej ocenianego (BCom 1-10), bez ratingu na końcu
 *   - "price-asc" / "price-desc" — po basePrice
 */
function sortApartments(list: Listing[], sortBy: SortBy): Listing[] {
  if (sortBy === "featured") return list; // już posortowane w getListings
  const sorted = [...list];
  if (sortBy === "rating-desc") {
    sorted.sort((a, b) => {
      const ra = a.rating ?? 0;
      const rb = b.rating ?? 0;
      if (rb !== ra) return rb - ra;
      // przy remisie: większa liczba opinii wygrywa
      return (b.reviewsCount ?? 0) - (a.reviewsCount ?? 0);
    });
  } else if (sortBy === "price-asc") {
    sorted.sort((a, b) => a.basePrice - b.basePrice);
  } else if (sortBy === "price-desc") {
    sorted.sort((a, b) => b.basePrice - a.basePrice);
  }
  return sorted;
}

export function ApartmentsBrowser({
  apartments,
  searchCheckin,
  searchCheckout,
  searchGuests,
  unfilteredCount,
  hasActiveSearch,
  priceByListingId,
}: ApartmentsBrowserProps) {
  const [active, setActive] = useState<Set<FilterId>>(() => new Set());
  const [sortBy, setSortBy] = useState<SortBy>("featured");
  const [priceRange, setPriceRange] = useState<PriceRange>({
    min: null,
    max: null,
  });
  const [drawerOpen, setDrawerOpen] = useState(false);

  const toggleFilter = useCallback((id: FilterId) => {
    setActive((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const clearFilters = useCallback(() => {
    setActive(new Set());
    setPriceRange({ min: null, max: null });
  }, []);

  // Filtruj + sortuj
  const filtered = useMemo(() => {
    const matched = apartments.filter(
      (apt) => matches(apt, active) && matchesPrice(apt, priceRange)
    );
    return sortApartments(matched, sortBy);
  }, [apartments, active, priceRange, sortBy]);

  return (
    <>
      {/* Sticky filters bar — replaces the dummy one previously in page.tsx */}
      <div className="border-b border-neutral-100 bg-white sticky top-16 z-40">
        <div className="mx-auto max-w-7xl px-6 py-4 lg:px-8">
          <FiltersBar
            active={active}
            onToggle={toggleFilter}
            onClear={clearFilters}
            onOpenDrawer={() => setDrawerOpen(true)}
            resultCount={filtered.length}
            totalCount={apartments.length}
            sortBy={sortBy}
            onSortChange={setSortBy}
          />
        </div>
      </div>

      {/* Drawer z pełnym setem filtrów — Airbnb-style */}
      <FiltersDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        active={active}
        onToggle={toggleFilter}
        priceRange={priceRange}
        onPriceChange={setPriceRange}
        onClearAll={clearFilters}
        resultCount={filtered.length}
      />

      {/* Empty state — distinguishes between "search returned nothing"
          (server-side: dates/guests) and "client filters returned nothing"
          (chip filters). Different cure for each. */}
      {filtered.length === 0 ? (
        apartments.length === 0 && hasActiveSearch ? (
          <div className="mx-auto max-w-2xl px-6 py-24 text-center">
            <h2 className="text-2xl text-brand-dark mb-3">
              Brak dostępnych apartamentów dla wybranych terminów
            </h2>
            <p className="text-neutral-500 mb-6">
              Spróbuj zmienić daty lub liczbę gości
              {unfilteredCount
                ? ` — w sumie mamy ${unfilteredCount} ${plApartment(unfilteredCount)} w innych terminach.`
                : "."}
            </p>
            <Link
              href="/apartamenty"
              className="inline-flex items-center gap-2 rounded-full bg-brand-dark px-6 py-3 text-sm font-medium text-white hover:bg-neutral-700 transition-colors"
            >
              Pokaż wszystkie apartamenty
            </Link>
          </div>
        ) : (
          <div className="mx-auto max-w-2xl px-6 py-24 text-center">
            <h2 className="text-2xl text-brand-dark mb-3">
              Nic nie pasuje do tych filtrów
            </h2>
            <p className="text-neutral-500 mb-6">
              Spróbuj wyłączyć jeden lub dwa filtry, żeby zobaczyć więcej
              wariantów.
            </p>
            <button
              onClick={clearFilters}
              className="inline-flex items-center gap-2 rounded-full bg-brand-dark px-6 py-3 text-sm font-medium text-white hover:bg-neutral-700 transition-colors"
            >
              Wyczyść wszystkie filtry
            </button>
          </div>
        )
      ) : (
        <ApartmentsView
          apartments={filtered}
          searchCheckin={searchCheckin}
          searchCheckout={searchCheckout}
          searchGuests={searchGuests}
          priceByListingId={priceByListingId}
        />
      )}
    </>
  );
}
