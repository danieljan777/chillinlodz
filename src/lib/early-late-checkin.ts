/**
 * Early/Late check-in — kanoniczne pricing + walidacje + helpers (chillinlodz.pl).
 *
 * Premium add-on (od 2026-05-27): klient płaci za każdą dodatkową godzinę poza
 * standardowym check-in 16:00 / check-out 11:00. Cena per godzina zależy od
 * pojemności apartamentu (TIER A/B).
 *
 * SPEC: project_early_late_checkin_spec.md (pamięć długoterminowa)
 * ADR:  ../../Płatności Stripe/docs/decisions/2026-05-27-metadata-schema-v1.2.md
 *
 * USED BY:
 *   - src/app/api/booking/create-checkout-session/route.ts (walidacja + doliczenie do totalGr)
 *   - src/app/api/booking/check-early-late/route.ts (FAZA 3 — availability check)
 *   - src/components/EarlyLateCheckinPicker.tsx (FAZA 5 — UI dropdowny)
 *   - src/components/CheckoutForm.tsx (FAZA 6 — integracja)
 *   - src/lib/email.ts (FAZA 8 — display godzin w mailu)
 *   - cockpit/src/lib/stripe.ts (FAZA 9 — refund logic)
 *
 * Zero zewnętrznych zależności (czysty TypeScript). Re-eksportuje EARLY_LATE_LIMITS
 * z `stripe-metadata.ts` żeby było jedno miejsce prawdy o `MAX_EARLY_HOURS = 3`.
 */

import { EARLY_LATE_LIMITS } from "./stripe-metadata";

// ============================================================================
// 1. STAŁE — pricing tier i godziny standardowe
// ============================================================================

/**
 * TIER A — cena per godzina dla apartamentów do 6 osób (włącznie).
 * 50 zł = 5000 groszy.
 */
export const PRICE_PER_HOUR_SMALL_GR = 5000;

/**
 * TIER B — cena per godzina dla apartamentów powyżej 6 osób.
 * 100 zł = 10000 groszy. Wyższa cena uzasadniona większym nakładem housekeepingu
 * (więcej pościeli, łazienek, kuchni) + wyższą nominalną ceną noclegu.
 */
export const PRICE_PER_HOUR_LARGE_GR = 10000;

/**
 * Próg pojemności apartamentu — `maxGuests > LARGE_APARTMENT_THRESHOLD` → TIER B.
 * Czyli 6 osób = jeszcze TIER A (50 zł), 7+ osób = TIER B (100 zł).
 */
export const LARGE_APARTMENT_THRESHOLD = 6;

/**
 * Standardowy check-in (HH:MM, 24h). Paritet z Pietryną (JSON-LD LodgingBusiness).
 */
export const STANDARD_CHECKIN = "16:00" as const;

/**
 * Standardowy check-out (HH:MM, 24h). Paritet z Pietryną.
 */
export const STANDARD_CHECKOUT = "11:00" as const;

/**
 * Re-export limitów z canonical schema żeby UI / API miały jedno miejsce prawdy.
 * - MAX_EARLY_HOURS = 3 (najwcześniejszy check-in = 13:00)
 * - MAX_LATE_HOURS = 3 (najpóźniejszy check-out = 14:00)
 */
export const { MAX_EARLY_HOURS, MAX_LATE_HOURS } = EARLY_LATE_LIMITS;

// ============================================================================
// 2. TYPY
// ============================================================================

/**
 * TIER pricing — A (mały) lub B (duży) w zależności od pojemności apartamentu.
 * Computed deterministycznie z `maxGuests`. NIE zapisywany w Stripe metadata
 * (redundant — cockpit może wyliczyć z `apartmentMaxGuests` + threshold).
 */
export type PricingTier = "A" | "B";

/**
 * Wynik wyliczenia rzeczywistych godzin check-in/check-out
 * (standard offset przez early/late hours).
 */
export interface ActualTimes {
  /** "HH:MM", np. "13:00" gdy earlyHours=3, "16:00" gdy earlyHours=0. */
  checkin: string;
  /** "HH:MM", np. "14:00" gdy lateHours=3, "11:00" gdy lateHours=0. */
  checkout: string;
}

/**
 * Wynik wyliczenia kosztu extras (early + late) dla rezerwacji.
 */
