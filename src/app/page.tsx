import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { Suspense } from "react";
import { MapPin, Shield, Star, Clock } from "lucide-react";
import { SearchBar } from "../components/SearchBar";
import { ApartmentsFeed } from "../components/ApartmentsFeed";
import { ApartmentsSkeleton } from "../components/ApartmentsSkeleton";

// Override domyślnego title z layout.tsx — strona główna ma być wprost
// celowana w polskie słowa kluczowe ("Apartamenty Łódź", "wynajem
// krótkoterminowy") zamiast generycznego "Luxury Apartments".
// Title 55 znaków, description 159 znaków — w sweet-spot Google SERP.
export const metadata: Metadata = {
  title: "Apartamenty Łódź — wynajem krótkoterminowy | Chill In Łódź",
  description:
    "Ponad 20 luksusowych apartamentów w centrum Łodzi — Piotrkowska, Manufaktura, Księży Młyn. Self check-in 24/7, bezpieczna płatność online. Rezerwuj teraz.",
  alternates: { canonical: "https://chillinlodz.pl" },
};

export default async function HomePage() {
  return (
    <>
      {/* ── Hero Section (clean white background) ──────────── */}
      <section className="bg-white pt-28 md:pt-32 pb-12 md:pb-16">
        <div className="mx-auto max-w-5xl px-6 text-center">
          <h1 className="text-4xl md:text-5xl lg:text-6xl font-light text-brand-dark tracking-tight leading-tight">
            Apartamenty w Łodzi
            <br />
            <span className="text-brand-warm">na wynajem krótkoterminowy</span>
          </h1>
          <p className="mt-5 text-lg md:text-xl text-neutral-600 max-w-2xl mx-auto font-light">
            Ponad 20 starannie urządzonych apartamentów w najlepszych
            lokalizacjach miasta. Komfort jak w domu, luksus jak w hotelu.
          </p>

          {/* Search Bar */}
          <div className="mt-8 flex justify-center">
            <SearchBar />
          </div>
        </div>
      </section>

      {/* ── Trust Badges ────────────────────────────────── */}
      <section className="border-b border-neutral-100">
        <div className="mx-auto max-w-7xl px-6 py-12 lg:px-8">
          <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
            {[
              {
                icon: Star,
                title: "Najwyższy standard",
                desc: "Apartamenty klasy premium",
              },
              {
                icon: MapPin,
                title: "Najlepsze lokalizacje",
                desc: "Centra i charakterystyczne dzielnice",
              },
              {
                icon: Shield,
                title: "Bezpieczna rezerwacja",
                desc: "Pewna płatność online",
              },
              {
                icon: Clock,
                title: "Elastyczny check-in",
                desc: "Samodzielne zameldowanie 24/7",
              },
            ].map((badge) => (
              <div key={badge.title} className="text-center">
                <badge.icon
                  size={28}
                  className="mx-auto text-brand-warm mb-3"
                  strokeWidth={1.5}
                />
                <h3 className="text-sm font-medium text-neutral-800 font-[var(--font-body)]">
                  {badge.title}
                </h3>
                <p className="mt-1 text-xs text-neutral-500">{badge.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Featured + Crew Apartments (Suspense streaming) ──
          ApartmentsFeed woła getListings() (Hostify API, ~3-4s cache miss).
          Suspense pozwala wyrenderować h1 + hero natychmiast, a apartamenty
          dochodzą streamem gdy dane wrócą — LCP element (h1) nie czeka. */}
      <Suspense fallback={<ApartmentsSkeleton />}>
        <ApartmentsFeed />
      </Suspense>

      {/* ── About Section ───────────────────────────────── */}
      <section className="bg-neutral-50 py-20 md:py-28">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-16 lg:grid-cols-2 items-center">
            <div>
              <h2 className="text-3xl md:text-4xl text-brand-dark">
                Chill In Łódź
              </h2>
              <p className="mt-2 text-lg text-brand-warm font-[var(--font-heading)]">
                Luxury Apartments
              </p>
              <p className="mt-6 text-neutral-600 leading-relaxed">
                Jesteśmy zespołem pasjonatów, którzy wierzą, że wynajem
                krótkoterminowy może oferować doświadczenie na poziomie
                najlepszych hoteli. Każdy z naszych apartamentów jest starannie
                wybrany i urządzony z myślą o komforcie i estetyce.
              </p>
              <p className="mt-4 text-neutral-600 leading-relaxed">
                Zarządzamy ponad 20 apartamentami w najlepszych lokalizacjach
                Łodzi — od tętniącej życiem Piotrkowskiej, przez industrialny
                Księży Młyn, po nowoczesne osiedla. Niezależnie od celu Twojej
                wizyty, znajdziemy dla Ciebie idealne miejsce.
              </p>
              <Link
                href="/o-nas"
                className="mt-8 inline-block text-sm font-medium text-brand-warm hover:text-brand-dark transition-colors border-b border-brand-warm"
              >
                Poznaj nas bliżej
              </Link>
            </div>
            <div className="relative aspect-[4/3] rounded-lg overflow-hidden bg-neutral-200">
              <Image
                src="/images/about-preview.webp"
                alt="Wnętrze apartamentu Chill In Łódź"
                fill
                sizes="(max-width: 768px) 100vw, 50vw"
                className="object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* ── Łódź Section ────────────────────────────────── */}
      <section className="py-20 md:py-28">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          <div className="text-center mb-14">
            <h2 className="text-3xl md:text-4xl text-brand-dark">
              Odkryj Łódź
            </h2>
            <p className="mt-4 text-neutral-500 max-w-xl mx-auto">
              Miasto kreatywności, sztuki i niezwykłej architektury.
              Każda dzielnica ma swoją historię.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {[
              {
                title: "Piotrkowska",
                desc: "Najdłuższa handlowa ulica w Europie — pełna restauracji, klubów i kamienic z duszą.",
                image: "/images/lodz-piotrkowska.webp",
              },
              {
                title: "Manufaktura",
                desc: "Dawna fabryka Poznańskiego, dziś tętniące centrum kultury, rozrywki i handlu.",
                image: "/images/lodz-manufaktura.webp",
              },
              {
                title: "Księży Młyn",
                desc: "Zabytkowa osada fabryczna — jedno z najpiękniejszych miejsc industrialnej Łodzi.",
                image: "/images/lodz-ksiezy-mlyn.webp",
              },
            ].map((place) => (
              <div
                key={place.title}
                className="group relative aspect-[3/4] overflow-hidden rounded-lg bg-neutral-200"
              >
                <Image
                  src={place.image}
                  alt={`${place.title} — Łódź`}
                  fill
                  sizes="(max-width: 768px) 100vw, 33vw"
                  className="object-cover transition-transform duration-500 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
                <div className="absolute bottom-0 p-6">
                  <h3 className="text-xl text-white font-[var(--font-heading)]">
                    {place.title}
                  </h3>
                  <p className="mt-2 text-sm text-white/80">{place.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA ─────────────────────────────────────────── */}
      <section className="bg-brand-dark py-20">
        <div className="mx-auto max-w-3xl px-6 text-center">
          <h2 className="text-3xl md:text-4xl text-white">
            Zarezerwuj swój apartament
          </h2>
          <p className="mt-4 text-neutral-300 text-lg font-light">
            Sprawdź dostępność i ceny. Rezerwacja online — szybko i bezpiecznie.
          </p>
          <Link
            href="/apartamenty"
            className="mt-8 inline-block rounded-sm bg-white px-10 py-4 text-sm font-medium text-brand-dark transition-all hover:bg-brand-light hover:text-white"
          >
            Przeglądaj apartamenty
          </Link>
        </div>
      </section>
    </>
  );
}
