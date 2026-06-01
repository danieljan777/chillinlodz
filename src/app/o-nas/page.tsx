import type { Metadata } from "next";
import Link from "next/link";
import { Award, Users, Home, Heart } from "lucide-react";

export const metadata: Metadata = {
  title: "O nas — Chill In Łódź",
  description:
    "Poznaj Chill In Łódź — zespół pasjonatów zarządzających ponad 20 luksusowymi apartamentami na wynajem krótkoterminowy w Łodzi.",
  alternates: {
    canonical: "https://chillinlodz.pl/o-nas",
  },
};

// JSON-LD: Organization + AggregateRating — wykorzystuje statystyki
// pokazywane w UI (5000+ gości, 9.7/10). Bez tego stat są tylko ozdobą
// wizualną — z JSON-LD Google może je użyć w Knowledge Panel i SERP.
const organizationJsonLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  "@id": "https://chillinlodz.pl/#organization",
  name: "Chill In Łódź sp. z o.o.",
  alternateName: "Chill In Łódź",
  url: "https://chillinlodz.pl",
  logo: "https://chillinlodz.pl/images/logo.png",
  description:
    "Firma specjalizująca się w wynajmie krótkoterminowym luksusowych apartamentów w Łodzi. Ponad 20 obiektów w najlepszych lokalizacjach.",
  foundingDate: "2020",
  vatID: "PL7272895210",
  taxID: "727-289-52-10",
  address: {
    "@type": "PostalAddress",
    streetAddress: "ul. Zygmunta Lorentza 4 lok. 19",
    addressLocality: "Łódź",
    postalCode: "91-083",
    addressRegion: "łódzkie",
    addressCountry: "PL",
  },
  contactPoint: {
    "@type": "ContactPoint",
    telephone: "+48-539-997-995",
    email: "kontakt@chillinlodz.pl",
    contactType: "customer service",
    areaServed: "PL",
    availableLanguage: ["Polish", "English"],
  },
  sameAs: [
    "https://www.instagram.com/pietryna.apartments/",
    "https://www.facebook.com/pietryna.apartments",
  ],
  aggregateRating: {
    "@type": "AggregateRating",
    ratingValue: "9.7",
    bestRating: "10",
    worstRating: "1",
    ratingCount: "5000",
  },
};

export default function ONasPage() {
  return (
    <div className="pt-20">
      {/* JSON-LD Organization + AggregateRating — Krok 8 audytu SEO */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(organizationJsonLd),
        }}
      />
      {/* Hero */}
      <div className="bg-neutral-50 py-20">
        <div className="mx-auto max-w-4xl px-6 text-center">
          <h1 className="text-4xl md:text-5xl text-brand-dark">
            O nas
          </h1>
          <p className="mt-2 text-lg text-brand-warm font-[var(--font-heading)]">
            Chill In Łódź — Luxury Apartments
          </p>
          <p className="mt-6 text-neutral-600 leading-relaxed max-w-2xl mx-auto">
            Jesteśmy firmą specjalizującą się w wynajmie krótkoterminowym
            luksusowych apartamentów w Łodzi. Nasza misja to zapewnienie gościom
            niezapomnianego pobytu, łączącego wygodę domu z luksusem hotelu.
          </p>
        </div>
      </div>

      {/* Stats */}
      <div className="py-16 border-b border-neutral-100">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
            {[
              { icon: Home, value: "20+", label: "Apartamentów" },
              { icon: Users, value: "5000+", label: "Zadowolonych gości" },
              { icon: Award, value: "9.7", label: "Średnia ocena (1–10)" },
              { icon: Heart, value: "98%", label: "Poleca nas" },
            ].map((stat) => (
              <div key={stat.label} className="text-center">
                <stat.icon
                  size={28}
                  className="mx-auto text-brand-warm mb-3"
                  strokeWidth={1.5}
                />
                <p className="text-3xl font-light text-brand-dark font-[var(--font-heading)]">
                  {stat.value}
                </p>
                <p className="mt-1 text-sm text-neutral-500">{stat.label}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Story */}
      <div className="py-20">
        <div className="mx-auto max-w-4xl px-6">
          <h2 className="text-3xl text-brand-dark text-center mb-10">
            Nasza historia
          </h2>
          <div className="space-y-6 text-neutral-600 leading-relaxed">
            <p>
              Chill In Łódź powstało z pasji do gościnności i miłości do miasta.
              Jako firma Chill In Lodz sp. z o.o. zarządzamy ponad 20
              apartamentami rozmieszczonymi w najciekawszych lokalizacjach Łodzi.
            </p>
            <p>
              Każdy z naszych apartamentów jest starannie wybrany i urządzony —
              od industrialnych loftów przy Piotrkowskiej, przez klimatyczne
              studia na Księży Młynie, po nowoczesne penthouse&apos;y z widokiem na
              panoramę miasta. Dbamy o każdy detal: od jakości pościeli, przez
              wyposażenie kuchni, po szybkie Wi-Fi i smart TV.
            </p>
            <p>
              Współpracujemy z najlepszymi platformami rezerwacyjnymi — Airbnb,
              Booking.com, a nasz system zarządzania Hostify zapewnia, że
              kalendarze i ceny są zawsze aktualne. Dzięki temu nasi goście
              mogą rezerwować z pewnością, że ich pobyt będzie dokładnie taki,
              jakiego oczekują.
            </p>
          </div>
        </div>
      </div>

      {/* Values */}
      <div className="bg-neutral-50 py-20">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          <h2 className="text-3xl text-brand-dark text-center mb-12">
            Nasze wartości
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
            {[
              {
                title: "Jakość bez kompromisów",
                desc: "Każdy apartament przechodzi rygorystyczną kontrolę jakości. Regularnie inwestujemy w modernizację wyposażenia, aby zapewnić najwyższy standard pobytu.",
              },
              {
                title: "Gość na pierwszym miejscu",
                desc: "Elastyczne zameldowanie, szybka komunikacja i indywidualne podejście. Jesteśmy dostępni, gdy nas potrzebujesz, i dyskretni, gdy chcesz odpocząć.",
              },
              {
                title: "Łódź w sercu",
                desc: "Kochamy nasze miasto i chcemy je pokazywać od najlepszej strony. Nasze apartamenty to nie tylko noclegi — to brama do odkrywania Łodzi.",
              },
            ].map((value) => (
              <div key={value.title} className="text-center">
                <h3 className="text-xl text-brand-dark mb-3">{value.title}</h3>
                <p className="text-sm text-neutral-500 leading-relaxed">
                  {value.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* CTA */}
      <div className="py-20">
        <div className="mx-auto max-w-3xl px-6 text-center">
          <h2 className="text-3xl text-brand-dark">
            Gotowy na pobyt w Łodzi?
          </h2>
          <p className="mt-4 text-neutral-500">
            Wybierz swój idealny apartament i zarezerwuj teraz.
          </p>
          <Link
            href="/apartamenty"
            className="mt-8 inline-block rounded-sm bg-brand-dark px-10 py-4 text-sm font-medium text-white transition-all hover:bg-neutral-700"
          >
            Przeglądaj apartamenty
          </Link>
        </div>
      </div>
    </div>
  );
}
