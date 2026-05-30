import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.hostify.com",
      },
      {
        protocol: "https",
        hostname: "go.hostify.pl",
      },
    ],
    /**
     * Formaty wyjściowe Next.js Image — preferowany AVIF (~30-50% mniejszy
     * niż WebP przy podobnej jakości), z fallbackiem do WebP.
     * Klient dostaje najlepszy format który jego przeglądarka wspiera.
     * Paritet z pietrynaapartments.pl (dodane 2026-05-30, CWV fix).
     */
    formats: ["image/avif", "image/webp"],
    /**
     * Dozwolone wartości quality w komponentach Image.
     * 75 = default (thumbnails), 85 = galeria, 95 = hero/lightbox.
     */
    qualities: [75, 85, 95],
  },

  /**
   * 301 Permanent Redirects — SEO-friendly relokacja starych URL-i na nowe.
   *
   * Trzymamy mapowanie OLD_SLUG → NEW_SLUG dla apartamentów których slugi
   * skróciliśmy w SLUG_TO_HOSTIFY_ID (lib/hostify.ts). Stary URL przekierowuje
   * się permanently — Google przeniesie ranking, klienci z zakładkami trafią
   * na nowy URL automatycznie.
   *
   * Wzorzec: każdy redirect ma `permanent: true` (301, nie 302) bo to trwała
   * zmiana — slugi w SLUG_TO_HOSTIFY_ID są stabilnymi deklaracjami.
   */
  async redirects() {
    return [
      // Piotrkowska 77 — skrócony slug (z 89 znaków do 14).
      // Stary URL: wynik slugify("Piotrkowska 77 4 separete Bedrooms 4 osobne
      // pokoje z osobna łazienką i kuchnią na korytarzu") = długi i nieczytelny.
      // Nowy URL: `piotrkowska-77` (bardziej SEO-friendly + krótszy).
      // Zachowujemy redirect dla zakładek klientów + Google indexu.
      {
        source:
          "/apartamenty/piotrkowska-77-4-separete-bedrooms-4-osobne-pokoje-z-osobna-lazienka-i-kuchnia-na-korytarzu",
        destination: "/apartamenty/piotrkowska-77",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
