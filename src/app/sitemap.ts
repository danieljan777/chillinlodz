import type { MetadataRoute } from "next";
import { getListings } from "../lib/hostify";

/**
 * Sitemap programowy — generowany przy każdym build z aktualnego stanu
 * Hostify (lista apartamentów ze slugami). Strony statyczne mają stałe
 * `lastModified` (data ostatniej edycji content), apartamenty mają
 * dynamiczne `weekly` priority bo ceny/dostępność zmienia się często.
 *
 * Krok 9 audytu SEO:
 *  - dodane brakujące strony /regulamin, /polityka-prywatnosci, /rejestracja
 *  - lastModified jako stała data (zamiast `new Date()` na każdy fetch —
 *    Google traktuje "wszystko zmienione teraz" jako spam i ignoruje sygnał)
 */

// Data ostatniej znaczącej edycji content statycznego (regulamin / polityka /
// strony marketingowe). Aktualizuj gdy edytujesz te strony — Google użyje
// jako sygnał świeżości.
const STATIC_CONTENT_LAST_MODIFIED = new Date("2026-05-24");

// Strona główna i lista apartamentów — `daily` bo featured/sortowanie się
// zmienia codziennie z Hostify (rating, availability).
const DYNAMIC_LIST_LAST_MODIFIED = new Date();

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const listings = await getListings();
  const baseUrl = "https://chillinlodz.pl";

  // Apartamenty — używamy `weekly` priority 0.8 i bieżącej daty (cena/
  // availability zmienia się często, ale opis raz na tydzień max).
  const apartmentUrls: MetadataRoute.Sitemap = listings.map((listing) => ({
    url: `${baseUrl}/apartamenty/${listing.slug}`,
    lastModified: DYNAMIC_LIST_LAST_MODIFIED,
    changeFrequency: "weekly",
    priority: 0.8,
  }));

  return [
    {
      url: baseUrl,
      lastModified: DYNAMIC_LIST_LAST_MODIFIED,
      changeFrequency: "daily",
      priority: 1.0,
    },
    {
      url: `${baseUrl}/apartamenty`,
      lastModified: DYNAMIC_LIST_LAST_MODIFIED,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/o-nas`,
      lastModified: STATIC_CONTENT_LAST_MODIFIED,
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: `${baseUrl}/kontakt`,
      lastModified: STATIC_CONTENT_LAST_MODIFIED,
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: `${baseUrl}/faq`,
      lastModified: STATIC_CONTENT_LAST_MODIFIED,
      changeFrequency: "monthly",
      priority: 0.6, // FAQ ważne dla SEO long-tail + rich snippets — wyższe niż regulamin
    },
    {
      url: `${baseUrl}/regulamin`,
      lastModified: STATIC_CONTENT_LAST_MODIFIED,
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: `${baseUrl}/polityka-prywatnosci`,
      lastModified: STATIC_CONTENT_LAST_MODIFIED,
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: `${baseUrl}/rejestracja`,
      lastModified: STATIC_CONTENT_LAST_MODIFIED,
      changeFrequency: "monthly",
      priority: 0.4,
    },
    ...apartmentUrls,
  ];
}