export interface ExtrasBreakdown {
  /** TIER pricing zastosowany dla tego apartamentu. */
  tier: PricingTier;
  /** Cena per godzina w groszach (5000 lub 10000). */
  pricePerHourGr: number;
  /** Łączny koszt early check-in (hours * pricePerHourGr). */
  earlyGr: number;
  /** Łączny koszt late check-out. */
  lateGr: number;
  /** Suma early + late. */
  totalExtrasGr: number;
  /** Computed rzeczywiste godziny (standard +/- offset). */
  actualTimes: ActualTimes;
}

// ============================================================================
// 3. CORE PRICING FUNCTIONS
// ============================================================================

/**
 * Zwraca TIER pricing dla apartamentu o danej pojemności.
 *
 * @param maxGuests — max liczba gości (z `apartments.ts` lub Hostify listing)
 * @returns "A" gdy maxGuests <= 6, "B" gdy > 6
 *
 * @example
 *   getPricingTier(4)  // → "A" (małe studio / loft 4-osobowe)
 *   getPricingTier(6)  // → "A" (apartament Manufaktura — graniczny przypadek)
 *   getPricingTier(7)  // → "B" (większy apartament dla grup)
 *   getPricingTier(8)  // → "B" (penthouse 8-osobowy)
 */
export function getPricingTier(maxGuests: number): PricingTier {
  return maxGuests > LARGE_APARTMENT_THRESHOLD ? "B" : "A";
}

/**
 * Zwraca cenę per godzina w groszach dla apartamentu o danej pojemności.
 *
 * @param maxGuests — max liczba gości
 * @returns 5000 (50 zł) dla TIER A, 10000 (100 zł) dla TIER B
 *
 * @example
 *   getPricePerHourGr(4)  // → 5000 (50 zł)
 *   getPricePerHourGr(8)  // → 10000 (100 zł)
 */
export function getPricePerHourGr(maxGuests: number): number {
  return getPricingTier(maxGuests) === "B"
    ? PRICE_PER_HOUR_LARGE_GR
    : PRICE_PER_HOUR_SMALL_GR;
}

/**
 * Wylicza koszt early lub late check-in/check-out dla zadanej liczby godzin.
 *
 * @param hours — liczba godzin (0-3)
 * @param maxGuests — pojemność apartamentu (decyduje o TIER)
 * @returns koszt w groszach
 *
 * @example
 *   calculatePrice(2, 4)   // → 10000 (2h × 50 zł = 100 zł)
 *   calculatePrice(3, 8)   // → 30000 (3h × 100 zł = 300 zł)
 *   calculatePrice(0, 4)   // → 0 (brak extras)
 */
export function calculatePrice(hours: number, maxGuests: number): number {
  if (hours <= 0) return 0;
  return hours * getPricePerHourGr(maxGuests);
}

/**
 * Wylicza pełny breakdown extras (early + late + actual times) dla rezerwacji.
 *
 * @param earlyHours — godziny early (0-3)
 * @param lateHours — godziny late (0-3)
 * @param maxGuests — pojemność apartamentu
 * @returns ExtrasBreakdown z TIER, cenami i actual times
 *
 * @example
 *   calculateExtras(2, 1, 4)
 *   // → { tier: "A", pricePerHourGr: 5000, earlyGr: 10000, lateGr: 5000,
 *   //     totalExtrasGr: 15000, actualTimes: { checkin: "14:00", checkout: "12:00" } }
 *
 *   calculateExtras(0, 0, 4)
 *   // → { tier: "A", pricePerHourGr: 5000, earlyGr: 0, lateGr: 0,
 *   //     totalExtrasGr: 0, actualTimes: { checkin: "16:00", checkout: "11:00" } }
 */
export function calculateExtras(
  earlyHours: number,
  lateHours: number,
  maxGuests: number,
): ExtrasBreakdown {
  const tier = getPricingTier(maxGuests);
  const pricePerHourGr = getPricePerHourGr(maxGuests);
  const earlyGr = calculatePrice(earlyHours, maxGuests);
  const lateGr = calculatePrice(lateHours, maxGuests);

  return {
    tier,
    pricePerHourGr,
    earlyGr,
    lateGr,
    totalExtrasGr: earlyGr + lateGr,
    actualTimes: computeActualTimes(earlyHours, lateHours),
  };
}

// ============================================================================
// 4. CZAS — actual check-in/check-out z offsets
// ============================================================================

