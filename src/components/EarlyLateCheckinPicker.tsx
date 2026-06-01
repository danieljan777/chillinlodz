"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import {
  formatDropdownLabel,
  formatPriceGr,
  STANDARD_CHECKIN,
  STANDARD_CHECKOUT,
} from "../lib/early-late-checkin";

/**
 * EarlyLateCheckinPicker — premium add-on dla rezerwacji chillinlodz.pl.
 *
 * Pozwala klientowi wybrać wcześniejsze meldowanie (early check-in)
 * i/lub późniejsze wymeldowanie (late check-out) za dodatkową opłatą
 * 50 zł/godz (TIER A, ≤6 osób) lub 100 zł/godz (TIER B, >6 osób).
 *
 * UX (decyzja 8 spec):
 *   - **Collapsed by default** — toggle "Opcje dodatkowe" musi być świadomie rozwinięty
 *   - Po rozwinięciu: 2 dropdowny (early + late) z dostępnymi godzinami
 *   - Real-time fetch z `/api/booking/check-early-late` przy zmianie dat
 *   - Debounce 300ms (gdy klient zmienia datę szybko w kalendarzu)
 *   - Loading state podczas fetch
 *   - Suma kosztu pokazana zaraz pod selektami
 *
 * DOSTĘPNOŚĆ (decyzja 5 spec):
 *   - Server (FAZA 3 API) zwraca tylko dostępne godziny (sprawdza Hostify)
 *   - Jeśli sąsiednia noc sprzedana → tylko opcja [0] dostępna
 *   - Dropdown pokazuje wszystkie 0-3 z disabled dla niedostępnych + tooltip
 *
 * INTEGRACJA (FAZA 6):
 *   Parent component (CheckoutForm / UnifiedCheckout) podaje props:
 *     - apartmentSlug, checkInDate, checkOutDate (z formularza dat)
 *     - onChange(earlyHours, lateHours, extrasGr) — callback do aktualizacji
 *       totalGr w parent + wysłanie tych pól w body create-checkout-session
 *
 * USED BY: CheckoutForm.tsx / UnifiedCheckout.tsx (FAZA 6)
 */

// ============================================================================
// TYPY (response z API check-early-late, FAZA 3)
// ============================================================================

interface PriceOption {
  hours: number;
  gr: number;
}

interface CheckEarlyLateResponse {
  apartment: {
    maxGuests: number;
    tier: "A" | "B";
    pricePerHourGr: number;
  };
  availableEarlyHours: number[];
  availableLateHours: number[];
  prices: {
    early: PriceOption[];
    late: PriceOption[];
  };
}

// ============================================================================
// PROPS
// ============================================================================

export interface EarlyLateCheckinPickerProps {
  /** Slug apartamentu (np. "loft-piotrkowska") — z URL `/rezerwacja/[slug]`. */
  apartmentSlug: string;
  /** Data check-in w YYYY-MM-DD (z formularza dat parent). */
  checkInDate: string;
  /** Data check-out w YYYY-MM-DD. */
  checkOutDate: string;
  /**
   * Callback wywoływany przy każdej zmianie wyboru klienta.
   * @param earlyHours — 0-3 (wybrana liczba godzin early; 0 = standard)
   * @param lateHours — 0-3 (wybrana liczba godzin late)
   * @param extrasGr — suma kosztu w groszach (do dodania do totalGr w parent)
   */
  onChange: (earlyHours: number, lateHours: number, extrasGr: number) => void;
  /** Wyłącza interakcje (np. gdy parent submitujepayment). */
  disabled?: boolean;
}

// ============================================================================
// KOMPONENT
// ============================================================================

const DEBOUNCE_MS = 300;

