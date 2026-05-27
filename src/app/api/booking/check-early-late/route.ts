/**
 * POST /api/booking/check-early-late
 *
 * Sprawdza dostępność opcji Early check-in / Late check-out dla zadanego
 * apartamentu i terminu. Zwraca tablicę dostępnych godzin (0..3) dla early
 * i late wraz z cenami i TIER apartamentu.
 *
 * LOGIKA:
 *   1. Pobierz apartament z Hostify (maxGuests dla TIER pricing)
 *   2. Sprawdź czy poprzednia noc (checkIn − 1 dzień) jest sprzedana
 *      - Jeśli WOLNA → max early dostępny (0-3h)
 *      - Jeśli SPRZEDANA → tylko 0h (klient wymeldowuje się 11:00, housekeeping
 *        potrzebuje stabilnego okna — zachowujemy konserwatywnie)
 *   3. Analogicznie dla następnej nocy (checkOut + 1 dzień) → late
 *   4. Compute ceny per godzina przez `lib/early-late-checkin.ts`
 *
 * RESPONSE shape:
 *   {
 *     apartment: { maxGuests, tier, pricePerHourGr },
 *     availableEarlyHours: number[],   // np. [0, 1, 2, 3] lub [0]
 *     availableLateHours: number[],
 *     prices: {
 *       early: [{ hours: 0, gr: 0 }, { hours: 1, gr: 5000 }, ...],
 *       late: [...]
 *     }
 *   }
 *
 * CACHE: in-memory Map per (slug, checkin, checkout), TTL 5 min.
 * Bezpieczne dla rapid UI interactions (klient zmienia daty kilka razy w 30 sek).
 *
 * SECURITY:
 *   - Zero PII w body (tylko slug + daty publiczne)
 *   - Brak auth required (publiczny check przed payment)
 *   - Rate limiting na poziomie Vercel/CloudLinux (poza scope tego endpointu)
 *
 * USED BY: src/components/EarlyLateCheckinPicker.tsx (FAZA 5 — UI dropdown)
 */

import { NextRequest, NextResponse } from "next/server";
import { getListingBySlug, isAvailable } from "../../../../lib/hostify";
import {
  calculatePrice,
  getPricePerHourGr,
  getPricingTier,
  MAX_EARLY_HOURS,
  MAX_LATE_HOURS,
  type PricingTier,
} from "../../../../lib/early-late-checkin";

// ============================================================================
// TYPY REQUEST / RESPONSE
// ============================================================================

interface CheckEarlyLateRequest {
  /** Slug apartamentu (np. "loft-piotrkowska"). */
  apartmentSlug: string;
  /** Data check-in w formacie YYYY-MM-DD. */
  checkInDate: string;
  /** Data check-out w formacie YYYY-MM-DD. */
  checkOutDate: string;
}

interface PriceOption {
  /** Liczba godzin (0..MAX). */
  hours: number;
  /** Cena w groszach (0 dla hours=0). */
  gr: number;
}

interface CheckEarlyLateResponse {
  apartment: {
    maxGuests: number;
    tier: PricingTier;
    pricePerHourGr: number;
  };
  /** Tablica dostępnych godzin early (np. [0, 1, 2, 3] lub tylko [0] gdy poprzednia noc sprzedana). */
  availableEarlyHours: number[];
  /** Tablica dostępnych godzin late. */
  availableLateHours: number[];
  prices: {
    early: PriceOption[];
    late: PriceOption[];
  };
}

interface ErrorResponse {
  error: string;
  code: string;
}

// ============================================================================
// CACHE — in-memory, TTL 5 min
// ============================================================================

interface CacheEntry {
  expiresAt: number;
  response: CheckEarlyLateResponse;
}

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minut
const cache = new Map<string, CacheEntry>();

function cacheKey(slug: string, checkIn: string, checkOut: string): string {
  return `${slug}|${checkIn}|${checkOut}`;
}

function getCached(key: string): CheckEarlyLateResponse | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.response;
}

function setCached(key: string, response: CheckEarlyLateResponse): void {
  cache.set(key, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    response,
  });
}

// ============================================================================
// HELPERY — manipulacja dat YYYY-MM-DD
// ============================================================================

const RE_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Przesuwa datę YYYY-MM-DD o N dni (dodatnio lub ujemnie).
 *
 * @example
 *   addDays("2026-06-10", -1)  // → "2026-06-09" (poprzedni dzień)
 *   addDays("2026-06-10", +1)  // → "2026-06-11" (następny dzień)
 */
function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// ============================================================================
// HANDLER
// ============================================================================