/**
 * Wylicza rzeczywiste godziny check-in/check-out po zastosowaniu early/late offsets.
 *
 * Standard check-in 16:00 − earlyHours → actualCheckin.
 * Standard check-out 11:00 + lateHours → actualCheckout.
 *
 * @param earlyHours — godziny early (0-3) — wcześniejsze meldowanie
 * @param lateHours — godziny late (0-3) — późniejsze wymeldowanie
 * @returns ActualTimes { checkin: "HH:MM", checkout: "HH:MM" }
 *
 * @example
 *   computeActualTimes(0, 0)  // → { checkin: "16:00", checkout: "11:00" } (standard)
 *   computeActualTimes(3, 0)  // → { checkin: "13:00", checkout: "11:00" } (max early)
 *   computeActualTimes(0, 3)  // → { checkin: "16:00", checkout: "14:00" } (max late)
 *   computeActualTimes(3, 3)  // → { checkin: "13:00", checkout: "14:00" } (max combo)
 *   computeActualTimes(1, 2)  // → { checkin: "15:00", checkout: "13:00" }
 */
export function computeActualTimes(
  earlyHours: number,
  lateHours: number,
): ActualTimes {
  const checkin = offsetHours(STANDARD_CHECKIN, -earlyHours);
  const checkout = offsetHours(STANDARD_CHECKOUT, +lateHours);
  return { checkin, checkout };
}

/**
 * Helper — przesuwa godzinę "HH:MM" o N godzin (dodatnich lub ujemnych).
 * Zwraca "HH:MM" w 24h format. Nie wspiera przejścia przez północ
 * (early/late nigdy nie przesuwają na inny dzień w naszym use case).
 *
 * @internal
 */