export function EarlyLateCheckinPicker({
  apartmentSlug,
  checkInDate,
  checkOutDate,
  onChange,
  disabled = false,
}: EarlyLateCheckinPickerProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [earlyHours, setEarlyHours] = useState(0);
  const [lateHours, setLateHours] = useState(0);
  const [apiData, setApiData] = useState<CheckEarlyLateResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Debounce ref dla fetch — anuluje stary request gdy daty się szybko zmieniają
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortController = useRef<AbortController | null>(null);

  // ─── Fetch availability z API (debounced) ───────────────────────
  const fetchAvailability = useCallback(async () => {
    // Anuluj poprzedni in-flight request
    if (abortController.current) {
      abortController.current.abort();
    }
    abortController.current = new AbortController();

    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/booking/check-early-late", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apartmentSlug,
          checkInDate,
          checkOutDate,
        }),
        signal: abortController.current.signal,
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `HTTP ${res.status}`);
      }

      const data: CheckEarlyLateResponse = await res.json();
      setApiData(data);

      // Jeśli aktualne earlyHours/lateHours są poza dostępną tablicą
      // (np. dane się zmieniły bo sąsiednia noc została zarezerwowana),
      // resetuj do 0 + notify parent.
      if (!data.availableEarlyHours.includes(earlyHours)) {
        setEarlyHours(0);
      }
      if (!data.availableLateHours.includes(lateHours)) {
        setLateHours(0);
      }
    } catch (e) {
      if ((e as Error).name === "AbortError") return; // ignore aborted fetches
      const msg = (e as Error).message;
      console.error("[EarlyLateCheckinPicker] fetch failed:", msg);
      setError(msg);
      setApiData(null);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apartmentSlug, checkInDate, checkOutDate]);

  // Effect: debounced fetch przy zmianie dat / apartamentu
  useEffect(() => {
    // Reset wyborów przy zmianie kontekstu (inne daty / inny apt)
    setEarlyHours(0);
    setLateHours(0);

    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(fetchAvailability, DEBOUNCE_MS);

    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
      if (abortController.current) abortController.current.abort();
    };
  }, [fetchAvailability]);

  // Effect: notify parent o zmianach wyboru
  useEffect(() => {
    if (!apiData) {
      onChange(0, 0, 0);
      return;
    }
    const earlyGr =
      apiData.prices.early.find((o) => o.hours === earlyHours)?.gr ?? 0;
    const lateGr =
      apiData.prices.late.find((o) => o.hours === lateHours)?.gr ?? 0;
    onChange(earlyHours, lateHours, earlyGr + lateGr);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [earlyHours, lateHours, apiData]);

  // ─── Compute display values ─────────────────────────────────────
  const totalExtrasGr = apiData
    ? (apiData.prices.early.find((o) => o.hours === earlyHours)?.gr ?? 0) +
      (apiData.prices.late.find((o) => o.hours === lateHours)?.gr ?? 0)
    : 0;

  const hasAnySelection = earlyHours > 0 || lateHours > 0;

  // Render dropdown options (włącznie z greyed out dla niedostępnych)
  const renderOptions = (type: "early" | "late") => {
    if (!apiData) return null;
    const available =
      type === "early" ? apiData.availableEarlyHours : apiData.availableLateHours;
    // Renderujemy wszystkie 0-3 — niedostępne mają `disabled`
    return [0, 1, 2, 3].map((h) => {
      const isAvail = available.includes(h);
      const label = formatDropdownLabel(h, type, apiData.apartment.maxGuests);
      return (
        <option key={h} value={h} disabled={!isAvail}>
          {label}
          {!isAvail && " — niedostępne w tym terminie"}
        </option>
      );
    });
  };

  // ─── Render ─────────────────────────────────────────────────────
  return (
    <section className="rounded-2xl bg-white border border-neutral-200 p-6">
      {/* Toggle button — collapsed by default */}
      <button
        type="button"
        onClick={() => setIsExpanded(!isExpanded)}
        disabled={disabled}
        className="flex items-center justify-between w-full text-left disabled:opacity-50 disabled:cursor-not-allowed"
        aria-expanded={isExpanded}
        aria-controls="early-late-content"
      >
        <div>
          <h2 className="text-xl font-medium text-brand-dark">
            Opcje dodatkowe
          </h2>
          <p className="text-sm text-neutral-500 mt-1">
            Wcześniejsze meldowanie / późniejsze wymeldowanie
            {hasAnySelection && (
              <span className="ml-2 font-medium text-brand-dark">
                · wybrano +{formatPriceGr(totalExtrasGr)}
              </span>
            )}
          </p>
        </div>
        <span
          className="text-2xl text-neutral-400 transition-transform"
          style={{ transform: isExpanded ? "rotate(180deg)" : "rotate(0deg)" }}
          aria-hidden="true"
        >
          ⌄
        </span>
      </button>

      {/* Expanded content */}
      {isExpanded && (
        <div id="early-late-content" className="mt-6 space-y-5">
          {/* Loading state */}
          {loading && (
            <div className="text-sm text-neutral-500 italic">
              Sprawdzam dostępność…
            </div>
          )}

          {/* Error state */}
          {error && !loading && (
            <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">
              <strong>Błąd:</strong> {error}.{" "}
              <button
                type="button"
                onClick={fetchAvailability}
                className="underline hover:text-red-900"
              >
                Spróbuj ponownie
              </button>
            </div>
          )}

          {/* Główny content gdy data dostępna */}
          {apiData && !loading && !error && (
            <>
              <div className="text-xs text-neutral-500">
                Standardowo: check-in {STANDARD_CHECKIN}, check-out{" "}
                {STANDARD_CHECKOUT}. Cena{" "}
                {formatPriceGr(apiData.apartment.pricePerHourGr)}/godz
                {apiData.apartment.tier === "B" && " (apartament dla 7+ osób)"}.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Early check-in dropdown */}
                <div>
                  <label
                    htmlFor="early-checkin-select"
                    className="block text-[11px] font-bold uppercase tracking-wider text-neutral-700 mb-1"
                  >
                    Wcześniejsze meldowanie
                  </label>
                  <select
                    id="early-checkin-select"
                    value={earlyHours}
                    onChange={(e) => setEarlyHours(parseInt(e.target.value, 10))}
                    disabled={disabled}
                    className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-brand-dark focus:outline-none focus:ring-1 focus:ring-brand-dark disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {renderOptions("early")}
                  </select>
                </div>

                {/* Late check-out dropdown */}
                <div>
                  <label
                    htmlFor="late-checkout-select"
                    className="block text-[11px] font-bold uppercase tracking-wider text-neutral-700 mb-1"
                  >
                    Późniejsze wymeldowanie
                  </label>
                  <select
                    id="late-checkout-select"
                    value={lateHours}
                    onChange={(e) => setLateHours(parseInt(e.target.value, 10))}
                    disabled={disabled}
                    className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-brand-dark focus:outline-none focus:ring-1 focus:ring-brand-dark disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {renderOptions("late")}
                  </select>
                </div>
              </div>

              {/* Suma extras + actual times info */}
              {hasAnySelection && (
                <div className="rounded-lg bg-neutral-50 border border-neutral-200 p-4">
                  <div className="flex justify-between items-baseline">
                    <span className="text-sm text-neutral-600">
                      Twoje godziny pobytu:
                    </span>
                    <span className="text-sm font-medium text-neutral-900">
                      {earlyHours > 0
                        ? `check-in ${offsetTime(STANDARD_CHECKIN, -earlyHours)}`
                        : `check-in ${STANDARD_CHECKIN}`}
                      {" → "}
                      {lateHours > 0
                        ? `check-out ${offsetTime(STANDARD_CHECKOUT, +lateHours)}`
                        : `check-out ${STANDARD_CHECKOUT}`}
                    </span>
                  </div>
                  <div className="flex justify-between items-baseline mt-2 pt-2 border-t border-neutral-200">
                    <span className="text-sm text-neutral-600">
                      Dopłata za opcje dodatkowe:
                    </span>
                    <span className="text-base font-medium text-brand-dark">
                      +{formatPriceGr(totalExtrasGr)}
                    </span>
                  </div>
                </div>
              )}

              {/* Info gdy obie sąsiednie noce sprzedane → wszystko niedostępne */}
              {apiData.availableEarlyHours.length === 1 &&
                apiData.availableLateHours.length === 1 && (
                  <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-sm text-amber-800">
                    W wybranym terminie wcześniejsze meldowanie ani późniejsze
                    wymeldowanie nie są dostępne — sąsiednie noce są
                    zarezerwowane. Standardowy check-in {STANDARD_CHECKIN} i
                    check-out {STANDARD_CHECKOUT}.
                  </div>
                )}
            </>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * Helper inline — offset "HH:MM" o N godzin. Duplikat z `lib/early-late-checkin.ts`
 * (internal `offsetHours` nie jest exportowany — żeby uniknąć import-z-import).
 * Mała funkcja, OK do dupiacji.
 */
function offsetTime(time: string, offset: number): string {
  const [h, m] = time.split(":").map(Number);
  const newH = h + offset;
  return `${String(newH).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
