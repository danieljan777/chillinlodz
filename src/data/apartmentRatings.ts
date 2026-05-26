/**
 * Manualny override ocen dla apartamentów, które NIE mają recenzji w Hostify PMS,
 * ale MAJĄ je na zewnętrznych channelach (Booking.com, Airbnb).
 *
 * Hostify zwraca rating wyłącznie wtedy, gdy recenzje są w samym PMS — recenzje
 * z Booking/Airbnb nie są domyślnie syncowane wstecz, więc dla wielu listingów
 * `rating` przychodzi jako `null`. W takim wypadku pobieramy rating z tej mapy.
 *
 * Hostify ZAWSZE ma pierwszeństwo: jeśli kiedyś Hostify zacznie zwracać rating
 * dla apartamentu, ta wartość jest użyta zamiast override z mapy poniżej.
 *
 * Jak uzupełnić:
 *   1. Otwórz Booking.com / Airbnb panel hosta
 *   2. Skopiuj średni rating + liczbę recenzji
 *   3. Dodaj wpis: "<HOSTIFY_LISTING_ID>": { rating: 4.92, reviewsCount: 47 }
 *
 * ID listingu znajdziesz w panelu Hostify lub diagnostyce curl
 * (np. 700052613 = Apartament 103A).
 */
export const APARTMENT_RATINGS: Record<
  string,
  { rating: number; reviewsCount: number }
> = {
  // ── Tu wpisz ratingi z Booking/Airbnb ──
  // "700038923": { rating: 4.92, reviewsCount: 23 }, // Apartament Serce Łodzi
  // "700052613": { rating: 4.85, reviewsCount: 47 }, // Apartament 103A
  // "700039014": { rating: 4.78, reviewsCount: 18 }, // Obywatelska
  // "700039015": { rating: 4.91, reviewsCount: 31 }, // Księży Młyn
  // ...
};
