"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Cookie } from "lucide-react";
import {
  getConsent,
  saveConsent,
  ACCEPT_ALL_CATEGORIES,
  DEFAULT_CATEGORIES,
} from "../lib/cookie-consent";
import { CookiePreferencesModal } from "../components/CookiePreferencesModal";

/**
 * Cookie consent banner — pojawia się przy pierwszym wejściu na stronę.
 *
 * RODO compliance:
 *   - "Akceptuję wszystkie" i "Tylko niezbędne" mają RÓWNĄ wagę wizualną
 *     (UE Court ruling: reject must be as easy as accept). Nie ukrywamy
 *     "Reject" w third-level menu.
 *   - "Ustawienia" otwiera modal z granular toggle per kategoria.
 *   - Default kategorii w modal = OFF (poza essential) — explicit consent.
 *   - Po pierwszym kliknięciu znika i nie wraca do TTL (365 dni) lub
 *     do momentu klikania "Ustawienia cookies" w footerze.
 *
 * Wymiary:
 *   - Bottom-left card 380px na desktop, full-width minus margines na mobile
 *   - Nie blokuje interakcji ze stroną (gość może klikać apartamenty)
 *   - z-index niższy niż checkout/Stripe modale (z-40)
 */
export function CookieBanner() {
  // mounted = czy komponent sprawdził consent (uniknięcie SSR mismatch)
  const [mounted, setMounted] = useState(false);
  const [show, setShow] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => {
    setMounted(true);
    // Pokazuj banner tylko gdy brak zapisanej zgody
    setShow(!getConsent());
  }, []);

  const handleAcceptAll = () => {
    saveConsent(ACCEPT_ALL_CATEGORIES);
    setShow(false);
  };

  const handleEssentialOnly = () => {
    saveConsent(DEFAULT_CATEGORIES);
    setShow(false);
  };

  const handleSettings = () => {
    setShowSettings(true);
  };

  const handleSettingsSaved = () => {
    setShowSettings(false);
    setShow(false);
  };

  if (!mounted) return null;

  return (
    <>
      {show && (
        <div
          role="dialog"
          aria-label="Ustawienia cookies"
          aria-describedby="cookie-banner-description"
          className="fixed bottom-4 left-4 right-4 md:bottom-6 md:left-6 md:right-auto md:max-w-[400px] z-40 bg-white rounded-2xl border border-neutral-200 shadow-2xl p-5 animate-[slideUp_240ms_ease-out]"
        >
          <div className="flex items-start gap-3 mb-4">
            <div className="flex items-center justify-center w-10 h-10 rounded-full bg-brand-warm/15 flex-shrink-0">
              <Cookie size={20} className="text-brand-warm" />
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="font-semibold text-brand-dark mb-1">
                Cookies i prywatność
              </h3>
              <p
                id="cookie-banner-description"
                className="text-sm text-neutral-600 leading-relaxed"
              >
                Używamy cookies dla funkcjonalności strony, analityki ruchu i
                personalizacji treści. Zgodnie z RODO masz pełną kontrolę nad
                tym co akceptujesz.{" "}
                <Link
                  href="/polityka-prywatnosci"
                  className="underline hover:text-brand-dark"
                >
                  Więcej informacji
                </Link>
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={handleAcceptAll}
              className="w-full rounded-lg bg-brand-dark text-white py-2.5 text-sm font-medium hover:bg-neutral-700 transition-colors"
            >
              Akceptuję wszystkie
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleEssentialOnly}
                className="rounded-lg border border-neutral-300 text-neutral-700 py-2 text-sm font-medium hover:border-brand-dark hover:text-brand-dark transition-colors"
              >
                Tylko niezbędne
              </button>
              <button
                type="button"
                onClick={handleSettings}
                className="rounded-lg border border-neutral-300 text-neutral-700 py-2 text-sm font-medium hover:border-brand-dark hover:text-brand-dark transition-colors"
              >
                Ustawienia
              </button>
            </div>
          </div>
        </div>
      )}

      {showSettings && (
        <CookiePreferencesModal
          onClose={() => setShowSettings(false)}
          onSaved={handleSettingsSaved}
        />
      )}

      <style jsx>{`
        @keyframes slideUp {
          from {
            transform: translateY(20px);
            opacity: 0;
          }
          to {
            transform: translateY(0);
            opacity: 1;
          }
        }
      `}</style>
    </>
  );
}
