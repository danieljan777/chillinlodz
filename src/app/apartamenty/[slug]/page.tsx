import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import {
  Users,
  BedDouble,
  Bath,
  MapPin,
  ChevronLeft,
  Check,
  Heart,
  Maximize,
} from "lucide-react";
import { getListings, getListingBySlug, getBookingUrl } from "../../../lib/hostify";
import { BookingWidget } from "../../../components/BookingWidget";
import { ApartmentMap } from "../../../components/ApartmentMap";
import { ApartmentGallery } from "../../../components/ApartmentGallery";
import { Description } from "../../../components/Description";
import { ShareButton } from "../../../components/ShareButton";
import { OfferRequestModalButton } from "../../../components/OfferRequestModal";
import { MobileBookingBar } from "../../../components/MobileBookingBar";
import { ReviewsSection } from "../../../components/ReviewsSection";

interface PageProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  const listings = await getListings();
  return listings.map((listing) => ({ slug: listing.slug }));
}

/**
 * Krok 11 audytu SEO — helpers do truncate title/description bez łamania
 * w połowie słowa lub zdania. Google SERP obcina:
 *   - title ~58-60 znaków (zostawiamy bufor 55)
 *   - description ~155-160 znaków (zostawiamy bufor 158)
 * Hostify zwraca długie nazwy ("Pietryna Apartments - Private Sauna...") i
 * opisy z \n\n — bez sanitizacji wyglądają tanio w wynikach wyszukiwania.
 */
function trimTitle(name: string, max = 35): string {
  if (name.length <= max) return name;
  const sliced = name.slice(0, max);
  const lastSpace = sliced.lastIndexOf(" ");
  return (lastSpace > max - 12 ? sliced.slice(0, lastSpace) : sliced) + "…";
}

function trimDesc(s: string, max = 158): string {
  // \n\n + multiple spaces → single space. Tabulacje/CR też usuwamy.
  const flat = s.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const sliced = flat.slice(0, max);
  const lastSpace = sliced.lastIndexOf(" ");
  return (lastSpace > max - 30 ? sliced.slice(0, lastSpace) : sliced) + "…";
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const apartment = await getListingBySlug(slug);
  if (!apartment) return {};

  const shortName = trimTitle(apartment.name, 35);
  const description = trimDesc(
    apartment.shortDescription || apartment.description
  );

  return {
    title: `${shortName} — Apartament w Łodzi`,
    description,
    openGraph: {
      title: `${shortName} | Chill In Łódź`,
      description,
      images: apartment.images.slice(0, 4).map((img) => ({
        url: img.url,
        alt: img.caption || apartment.name,
      })),
    },
    alternates: {
      canonical: `https://chillinlodz.pl/apartamenty/${slug}`,
    },
  };
}

