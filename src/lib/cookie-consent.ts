"use client";

import { useState, useEffect } from "react";

/**
 * Cookie consent — RODO/GDPR compliant.
 *
 * Wspiera 4 kategorie cookies:
 *   - essential: zawsze on (sesja, auth, voucher) — RODO nie wymaga zgody
 *   - analytics: GA4, Plausible, Hotjar (default OFF)
 *   - marketing: Meta Pixel, Google Ads remarketing (default OFF)
 *   - functional: preferencje (waluta, język, recently viewed) — soft (default OFF)
 *
 * Mechanizm:
 *   - Stan zapisany w cookie `cookie_consent_v1` (JSON, base64-encoded)
 *   - TTL 365 dni — RODO wymaga ponownego pytania nie rzadziej niż raz w roku
 *   - Brak cookie = banner się pokazuje
 *   - Granularne ustawienia dostępne przez modal "Ustawienia cookies"
 *   - Re-open z footer ("Ustawienia cookies") — RODO wymaga możliwości zmiany w każdej chwili
 *
 * Wersjonowanie: jeśli kategorie się zmienią, zwiększamy CONSENT_VERSION
 * → poprzednie zgody są ignorowane, banner pojawia się ponownie.
 */

const COOKIE_NAME = "cookie_consent_v1";
const CONSENT_VERSION = "1.0";
const TTL_DAYS = 365;
const CHANGE_EVENT = "cookie-consent-changed";

export interface ConsentCategories {
  /** Niezbędne — zawsze true, nie da się wyłączyć (sesja, auth, voucher). */
  essential: true;
  /** Analityczne — Google Analytics, Hotjar itp. */
  analytics: boolean;
  /** Marketingowe — Meta Pixel, Google Ads remarketing. */
  marketing: boolean;
  /** Funkcjonalne — preferencje (waluta, język, recently viewed). */
  functional: boolean;
}

export interface ConsentState {
  categories: ConsentCategories;
  /** ISO datetime kiedy gość kliknął zapisz. */
  date: string;
  version: string;
}

export const DEFAULT_CATEGORIES: ConsentCategories = {
  essential: true,
  analytics: false,
  marketing: false,
  functional: false,
};

/** Jeden gotowy preset — accept all (gdy gość klika "Akceptuję wszystkie"). */
export const ACCEPT_ALL_CATEGORIES: ConsentCategories = {
  essential: true,
  analytics: true,
  marketing: true,
  functional: true,
};

// ── Read / write ──────────────────────────────────────────────

export function getConsent(): ConsentState | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(
    new RegExp(`(?:^|; )${COOKIE_NAME}=([^;]+)`)
  );
  if (!match) return null;
  try {
    const decoded = decodeURIComponent(match[1]);
    const parsed = JSON.parse(decoded) as ConsentState;
    // Wersja się zmieniła → traktuj jako brak zgody
    if (parsed.version !== CONSENT_VERSION) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveConsent(categories: ConsentCategories): void {
  if (typeof document === "undefined") return;
  const state: ConsentState = {
    categories,
    date: new Date().toISOString(),
    version: CONSENT_VERSION,
  };
  const value = encodeURIComponent(JSON.stringify(state));
  const maxAge = TTL_DAYS * 24 * 60 * 60;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${COOKIE_NAME}=${value}; Max-Age=${maxAge}; Path=/; SameSite=Lax${secure}`;
  // Notify listeners (banner, hooks)
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
}

export function clearConsent(): void {
  if (typeof document === "undefined") return;
  document.cookie = `${COOKIE_NAME}=; Max-Age=0; Path=/`;
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
}

// ── Hook do użycia w komponentach ──────────────────────────────

/**
 * React hook — zwraca aktualny stan zgody i listenuje na zmiany
 * (banner, footer link). Bezpieczne SSR — zwraca null podczas SSR.
 */
export function useCookieConsent(): ConsentState | null {
  const [consent, setConsent] = useState<ConsentState | null>(null);

  useEffect(() => {
    setConsent(getConsent());
    const listener = () => setConsent(getConsent());
    window.addEventListener(CHANGE_EVENT, listener);
    return () => window.removeEventListener(CHANGE_EVENT, listener);
  }, []);

  return consent;
}

/**
 * Convenience hook — zwraca true gdy gość zezwolił na daną kategorię.
 * Używać przed ładowaniem GA4, Meta Pixel itp.
 *
 * Przykład:
 *   const allowAnalytics = useHasConsent("analytics");
 *   if (allowAnalytics) loadGoogleAnalytics();
 */
export function useHasConsent(
  category: keyof ConsentCategories
): boolean {
  const consent = useCookieConsent();
  if (!consent) return category === "essential"; // bez zgody — tylko essential
  return consent.categories[category] === true;
}
