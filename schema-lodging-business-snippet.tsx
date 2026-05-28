/**
 * Schema.org JSON-LD dla podstrony apartamentu w chillinlodz.pl
 * ------------------------------------------------------------------
 * Wklej ten komponent na początek `src/app/apartamenty/[slug]/page.tsx`
 * (lub osadź jego JSX wewnątrz return komponentu strony).
 *
 * Wymagania:
 *   - Twój typ Listing musi mieć pola: id, name, slug, description,
 *     address (street, city, zip, lat, lng), images[], amenities[],
 *     maxGuests, bedrooms, bathrooms, basePrice, currency.
 *   - Ustaw w .env.local (lub w stałych): NEXT_PUBLIC_SITE_URL,
 *     NEXT_PUBLIC_BUSINESS_PHONE, NEXT_PUBLIC_BUSINESS_EMAIL.
 *
 * Walidacja po deploy:
 *   1) https://search.google.com/test/rich-results  → wpisz URL apartamentu
 *   2) https://validator.schema.org/                → wpisz URL apartamentu
 *   3) Google Search Console → Improvements → Local business (po ~2 tyg.)
 *
 * Pamiętaj o restarcie Passengera po deploy (touch tmp/restart.txt)
 * — zgodnie z Twoim scripts/deploy.sh.
 */

import type { Listing } from "@/lib/hostify";

type Props = {
  apartment: Listing;
};

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://chillinlodz.pl";
const BUSINESS_PHONE = process.env.NEXT_PUBLIC_BUSINESS_PHONE ?? "+48000000000";
const BUSINESS_EMAIL =
  process.env.NEXT_PUBLIC_BUSINESS_EMAIL ?? "info@chillinlodz.pl";
const BRAND_NAME = "ChillinLodz";

/**
 * Buduje obiekt JSON-LD typu Apartment (rozszerzenie LodgingBusiness).
 * Google rozpoznaje to jako lokalny biznes noclegowy i indeksuje współrzędne
 * geo do Map Google.
 */
function buildJsonLd(apartment: Listing) {
  const url = `${SITE_URL}/apartamenty/${apartment.slug}`;

  const images = (apartment.images ?? []).map((img) =>
    img.url.startsWith("http") ? img.url : `${SITE_URL}${img.url}`,
  );

  const amenityFeature = (apartment.amenities ?? []).map((name) => ({
    "@type": "LocationFeatureSpecification",
    name,
    value: true,
  }));

  return {
    "@context": "https://schema.org",
    "@type": "Apartment",
    "@id": `${url}#apartment`,
    name: apartment.name,
    description: apartment.description,
    url,
    telephone: BUSINESS_PHONE,
    email: BUSINESS_EMAIL,
    image: images.length > 0 ? images : undefined,
    brand: {
      "@type": "Brand",
      name: BRAND_NAME,
    },
    address: {
      "@type": "PostalAddress",
      streetAddress: apartment.address.street,
      addressLocality: apartment.address.city,
      postalCode: apartment.address.zip,
      addressCountry: "PL",
    },
    geo: {
      "@type": "GeoCoordinates",
      latitude: apartment.address.lat,
      longitude: apartment.address.lng,
    },
    hasMap: `https://www.google.com/maps/search/?api=1&query=${apartment.address.lat},${apartment.address.lng}`,
    numberOfRooms: apartment.bedrooms,
    numberOfBathroomsTotal: apartment.bathrooms,
    occupancy: {
      "@type": "QuantitativeValue",
      minValue: 1,
      maxValue: apartment.maxGuests,
    },
    amenityFeature: amenityFeature.length > 0 ? amenityFeature : undefined,
    priceRange: `${apartment.basePrice} ${apartment.currency}/noc`,
    checkinTime: "15:00:00+02:00",
    checkoutTime: "11:00:00+02:00",
    petsAllowed: false,
    smokingAllowed: false,
    isAccessibleForFree: false,
    // Wskazanie firmy macierzystej — ważne dla NAP-consistency
    parentOrganization: {
      "@type": "Organization",
      name: BRAND_NAME,
      url: SITE_URL,
      logo: `${SITE_URL}/logo.png`,
    },
  };
}

/**
 * Komponent do osadzenia w komponencie strony apartamentu.
 * Renderuje <script type="application/ld+json"> z pełną strukturą.
 */
export default function ApartmentJsonLd({ apartment }: Props) {
  const json = JSON.stringify(buildJsonLd(apartment));

  return (
    <script
      type="application/ld+json"
      // Next.js: dangerouslySetInnerHTML jest standardową drogą wstawiania JSON-LD
      dangerouslySetInnerHTML={{ __html: json }}
    />
  );
}

/* ---------------------------------------------------------------------------
 * UŻYCIE w src/app/apartamenty/[slug]/page.tsx:
 *
 *   import ApartmentJsonLd from "@/components/ApartmentJsonLd";
 *   import { apartments } from "@/data/apartments";
 *   import { notFound } from "next/navigation";
 *
 *   export default function Page({ params }: { params: { slug: string } }) {
 *     const apt = apartments.find((a) => a.slug === params.slug);
 *     if (!apt) return notFound();
 *
 *     return (
 *       <>
 *         <ApartmentJsonLd apartment={apt} />
 *         {/* ...reszta strony apartamentu... *\/}
 *       </>
 *     );
 *   }
 *
 * KROKI WDROŻENIA (zgodnie z Twoim flow chillinlodz.pl):
 *
 *   1. Zapisz ten plik jako: src/components/ApartmentJsonLd.tsx
 *   2. Edytuj src/app/apartamenty/[slug]/page.tsx — dodaj import i
 *      <ApartmentJsonLd apartment={apt} /> wewnątrz return.
 *   3. Uzupełnij .env.local lub .env.production na serwerze VHPL:
 *        NEXT_PUBLIC_SITE_URL=https://chillinlodz.pl
 *        NEXT_PUBLIC_BUSINESS_PHONE=+48XXXXXXXXX
 *        NEXT_PUBLIC_BUSINESS_EMAIL=info@chillinlodz.pl
 *   4. Uruchom lokalnie deploy: ./scripts/deploy.sh
 *   5. Pamiętaj o restarcie Passengera (touch tmp/restart.txt — robi to skrypt).
 *   6. Walidacja: otwórz https://search.google.com/test/rich-results i wklej
 *      kilka URL-i apartamentów. Każdy musi pokazać sekcję "Apartment".
 *   7. Po 7–14 dniach sprawdź Google Search Console → "Improvements".
 * ------------------------------------------------------------------------- */
