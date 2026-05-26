"use client";

import Script from "next/script";
import { useHasConsent } from "../lib/cookie-consent";

/**
 * Warunkowe ładowanie skryptów analitycznych/marketingowych po wyrażeniu zgody.
 *
 * KLUCZOWE: scripty są fizycznie WSTAWIANE do DOM dopiero po `analytics === true`
 * (i ewentualnie `marketing === true`). Bez tego ładowalibyśmy Google Analytics
 * przed zgodą użytkownika — łamanie RODO Art. 6 i ePrivacy.
 *
 * GOOGLE ANALYTICS 4:
 *   Inicjalizuje gtag z Google Consent Mode v2 — wysyła `consent default`
 *   z `analytics_storage: granted` po zgodzie + `ad_storage`/`ad_user_data`/
 *   `ad_personalization` granted lub denied zależnie od zgody marketing.
 *   To jest preferowana metoda integracji z cookie banner od marca 2024.
 *
 *   Konfiguracja:
 *     NEXT_PUBLIC_GA_MEASUREMENT_ID=G-XXXXXXXXXX  (w .env.local)
 *
 * META PIXEL (future):
 *   Aktualnie miejsce zarezerwowane. Gdy będziesz potrzebował, dodaj:
 *     NEXT_PUBLIC_META_PIXEL_ID=...
 *   i odkomentuj sekcję poniżej.
 *
 * REAKTYWNOŚĆ:
 *   Hook `useHasConsent` z `lib/cookie-consent.ts` wewnętrznie słucha
 *   `cookie-consent-changed` na window — gdy user zmieni zgodę przez banner
 *   lub modal preferences, komponent re-renderuje i odpowiednie scripty
 *   się załadują (next.js `<Script>` dba o jeden-raz załadowanie po
 *   `strategy="afterInteractive"`).
 *
 *   UWAGA: odwołanie zgody (analytics: true → false) NIE odładowuje już
 *   załadowanego scriptu (browsers nie wspierają unload JS). Cookies GA
 *   zostają — żeby je usunąć, user musi je wyczyścić ręcznie. To znane
 *   ograniczenie consent flow. W RODO akceptowalne, o ile dokumentujemy
 *   w Polityce cookies (i informujemy że można usunąć w przeglądarce).
 *
 * RÓŻNICA WOBEC PIETRYNA:
 *   - chillin używa hooka `useHasConsent(category)` z lib/cookie-consent
 *     (cleaner niż ręczne useState + addEventListener w Pietrynie)
 *   - chillin kategorie: `essential` zamiast Pietryny `necessary` —
 *     analitycznie identyczne, różna nomenklatura
 *   - chillin storage: cookie (nie localStorage) — wpływ tylko na backend
 *     consent, nie na UX
 */
export function AnalyticsScripts() {
  // Hook subskrybuje cookie-consent-changed na window — re-render gdy zgoda zmieni się.
  const analyticsAllowed = useHasConsent("analytics");
  const marketingAllowed = useHasConsent("marketing");

  // Tracking ID musi być w .env.local jako NEXT_PUBLIC_GA_MEASUREMENT_ID.
  // Brak ID = brak ładowania (np. lokalny dev bez env var).
  const gaId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;

  // Bez zgody analytics LUB bez tracking ID — nic nie renderujemy.
  // Bez tej linii Script wszedłby do DOM nawet bez zgody (browser cache'owałby).
  if (!analyticsAllowed || !gaId) return null;

  return (
    <>
      {/* ─── Google Analytics 4 z Consent Mode v2 ──────────────────── */}
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`}
        strategy="afterInteractive"
        id="ga-loader"
      />
      <Script id="ga-init" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          gtag('js', new Date());
          gtag('consent', 'default', {
            'analytics_storage': 'granted',
            'ad_storage': '${marketingAllowed ? "granted" : "denied"}',
            'ad_user_data': '${marketingAllowed ? "granted" : "denied"}',
            'ad_personalization': '${marketingAllowed ? "granted" : "denied"}',
          });
          gtag('config', '${gaId}', {
            anonymize_ip: true,
            cookie_flags: 'SameSite=None;Secure',
          });
        `}
      </Script>

      {/* ─── Meta Pixel — przygotowane na przyszłość ───────────────── */}
      {/*
        Gdy będziesz chciał włączyć Meta Pixel:
        1. Dodaj NEXT_PUBLIC_META_PIXEL_ID do .env.local
        2. Odkomentuj poniższy blok
        3. Upewnij się że "Marketing" jest opisany w polityce cookies

        {marketingAllowed && process.env.NEXT_PUBLIC_META_PIXEL_ID && (
          <Script id="meta-pixel" strategy="afterInteractive">
            {`
              !function(f,b,e,v,n,t,s){...}(window, document,'script',
              'https://connect.facebook.net/en_US/fbevents.js');
              fbq('init', '${process.env.NEXT_PUBLIC_META_PIXEL_ID}');
              fbq('track', 'PageView');
            `}
          </Script>
        )}
      */}
    </>
  );
}