export default async function ApartmentPage({ params }: PageProps) {
  const { slug } = await params;
  const apartment = await getListingBySlug(slug);

  if (!apartment) {
    notFound();
  }

  return (
    // pb-24 md:pb-0 — kompensuje wysokość MobileBookingBar żeby footer
    // i ostatnia sekcja nie chowały się pod sticky barem na mobile.
    <div className="pt-20 pb-24 md:pb-0">
      {/* Breadcrumb */}
      <div className="mx-auto max-w-7xl px-6 py-4 lg:px-8">
        <Link
          href="/apartamenty"
          className="inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-brand-dark transition-colors"
        >
          <ChevronLeft size={16} />
          Wszystkie apartamenty
        </Link>
      </div>

      {/* Image Gallery */}
      <div className="mx-auto max-w-7xl px-6 lg:px-8">
        <ApartmentGallery
          images={apartment.images}
          apartmentName={apartment.name}
        />
      </div>

      {/* Content */}
      <div className="mx-auto max-w-7xl px-6 py-10 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
          {/* Left — Details */}
          <div className="lg:col-span-2">
            {/* Title & actions */}
            <div className="flex items-start justify-between">
              <div>
                <h1 className="text-3xl md:text-4xl text-brand-dark">
                  {apartment.name}
                </h1>
                {/* Podtytuł SEO — gwarantuje że każdy apartament ma "Łódź"
                    + ulicę widoczne tuż pod h1, niezależnie od nazwy
                    apartamentu (np. "Space Age Residence" bez lokacji). */}
                <p className="mt-1 text-sm text-brand-warm">
                  Apartament na wynajem w Łodzi
                  {apartment.address.street
                    ? ` — ${apartment.address.street}`
                    : ""}
                </p>
                <address className="mt-2 flex items-center gap-2 text-neutral-500 not-italic">
                  <MapPin size={16} />
                  {apartment.address.street}, {apartment.address.city}
                </address>
              </div>
              <div className="flex gap-3">
                <ShareButton
                  title={apartment.name}
                  text={`Sprawdź ten apartament w Łodzi: ${apartment.name}`}
                />
                <a
                  href={`mailto:kontakt@chillinlodz.pl?subject=${encodeURIComponent(`Zapytanie o apartament: ${apartment.name}`)}&body=${encodeURIComponent(`Dzień dobry,\n\nchciałbym/chciałabym zapytać o dostępność apartamentu „${apartment.name}".\n\nInteresujący mnie termin:\n  Przyjazd: \n  Wyjazd:   \n  Liczba gości: \n\nZ poważaniem`)}`}
                  className="rounded-full border border-neutral-200 p-2.5 text-neutral-500 hover:text-red-500 hover:border-red-300 transition-colors"
                  aria-label="Zapytaj o termin"
                  title="Zapytaj o termin"
                >
                  <Heart size={18} />
                </a>
                <OfferRequestModalButton
                  apartmentName={apartment.name}
                  apartmentSlug={apartment.slug}
                />
              </div>
            </div>

            {/* Quick stats */}
            <div className="mt-6 flex flex-wrap gap-6 border-b border-neutral-100 pb-8">
              <div className="flex items-center gap-2 text-neutral-600">
                <Users size={18} className="text-brand-warm" />
                <span className="text-sm">
                  Do {apartment.maxGuests} gości
                </span>
              </div>
              <div className="flex items-center gap-2 text-neutral-600">
                <BedDouble size={18} className="text-brand-warm" />
                <span className="text-sm">
                  {apartment.bedrooms}{" "}
                  {apartment.bedrooms === 1
                    ? "sypialnia"
                    : apartment.bedrooms < 5
                    ? "sypialnie"
                    : "sypialni"}
                </span>
              </div>
              <div className="flex items-center gap-2 text-neutral-600">
                <Bath size={18} className="text-brand-warm" />
                <span className="text-sm">
                  {apartment.bathrooms}{" "}
                  {apartment.bathrooms === 1 ? "łazienka" : "łazienki"}
                </span>
              </div>
              {apartment.area && (
                <div className="flex items-center gap-2 text-neutral-600">
                  <Maximize size={18} className="text-brand-warm" />
                  <span className="text-sm">
                    {apartment.area}{" "}
                    {apartment.areaUnit === "feet" ? "ft²" : "m²"}
                  </span>
                </div>
              )}
            </div>

            {/* Booking Widget — tylko mobile, desktop ma go w prawej kolumnie */}
            <div className="lg:hidden py-8 border-b border-neutral-100">
              <Suspense
                fallback={
                  <div className="rounded-xl border border-neutral-200 bg-white p-6 text-sm text-neutral-400">
                    Ładowanie kalendarza…
                  </div>
                }
              >
                <BookingWidget apartment={apartment} />
              </Suspense>
            </div>

            {/* Description — z toggle "Czytaj więcej" gdy opis jest długi */}
            <div className="py-8 border-b border-neutral-100">
              <h2 className="text-2xl text-brand-dark mb-4">
                O apartamencie
              </h2>
              <Description text={apartment.description} maxLines={5} />
            </div>

            {/* Amenities */}
            <div className="py-8 border-b border-neutral-100">
              <h2 className="text-2xl text-brand-dark mb-6">
                Co oferujemy
              </h2>
              <div className="grid grid-cols-2 gap-4">
                {apartment.amenities.map((amenity) => (
                  <div
                    key={amenity}
                    className="flex items-center gap-3 text-neutral-600"
                  >
                    <Check
                      size={16}
                      className="text-brand-warm flex-shrink-0"
                    />
                    <span className="text-sm">{amenity}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Reviews — pełne recenzje BCom z tekstem. Renderowane tylko gdy
                są dostępne (apartament ma ≥1 recenzję z komentarzem). */}
            {apartment.reviews && apartment.reviews.length > 0 && (
              <ReviewsSection
                reviews={apartment.reviews}
                avgRating={apartment.rating}
                totalCount={apartment.reviewsCount}
              />
            )}

            {/* Location */}
            <div className="py-8">
              <h2 className="text-2xl text-brand-dark mb-4">
                Lokalizacja
              </h2>
              <p className="text-neutral-500 text-sm mb-2">
                {apartment.address.street}, {apartment.address.zip}{" "}
                {apartment.address.city}
              </p>
              {/*
                Numer ewidencyjny (#9 — compliance UM Łodzi V/2026).
                Dyskretna linijka pod adresem — wymóg ustawowy "jawnego
                wyświetlania" numeru wpisu do ewidencji obiektów świadczących
                usługi hotelarskie. Font 11px, gray, monospace dla numeru.
                Render warunkowy: gdy listing nie ma numeru (SLUG_TO_EVIDENCJA_NUMBER
                pusty dla tego slug), sekcja nie wyświetla się.
              */}
              {apartment.evidencjaNumber && (
                <p className="text-neutral-400 text-[11px] leading-snug mb-4">
                  Numer ewidencyjny:{" "}
                  <span className="font-mono text-neutral-500">
                    {apartment.evidencjaNumber}
                  </span>
                  <br />
                  <span className="text-[10px]">
                    Wpis do ewidencji innych obiektów świadczących usługi
                    hotelarskie m. Łodzi
                  </span>
                </p>
              )}
              <ApartmentMap
                lat={apartment.address.lat}
                lng={apartment.address.lng}
                name={apartment.name}
              />
            </div>
          </div>

          {/* Right — Booking Widget. ID="booking-widget" jest używany przez
              MobileBookingBar do (a) IntersectionObserver — chowanie paska
              gdy widget już widoczny, (b) smooth scroll z paska na klik. */}
          <div id="booking-widget" className="lg:col-span-1 scroll-mt-24 hidden lg:block">
            <Suspense
              fallback={
                <div className="rounded-xl border border-neutral-200 bg-white p-6 text-sm text-neutral-400">
                  Ładowanie kalendarza…
                </div>
              }
            >
              <BookingWidget apartment={apartment} />
            </Suspense>
          </div>
        </div>
      </div>

      {/* Mobile-only sticky CTA bar — pojawia się dopóki BookingWidget
          nie jest widoczny w viewport (IntersectionObserver). */}
      <MobileBookingBar apartment={apartment} />

      {/* JSON-LD for this apartment — Krok 4 audytu SEO.
          @type ["Apartment", "LodgingBusiness"] daje 2 rich result types
          jednocześnie. AggregateRating + review (top 5) → gwiazdki w SERP.
          containedInPlace odwołuje się przez @id do głównego business
          obiektu w layout.tsx, budując graf semantyczny. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(buildApartmentJsonLd(apartment)),
        }}
      />

      {/* BreadcrumbList — pokazuje breadcrumby w SERP zamiast surowego URL.
          Daje wyższy CTR i lepszą semantykę. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              {
                "@type": "ListItem",
                position: 1,
                name: "Strona główna",
                item: "https://chillinlodz.pl",
              },
              {
                "@type": "ListItem",
                position: 2,
                name: "Apartamenty",
                item: "https://chillinlodz.pl/apartamenty",
              },
              {
                "@type": "ListItem",
                position: 3,
                name: apartment.name,
                item: `https://chillinlodz.pl/apartamenty/${apartment.slug}`,
              },
            ],
          }),
        }}
      />
    </div>
  );
}

/**
 * Buduje pełny JSON-LD dla apartamentu (Krok 4 audytu SEO).
 *
 * Zwraca obiekt z `@type: ["Apartment", "LodgingBusiness"]` — to umożliwia
 * dual rich-snippet (Apartment dla mieszkania + LodgingBusiness dla
 * gwiazdek + ceny). Pola Hostify (rating, reviews, amenities) trafiają
 * 1:1 do schemy.
 *
 * Pola statyczne (checkinTime, checkoutTime, petsAllowed, smokingAllowed)
 * pochodzą z regulaminu — wszystkie apartamenty mają identyczne zasady.
 */
function buildApartmentJsonLd(
  apartment: Awaited<ReturnType<typeof getListingBySlug>>
) {
  if (!apartment) return {};

  const base: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": ["Apartment", "LodgingBusiness"],
    "@id": `https://chillinlodz.pl/apartamenty/${apartment.slug}#apartment`,
    name: apartment.name,
    description: apartment.description,
    url: `https://chillinlodz.pl/apartamenty/${apartment.slug}`,
    // telephone + email — wymagane dla LodgingBusiness (Google Rich Results).
    // Te same dane co główny LodgingBusiness w layout.tsx.
    telephone: "+48-539-997-995",
    email: "kontakt@chillinlodz.pl",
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
    numberOfBedrooms: apartment.bedrooms,
    numberOfRooms: apartment.bedrooms,
    numberOfBathroomsTotal: apartment.bathrooms,
    occupancy: {
      "@type": "QuantitativeValue",
      maxValue: apartment.maxGuests,
      unitCode: "C62", // ISO unit code: "one" (count of guests)
    },
    petsAllowed: false,
    smokingAllowed: false,
    checkinTime: "16:00",
    checkoutTime: "11:00",
    // priceRange — Google Rich Results recommends na poziomie
    // LodgingBusiness/Hotel (nie tylko w offers). Format konkretny zamiast
    // skrótu "$$" - lepiej dla Knowledge Panel.
    priceRange: `${apartment.basePrice} ${apartment.currency} - ${apartment.basePrice * 2} ${apartment.currency}`,
    currenciesAccepted: apartment.currency,
    paymentAccepted: "Credit Card, BLIK, Apple Pay, Google Pay",
    offers: {
      "@type": "Offer",
      price: apartment.basePrice,
      priceCurrency: apartment.currency,
      priceValidUntil: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)
        .toISOString()
        .split("T")[0],
      availability: "https://schema.org/InStock",
      url: `https://chillinlodz.pl/apartamenty/${apartment.slug}`,
    },
    // image jako array ImageObject — Google preferuje strukturalne dane
    // (z caption) zamiast plain URL array. Limit 10 żeby JSON-LD nie urósł
    // do 100KB przy galeriach 50+ zdjęć.
    image: apartment.images.slice(0, 10).map((img) => ({
      "@type": "ImageObject",
      url: img.url,
      ...(img.caption ? { caption: img.caption } : {}),
    })),
    amenityFeature: apartment.amenities.map((a) => ({
      "@type": "LocationFeatureSpecification",
      name: a,
      value: true,
    })),
    // Powiązanie z głównym LodgingBusiness w layout.tsx — buduje graf
    // semantyczny "ten apartament należy do Chill In Łódź sp. z o.o."
    containedInPlace: {
      "@id": "https://chillinlodz.pl/#business",
    },
  };

  // Powierzchnia jeśli mamy — schema.org floorSize z QuantitativeValue
  if (apartment.area && apartment.areaUnit) {
    base.floorSize = {
      "@type": "QuantitativeValue",
      value: apartment.area,
      unitCode: apartment.areaUnit === "feet" ? "FTK" : "MTK", // UN/CEFACT: square foot / meter
    };
  }

  // AggregateRating jeśli mamy oceny (Booking.com 1-10 → schema.org 1-10).
  // bestRating: "10" bo Hostify zwraca BCom rating w skali 1-10.
  if (apartment.rating && apartment.reviewsCount && apartment.reviewsCount > 0) {
    base.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: apartment.rating.toFixed(1),
      bestRating: "10",
      worstRating: "1",
      ratingCount: apartment.reviewsCount,
    };
  }

  // Top 5 recenzji do schema (Google rzadko wyświetla więcej, plus mniejszy
  // bundle JSON-LD = szybszy parsing). Sortowanie po ratingu malejąco —
  // pokazujemy najlepsze opinie pierwsze.
  if (apartment.reviews && apartment.reviews.length > 0) {
    const topReviews = [...apartment.reviews]
      .sort((a, b) => b.rating - a.rating)
      .slice(0, 5)
      .filter((r) => r.text && r.text.trim().length > 0);

    if (topReviews.length > 0) {
      base.review = topReviews.map((r) => ({
        "@type": "Review",
        reviewRating: {
          "@type": "Rating",
          ratingValue: r.rating.toFixed(1),
          bestRating: "10",
          worstRating: "1",
        },
        author: {
          "@type": "Person",
          name: r.guestName || "Anonim",
        },
        reviewBody: r.text.slice(0, 500),
        ...(r.date ? { datePublished: r.date } : {}),
      }));
    }
  }

  return base;
}