function offsetHours(time: string, offset: number): string {
  const [h, m] = time.split(":").map(Number);
  const newH = h + offset;
  if (newH < 0 || newH > 23) {
    throw new Error(
      `offsetHours: wynik poza zakresem 0-23 (input: ${time}, offset: ${offset}, result: ${newH})`,
    );
  }
  return `${String(newH).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

// ============================================================================
// 5. WALIDACJA — zakres godzin i edge cases
// ============================================================================

/**
 * Błąd walidacji Early/Late check-in.
 */
export class EarlyLateValidationError extends Error {
  constructor(
    message: string,
    public readonly code: EarlyLateErrorCode,
  ) {
    super(`[${code}] ${message}`);
    this.name = "EarlyLateValidationError";
  }
}

export type EarlyLateErrorCode =
  | "EARLY_HOURS_OUT_OF_RANGE"
  | "LATE_HOURS_OUT_OF_RANGE"
  | "EDGE_CASE_1_NIGHT_BLOCKED";

/**
 * Sprawdza poprawność wybranych godzin early/late dla danej rezerwacji.
 *
 * Wymusza:
 *   - earlyHours integer 0..MAX_EARLY_HOURS
 *   - lateHours integer 0..MAX_LATE_HOURS
 *   - Edge case: 1 noc + (earlyHours + lateHours) > 3 = BLOCKED (Decyzja D12)
 *
 * Rzuca `EarlyLateValidationError` przy pierwszym wykrytym błędzie.
 *
 * @example
 *   validateEarlyLate(2, 1, 3)  // OK (2h + 1h dla 3-nocnej rezerwacji)
 *   validateEarlyLate(3, 3, 1)  // RZUCA EDGE_CASE_1_NIGHT_BLOCKED
 *   validateEarlyLate(5, 0, 3)  // RZUCA EARLY_HOURS_OUT_OF_RANGE (max 3)
 */
export function validateEarlyLate(
  earlyHours: number,
  lateHours: number,
  nights: number,
): void {
  if (
    !Number.isInteger(earlyHours) ||
    earlyHours < 0 ||
    earlyHours > MAX_EARLY_HOURS
  ) {
    throw new EarlyLateValidationError(
      `earlyHours musi być integer 0-${MAX_EARLY_HOURS} (jest: ${earlyHours})`,
      "EARLY_HOURS_OUT_OF_RANGE",
    );
  }

  if (
    !Number.isInteger(lateHours) ||
    lateHours < 0 ||
    lateHours > MAX_LATE_HOURS
  ) {
    throw new EarlyLateValidationError(
      `lateHours musi być integer 0-${MAX_LATE_HOURS} (jest: ${lateHours})`,
      "LATE_HOURS_OUT_OF_RANGE",
    );
  }

  // Edge case D12: 1 noc + 6h+ extras = BLOCKED
  // (klient by płacił 1 noc za 25h pobytu — nielogiczne, blokujemy)
  if (nights === 1 && earlyHours + lateHours > 3) {
    throw new EarlyLateValidationError(
      `1-nocna rezerwacja nie może mieć łącznie więcej niż 3h extras ` +
        `(jest: ${earlyHours}h early + ${lateHours}h late = ${earlyHours + lateHours}h). ` +
        `Wybierz mniej godzin lub zarezerwuj 2+ nocy.`,
      "EDGE_CASE_1_NIGHT_BLOCKED",
    );
  }
}

// ============================================================================
// 6. FORMATTERY — display dla UI / email
// ============================================================================

/**
 * Lokalizowane PL etykiety dla liczby godzin early/late.
 *
 * Polski plural: 0 → "brak", 1 → "1 godzina", 2-4 → "2 godziny", 5+ → "5 godzin"
 * (dla early/late mamy tylko 0-3, więc handlujemy 4 przypadki).
 *
 * @param hours — liczba godzin
 * @param type — "early" | "late" (zmienia opis kierunku)
 * @returns string typu "2 godziny wcześniej" / "1 godzina później" / "brak"
 *
 * @example
 *   formatHoursLabel(2, "early")  // → "2 godziny wcześniej"
 *   formatHoursLabel(1, "late")   // → "1 godzina później"
 *   formatHoursLabel(0, "early")  // → "Standardowy check-in (16:00)"
 *   formatHoursLabel(3, "early")  // → "3 godziny wcześniej"
 */
export function formatHoursLabel(
  hours: number,
  type: "early" | "late",
): string {
  if (hours === 0) {
    return type === "early"
      ? `Standardowy check-in (${STANDARD_CHECKIN})`
      : `Standardowy check-out (${STANDARD_CHECKOUT})`;
  }

  const direction = type === "early" ? "wcześniej" : "później";
  const hourWord = hours === 1 ? "godzina" : "godziny"; // PL plural dla 1 vs 2-4

  return `${hours} ${hourWord} ${direction}`;
}

/**
 * Formatuje cenę w groszach jako wyświetlalny string "X zł".
 *
 * Używamy całkowitych kwot (early/late są zawsze całe złote — 50/100/150/...).
 *
 * @param gr — kwota w groszach
 * @returns "0 zł" lub "X zł"
 *
 * @example
 *   formatPriceGr(0)      // → "0 zł"
 *   formatPriceGr(5000)   // → "50 zł"
 *   formatPriceGr(15000)  // → "150 zł"
 *   formatPriceGr(30000)  // → "300 zł"
 */
export function formatPriceGr(gr: number): string {
  if (gr === 0) return "0 zł";
  const pln = Math.round(gr / 100);
  return `${pln} zł`;
}

/**
 * Pełna etykieta dla dropdownu UI — "13:00 (+150 zł, 3h wcześniej)".
 * Łączy actual time + cena + opis godzin w jeden czytelny string.
 *
 * @param hours — liczba godzin early/late
 * @param type — "early" | "late"
 * @param maxGuests — pojemność apartamentu (do wyliczenia ceny)
 * @returns string dla `<option>` lub label
 *
 * @example
 *   formatDropdownLabel(0, "early", 4)
 *   // → "Standardowy check-in (16:00) — bez dopłaty"
 *
 *   formatDropdownLabel(2, "early", 4)
 *   // → "14:00 (2h wcześniej, +100 zł)"
 *
 *   formatDropdownLabel(3, "late", 8)
 *   // → "14:00 (3h później, +300 zł)"
 */
export function formatDropdownLabel(
  hours: number,
  type: "early" | "late",
  maxGuests: number,
): string {
  if (hours === 0) {
    const standardTime = type === "early" ? STANDARD_CHECKIN : STANDARD_CHECKOUT;
    return `Standardowy ${type === "early" ? "check-in" : "check-out"} (${standardTime}) — bez dopłaty`;
  }

  const priceGr = calculatePrice(hours, maxGuests);
  const priceLabel = formatPriceGr(priceGr);
  const actualTime =
    type === "early"
      ? offsetHours(STANDARD_CHECKIN, -hours)
      : offsetHours(STANDARD_CHECKOUT, +hours);
  const direction = type === "early" ? "wcześniej" : "później";

  return `${actualTime} (${hours}h ${direction}, +${priceLabel})`;
}