export async function POST(request: NextRequest) {
  // ─── 1. Parse + validate body ─────────────────────────────────────
  let body: CheckEarlyLateRequest;
  try {
    body = await request.json();
  } catch {
    return errorResponse("Body musi być poprawnym JSON", "INVALID_JSON", 400);
  }

  const { apartmentSlug, checkInDate, checkOutDate } = body;

  if (!apartmentSlug || typeof apartmentSlug !== "string") {
    return errorResponse("apartmentSlug jest wymagany", "MISSING_FIELD", 400);
  }
  if (!RE_DATE.test(checkInDate)) {
    return errorResponse(
      "checkInDate musi być w formacie YYYY-MM-DD",
      "INVALID_DATE_FORMAT",
      400,
    );
  }
  if (!RE_DATE.test(checkOutDate)) {
    return errorResponse(
      "checkOutDate musi być w formacie YYYY-MM-DD",
      "INVALID_DATE_FORMAT",
      400,
    );
  }
  if (checkOutDate <= checkInDate) {
    return errorResponse(
      "checkOutDate musi być po checkInDate",
      "INVALID_DATE_RANGE",
      400,
    );
  }

  // ─── 2. Cache lookup ──────────────────────────────────────────────
  const key = cacheKey(apartmentSlug, checkInDate, checkOutDate);
  const cached = getCached(key);
  if (cached) {
    return NextResponse.json(cached, {
      status: 200,
      headers: { "X-Cache": "HIT" },
    });
  }

  // ─── 3. Fetch apartament z Hostify ────────────────────────────────
  let listing;
  try {
    listing = await getListingBySlug(apartmentSlug);
  } catch (err) {
    console.error("[check-early-late] getListingBySlug failed:", err);
    return errorResponse(
      "Błąd komunikacji z Hostify (apartament). Spróbuj ponownie.",
      "HOSTIFY_FETCH_ERROR",
      503,
    );
  }

  if (!listing) {
    return errorResponse(
      `Apartament o slug "${apartmentSlug}" nie istnieje`,
      "APARTMENT_NOT_FOUND",
      404,
    );
  }

  const maxGuests = listing.maxGuests;
  if (typeof maxGuests !== "number" || maxGuests < 1) {
    return errorResponse(
      `Apartament "${apartmentSlug}" ma niepoprawne maxGuests`,
      "INVALID_APARTMENT_DATA",
      500,
    );
  }

  const tier = getPricingTier(maxGuests);
  const pricePerHourGr = getPricePerHourGr(maxGuests);
  const listingId = listing.id;

  // ─── 4. Sprawdź availability sąsiednich nocy ──────────────────────
  // Poprzednia noc: zakres [checkIn-1, checkIn]
  // Następna noc:   zakres [checkOut, checkOut+1]
  const prevNightStart = addDays(checkInDate, -1);
  const prevNightEnd = checkInDate; // checkout dzień to wymeldowanie
  const nextNightStart = checkOutDate;
  const nextNightEnd = addDays(checkOutDate, +1);

  let prevNightAvailable = true; // domyślnie: zakładamy że WOLNA
  let nextNightAvailable = true;

  try {
    [prevNightAvailable, nextNightAvailable] = await Promise.all([
      isAvailable(listingId, prevNightStart, prevNightEnd),
      isAvailable(listingId, nextNightStart, nextNightEnd),
    ]);
  } catch (err) {
    // Defensywnie: gdy Hostify pada, konserwatywnie traktujemy jako sprzedane
    // (lepiej ograniczyć opcje niż overbookować housekeeping).
    console.error(
      "[check-early-late] Hostify availability check failed (konserwatywny fallback do 'sprzedane'):",
      err,
    );
    prevNightAvailable = false;
    nextNightAvailable = false;
  }

  // ─── 5. Compute dostępne godziny (0..MAX) ─────────────────────────
  // Jeśli poprzednia noc WOLNA → max early dozwolony (0..MAX_EARLY_HOURS)
  // Jeśli SPRZEDANA → tylko 0h (poprzedni gość wymeldowuje 11:00,
  //   housekeeping potrzebuje stabilnego okna — konserwatywnie blokujemy
  //   wszystkie early. Można poluzować w przyszłości po obserwacji rynku.)
  const availableEarlyHours = prevNightAvailable
    ? Array.from({ length: MAX_EARLY_HOURS + 1 }, (_, i) => i) // [0, 1, 2, 3]
    : [0];

  const availableLateHours = nextNightAvailable
    ? Array.from({ length: MAX_LATE_HOURS + 1 }, (_, i) => i)
    : [0];

  // ─── 6. Compute ceny per opcja ────────────────────────────────────
  const earlyPrices: PriceOption[] = availableEarlyHours.map((hours) => ({
    hours,
    gr: calculatePrice(hours, maxGuests),
  }));

  const latePrices: PriceOption[] = availableLateHours.map((hours) => ({
    hours,
    gr: calculatePrice(hours, maxGuests),
  }));

  // ─── 7. Response + cache ──────────────────────────────────────────
  const response: CheckEarlyLateResponse = {
    apartment: {
      maxGuests,
      tier,
      pricePerHourGr,
    },
    availableEarlyHours,
    availableLateHours,
    prices: {
      early: earlyPrices,
      late: latePrices,
    },
  };

  setCached(key, response);

  return NextResponse.json(response, {
    status: 200,
    headers: { "X-Cache": "MISS" },
  });
}

// ============================================================================
// ERROR HELPER
// ============================================================================

function errorResponse(
  message: string,
  code: string,
  status: number,
): NextResponse<ErrorResponse> {
  return NextResponse.json({ error: message, code }, { status });
}
