"use client";

import { useMemo, useState, useCallback } from "react";
import { Award, AlertTriangle } from "lucide-react";
import {
  FiltersBar,
  type FilterId,
  type SortBy,
} from "../components/FiltersBar";
import { FiltersDrawer } from "../components/FiltersDrawer";
import { ApartmentsView } from "../components/ApartmentsView";
import { FeaturedScroller } from "../components/FeaturedScroller";
import { isFeaturedListing, CREW_MIN_GUESTS } from "../lib/listing-badges";
import type { Listing, StayInfo } from "../lib/hostify";
import { effectiveMaxGuests } from "../lib/multi-unit";
import Link from "next/link";

interface PriceRange {
  min: number | null;
  max: number | null;
}

interface ApartamentyClientProps {
  apartments: Listing[];
  searchCheckin?: string;
  searchCheckout?: string;
  searchGuests?: number;
  unfilteredCount?: number;
  hasActiveSearch?: boolean;
  /**
   * Ile apartamentow trafilo na liste MIMO ze nie udalo sie potwierdzic
   * dostepnosci w Hostify (timeout / HTTP 429). Karty tych apartamentow nie
   * maja ceny za pobyt — pokazujemy zamiast tego czytelny komunikat.
   */
  unknownAvailabilityCount?: number;
  priceByListingId?: Record<string, StayInfo>;
  /** Wyróżnione — przekazane z serwera żeby uniknąć ponownego obliczania. */
  featuredApartments: Listing[];
  showFeatured: boolean;
}

/** Threshold (in PLN per night) above which a listing is considered "Premium". */
const PREMIUM_THRESHOLD = 500;

const PARKING_KEYWORDS = [
  "parking",
  "parkin",
  "garaż",
  "garaz",
  "garage",
  "stanowisko",
  "miejsce postojowe",
  "postojow",
];

const BALCONY_KEYWORDS = [
  "balkon",
  "balcony",
  "taras",
  "terrace",
  "patio",
  "loggia",
];

const AC_KEYWORDS = [
  "klimatyz",
  "air condition",
  "a/c",
];

const FAMILY_KEYWORDS = [
  "rodzin",
  "dziec",
  "łóżeczk",
  "krzesełk",
  "kid",
  "child",
  "family",
  "crib",
  "playground",
  "zabaw",
];

const SAUNA_JACUZZI_KEYWORDS = [
  "sauna",
  "jacuzzi",
  "whirlpool",
  "hot tub",
  "hydromasaż",
];

const CITY_VIEW_KEYWORDS = [
  "widok",
  "view",
  "panoram",
];

function hasAmenity(apt: Listing, keywords: string[]): boolean {
  const haystack = (apt.amenities.join(" ") + " " + apt.name).toLowerCase();
  return keywords.some((k) => haystack.includes(k));
}

function plApartment(n: number): string {
  if (n === 1) return "apartament";
  const lastTwo = n % 100;
  const lastOne = n % 10;
  if (lastOne >= 2 && lastOne <= 4 && !(lastTwo >= 11 && lastTwo <= 19)) {
    return "apartamenty";
  }
  return "apartamentów";
}

function matches(apt: Listing, active: Set<FilterId>): boolean {
  if (active.size === 0) return true;

  const bedroomFilters: FilterId[] = ["1-bedroom", "2-bedrooms", "3-plus-bedrooms"];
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

  const guestsFilters: FilterId[] = ["1-2-guests", "3-4-guests", "5-plus-guests"];
  const activeGuests = guestsFilters.filter((f) => active.has(f));
  if (activeGuests.length > 0) {
    const okGuests = activeGuests.some((f) => {
      if (f === "1-2-guests") return apt.maxGuests <= 2;
      if (f === "3-4-guests") return apt.maxGuests >= 3 && apt.maxGuests <= 4;
      if (f === "5-plus-guests")
        return effectiveMaxGuests(apt.id, apt.maxGuests) >= 5;
      return false;
    });
    if (!okGuests) return false;
  }

  if (active.has("parking") && !hasAmenity(apt, PARKING_KEYWORDS)) return false;
  if (active.has("balcony") && !hasAmenity(apt, BALCONY_KEYWORDS)) return false;
  if (active.has("ac") && !hasAmenity(apt, AC_KEYWORDS)) return false;
  if (
    active.has("family-friendly") &&
    !apt.childrenAllowed &&
    !hasAmenity(apt, FAMILY_KEYWORDS)
  )
    return false;
  if (active.has("self-checkin") && !apt.selfCheckin) return false;
  if (active.has("sauna-jacuzzi") && !hasAmenity(apt, SAUNA_JACUZZI_KEYWORDS)) return false;
  if (active.has("city-view") && !hasAmenity(apt, CITY_VIEW_KEYWORDS)) return false;
  if (active.has("featured") && !isFeaturedListing(apt)) return false;
  if (
    active.has("for-crew") &&
    effectiveMaxGuests(apt.id, apt.maxGuests) < CREW_MIN_GUESTS
  )
    return false;
  if (active.has("premium") && apt.basePrice < PREMIUM_THRESHOLD) return false;

  return true;
}

