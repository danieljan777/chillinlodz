import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Inter } from "next/font/google";
import "./globals.css";
import { Header } from "../components/Header";
import { Footer } from "../components/Footer";
import { TestModeBanner } from "../components/TestModeBanner";
import { CookieBanner } from "../components/CookieBanner";
import { AnalyticsScripts } from "../components/AnalyticsScripts";
import { getCurrentUser } from "../lib/auth";

// ─── Fonts (next/font) ──────────────────────────────────────────────
//
// Cormorant Garamond — heading font. Cormorant pochodzi z next/font/google,
// dzięki czemu woff2 jest hostowane na naszym domain (zero CDN-call do
// fonts.googleapis.com → szybszy LCP, lepsze Core Web Vitals,
// plus zero IP-leak do Google = bonus dla RODO).
const headingFont = Cormorant_Garamond({
  subsets: ["latin", "latin-ext"],
  weight: ["300", "400", "500", "600"],
  display: "swap",
  variable: "--font-heading",
});

// Inter — body font. Te same wagi jak poprzednio (300/400/500/600).
const bodyFont = Inter({
  subsets: ["latin", "latin-ext"],
  weight: ["300", "400", "500", "600"],
  display: "swap",
  variable: "--font-body",
});

// ─── Metadata (SEO) ─────────────────────────────────────────────────

export const metadata: Metadata = {
  metadataBase: new URL("https://chillinlodz.pl"),
  title: {
    default: "Apartamenty Łódź — wynajem krótkoterminowy | Chill In Łódź",
    template: "%s | Chill In Łódź",
  },
  description:
    "Ponad 20 luksusowych apartamentów w centrum Łodzi — Piotrkowska, Manufaktura, Księży Młyn. Self check-in 24/7, bezpieczna płatność online. Rezerwuj teraz.",
  applicationName: "Chill In Łódź",
  authors: [{ name: "Chill In Łódź sp. z o.o." }],
  creator: "Chill In Łódź sp. z o.o.",
  publisher: "Chill In Łódź sp. z o.o.",
  referrer: "origin-when-cross-origin",
  formatDetection: {
    telephone: true,
    email: true,
    address: true,
  },
  openGraph: {
    type: "website",
    locale: "pl_PL",
    url: "https://chillinlodz.pl",
    siteName: "Chill In Łódź",
    title: "Chill In Łódź — Luxury Apartments",
    description:
      "Luksusowe apartamenty na wynajem krótkoterminowy w Łodzi. Komfort, styl i wygoda w sercu miasta.",
    images: [
      {
        url: "/og-image.jpg",
        secureUrl: "https://chillinlodz.pl/og-image.jpg",
        type: "image/jpeg",
        width: 1536,
        height: 688,
        alt: "Chill In Łódź — Luxury Apartments w Łodzi",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Chill In Łódź — Luxury Apartments",
    description: "Luksusowe apartamenty na wynajem krótkoterminowy w Łodzi.",
    images: ["/og-image.jpg"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  alternates: {
    canonical: "https://chillinlodz.pl",
    languages: {
      "pl-PL": "https://chillinlodz.pl",
      "x-default": "https://chillinlodz.pl",
    },
  },
};

// ─── Viewport (Next.js 15 wymaga osobnego eksportu) ────────────────

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  themeColor: "#9e8e7e",
  colorScheme: "light",
};

// ─── JSON-LD: LodgingBusiness (główny obiekt biznesu) ──────────────
//
// To jest klucz do Google Hotel Search, Knowledge Panel i rich
// snippetów z gwiazdkami w SERP. Pole `@id` z fragmentem "#business"
// pozwala innym schemom (np. Apartment) wskazywać na ten obiekt jako
// `containedInPlace` → tworzy graf semantyczny.
const lodgingBusinessJsonLd = {
  "@context": "https://schema.org",
  "@type": "LodgingBusiness",
  "@id": "https://chillinlodz.pl/#business",
  name: "Chill In Łódź",
  alternateName: "Chill In Łódź — Luxury Apartments",
  description:
    "Luksusowe apartamenty na wynajem krótkoterminowy w Łodzi. Ponad 20 obiektów w najlepszych lokalizacjach: Piotrkowska, Manufaktura, Księży Młyn.",
  url: "https://chillinlodz.pl",
  logo: "https://chillinlodz.pl/images/logo.png",
  image: "https://chillinlodz.pl/og-image.jpg",
  telephone: "+48-539-997-995",
  email: "kontakt@chillinlodz.pl",
  address: {
    "@type": "PostalAddress",
    streetAddress: "ul. Zygmunta Lorentza 4 lok. 19",
    addressLocality: "Łódź",
    postalCode: "91-083",
    addressRegion: "łódzkie",
    addressCountry: "PL",
  },
  geo: {
    "@type": "GeoCoordinates",
    latitude: 51.7592,
    longitude: 19.456,
  },
  priceRange: "250 PLN - 750 PLN",
  currenciesAccepted: "PLN",
  paymentAccepted: "Credit Card, BLIK, Apple Pay, Google Pay",
  numberOfRooms: 20,
  starRating: {
    "@type": "Rating",
    ratingValue: "5",
  },
  aggregateRating: {
    "@type": "AggregateRating",
    ratingValue: "9.7",
    bestRating: "10",
    worstRating: "1",
    ratingCount: "5000",
  },
  openingHoursSpecification: [
    {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: [
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
      ],
      opens: "09:00",
      closes: "18:00",
    },
    {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Saturday", "Sunday"],
      opens: "10:00",
      closes: "16:00",
    },
  ],
  sameAs: [
    "https://www.instagram.com/pietryna.apartments/",
    "https://www.facebook.com/pietryna.apartments",
  ],
  vatID: "PL7272895210",
  taxID: "727-289-52-10",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Read session once on the server — Header is hydrated with the user
  // already known, so there's no flash of "logged-out" state for returning
  // visitors.
  const user = await getCurrentUser();

  return (
    <html
      lang="pl"
      className={`${headingFont.variable} ${bodyFont.variable}`}
    >
      <head>
        {/* Preconnect do CDN Hostify — z którego ładuje się ~100 obrazów
            apartamentów na stronie /apartamenty. Skraca TTFB obrazów
            o ~100-300ms (TLS handshake i DNS lookup wykonane wcześniej). */}
        <link rel="preconnect" href="https://go.hostify.pl" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://go.hostify.pl" />

        {/* DNS prefetch dla Google Analytics — komponent AnalyticsScripts
            ładuje gtag.js TYLKO po zgodzie użytkownika (RODO Consent Mode v2).
            Prefetch redukuje latency pierwszego requestu o ~50-150ms. */}
        <link rel="dns-prefetch" href="https://www.google-analytics.com" />
        <link rel="dns-prefetch" href="https://www.googletagmanager.com" />

        {/* JSON-LD Structured Data — LodgingBusiness */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(lodgingBusinessJsonLd),
          }}
        />
      </head>
      <body className="flex min-h-screen flex-col">
        <Header user={user} />
        <CookieBanner />
        {/* Google Analytics 4 — warunkowe ładowanie po zgodzie analytics.
            Komponent czyta NEXT_PUBLIC_GA_MEASUREMENT_ID z env. Bez zgody
            lub bez ID nic nie renderuje (zero impact na performance/RODO). */}
        <AnalyticsScripts />
        <main className="flex-1">
          <TestModeBanner />
          {children}
        </main>
        <Footer />
      </body>
    </html>
  );
}
