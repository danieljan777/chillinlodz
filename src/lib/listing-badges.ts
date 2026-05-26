import type { Listing } from "../lib/hostify";

/**
 * Czy apartament jest "wyróżniony" / polecany przez gości.
 *
 * Próg: BCom rating ≥ 9.0 (w skali 1-10, czyli odpowiednik 4.5/5)
 *       AND reviewsCount ≥ 20 (statystycznie miarodajna próba)
 *
 * Dwa wymogi razem chronią przed:
 *   - 1-recenzja-10/10 false positives (mała próba)
 *   - 30-recenzji-7.5/10 (duża próba ale przeciętna ocena)
 *
 * Próg jest celowo wysoki — chcemy żeby badge faktycznie oznaczał TOP,
 * nie żeby pojawił się na każdym apartamencie.
 */
export function isFeaturedListing(apt: Listing): boolean {
  return (apt.rating ?? 0) >= 9.0 && (apt.reviewsCount ?? 0) >= 20;
}

/**
 * Czy apartament ma wystarczająco zdjęć żeby pokazać plakietkę "X zdjęć"
 * w rogu karty. Próg: > 5 (CardGallery i tak limituje do 5 widocznych
 * w sliderze, więc poniżej tej liczby plakietka byłaby myląca).
 */
export function shouldShowPhotoCount(apt: Listing): boolean {
  return apt.images.length > 5;
}

/**
 * Wybiera apartamenty do sekcji "Wyróżnione".
 *
 * Strategia:
 *   1. Najpierw bierzemy WSZYSTKIE które spełniają próg `isFeaturedListing`
 *      (rating ≥9.0 + ≥20 opinii). Sortujemy po ratingu malejąco, w razie
 *      remisu — większa liczba opinii wygrywa.
 *   2. Jeśli mamy mniej niż `count`, dopełniamy top-rated apartamentami
 *      które NIE są jeszcze w wyniku (po ratingu, bez wymogu liczby opinii).
 *   3. Zwracamy maksymalnie `count` pozycji.
 *
 * Dzięki temu sekcja zawsze jest "kompletna" wizualnie (4 karty), ale tylko
 * te które faktycznie spełniają próg dostają plakietkę "Wyróżniony" (logika
 * w samych kartach, używają `isFeaturedListing`).
 */
/** Próg minimalnej liczby gości dla apartamentu "dla ekip". Eksportowany,
 *  używany też przez filtr w ApartmentsBrowser (chip "Dla ekip"). */
export const CREW_MIN_GUESTS = 8;

/**
 * Apartamenty dla ekip pracowniczych — gdzie pomieści się ≥8 osób.
 *
 * Targetuje B2B: ekipy budowlane, instalatorskie, montażystów którzy
 * przyjeżdżają do Łodzi na kilka tygodni / miesięcy w celu realizacji
 * kontraktów. Charakterystyka tej grupy:
 *   - Duże apartamenty, najlepiej z kuchnią (samodzielne gotowanie)
 *   - Wielo-łóżkowe sypialnie
 *   - Parking (kombi / busy ekipy)
 *   - Faktura VAT (delegacje)
 *   - Długie pobyty (1-3 miesiące zamiast weekend)
 *
 * Sortowanie: po maxGuests malejąco (największe pierwsze), w razie remisu
 * — po ratingu (jeśli istnieje).
 */
export function getCrewApartments(apartments: Listing[]): Listing[] {
  return apartments
    .filter((apt) => apt.maxGuests >= CREW_MIN_GUESTS)
    .sort((a, b) => {
      if (b.maxGuests !== a.maxGuests) return b.maxGuests - a.maxGuests;
      const ra = a.rating ?? 0;
      const rb = b.rating ?? 0;
      return rb - ra;
    });
}

/**
 * Strict version of `getFeaturedListings` — zwraca TYLKO te apartamenty
 * które faktycznie spełniają próg `isFeaturedListing` (bez fallbacku
 * do top-rated). Sortowane po ratingu malejąco.
 *
 * Używać gdy potrzebujemy szczerej listy ("naprawdę wyróżnione") bez
 * sztucznego dopełniania liczby. Sekcja na home/apartamenty z scrollerem
 * korzysta z tego — pokazuje tylko prawdziwie top apartamenty, ale ich
 * liczba jest dynamiczna (od 0 do N).
 */
export function getStrictFeaturedListings(apartments: Listing[]): Listing[] {
  return apartments
    .filter(isFeaturedListing)
    .sort((a, b) => {
      const ra = a.rating ?? 0;
      const rb = b.rating ?? 0;
      if (rb !== ra) return rb - ra;
      return (b.reviewsCount ?? 0) - (a.reviewsCount ?? 0);
    });
}

export function getFeaturedListings(
  apartments: Listing[],
  count = 4
): Listing[] {
  const sortByRating = (a: Listing, b: Listing) => {
    const ra = a.rating ?? 0;
    const rb = b.rating ?? 0;
    if (rb !== ra) return rb - ra;
    return (b.reviewsCount ?? 0) - (a.reviewsCount ?? 0);
  };

  const featured = apartments
    .filter(isFeaturedListing)
    .sort(sortByRating)
    .slice(0, count);

  if (featured.length >= count) return featured;

  // Dopełnij top-rated apartamentami (po ratingu) — z wykluczeniem już dodanych
  const usedIds = new Set(featured.map((a) => a.id));
  const remaining = apartments
    .filter((a) => !usedIds.has(a.id))
    .sort(sortByRating)
    .slice(0, count - featured.length);

  return [...featured, ...remaining];
}