function matchesPrice(apt: Listing, range: PriceRange): boolean {
  if (range.min !== null && apt.basePrice < range.min) return false;
  if (range.max !== null && apt.basePrice > range.max) return false;
  return true;
}

function sortApartments(list: Listing[], sortBy: SortBy): Listing[] {
  if (sortBy === "featured") return list;
  const sorted = [...list];
  if (sortBy === "rating-desc") {
    sorted.sort((a, b) => {
      const ra = a.rating ?? 0;
      const rb = b.rating ?? 0;
      if (rb !== ra) return rb - ra;
      return (b.reviewsCount ?? 0) - (a.reviewsCount ?? 0);
    });
  } else if (sortBy === "price-asc") {
    sorted.sort((a, b) => a.basePrice - b.basePrice);
  } else if (sortBy === "price-desc") {
    sorted.sort((a, b) => b.basePrice - a.basePrice);
  }
  return sorted;
}

export function ApartamentyClient({
  apartments,
  searchCheckin,
  searchCheckout,
  searchGuests,
  unfilteredCount,
  hasActiveSearch,
  unknownAvailabilityCount = 0,
  priceByListingId,
  featuredApartments,
  showFeatured,
}: ApartamentyClientProps) {
  const [active, setActive] = useState<Set<FilterId>>(() => new Set());
  const [sortBy, setSortBy] = useState<SortBy>("featured");
  const [priceRange, setPriceRange] = useState<PriceRange>({ min: null, max: null });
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

  const filtered = useMemo(() => {
    const matched = apartments.filter(
      (apt) => matches(apt, active) && matchesPrice(apt, priceRange)
    );
    return sortApartments(matched, sortBy);
  }, [apartments, active, priceRange, sortBy]);

  return (
    <>
      {/* FiltersBar — sticky, nad sekcją "Polecane" */}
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

      {/* Drawer z pełnym setem filtrów */}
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

      {/* Sekcja "Polecane przez gości" — pokazujemy TYLKO gdy brak active search
          i brak aktywnych filtrów (żeby nie mylić gościa gdy filtruje). */}
      {showFeatured && featuredApartments.length > 0 && active.size === 0 && (
        <section className="bg-neutral-50 border-b border-neutral-100">
          <div className="mx-auto max-w-7xl px-6 py-10 lg:px-8">
            <div className="flex items-center gap-2 mb-1">
              <Award size={20} className="text-brand-warm" />
              <h2 className="text-xl md:text-2xl font-medium text-brand-dark">
                Polecane przez gości
              </h2>
            </div>
            <p className="text-sm text-neutral-500 mb-6">
              Apartamenty z najwyższymi ocenami na Booking.com
              <span className="text-neutral-400">
                {" "}· {featuredApartments.length}{" "}
                {featuredApartments.length === 1
                  ? "apartament"
                  : featuredApartments.length < 5
                    ? "apartamenty"
                    : "apartamentów"}
              </span>
            </p>
            <FeaturedScroller apartments={featuredApartments} />
          </div>
        </section>
      )}

      {/* Ostrzeżenie: część apartamentów bez potwierdzonej dostępności.
          Lepsze niż ciche ukrycie ich z listy — gość widzi, że oferta jest,
          tylko system rezerwacji chwilowo nie odpowiedział. */}
      {unknownAvailabilityCount > 0 && (
        <div className="mx-auto max-w-7xl px-6 pt-6 lg:px-8">
          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
            <AlertTriangle
              size={18}
              className="mt-0.5 flex-shrink-0 text-amber-600"
            />
            <p className="text-sm text-amber-900">
              Dla{" "}
              <span className="font-semibold">{unknownAvailabilityCount}</span>{" "}
              {unknownAvailabilityCount === 1 ? "apartamentu" : "apartamentów"}{" "}
              nie udało się teraz potwierdzić dostępności — pokazujemy je bez
              ceny za pobyt. Odśwież stronę za chwilę albo sprawdź termin na
              stronie wybranego apartamentu.
            </p>
          </div>
        </div>
      )}

      {/* Lista apartamentów */}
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
              Spróbuj wyłączyć jeden lub dwa filtry, żeby zobaczyć więcej wariantów.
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
