/**
 * Skeleton dla /apartamenty — pokazywany od razu po kliknięciu „Szukaj".
 *
 * DLACZEGO TO ISTNIEJE (dodane 2026-08-24)
 * ----------------------------------------
 * `SearchBar` robi `router.push("/apartamenty?checkin=…")`. Renderowanie tej
 * strony na serwerze przy zimnym cache trwa kilka sekund (Hostify: lista +
 * kalendarz per apartament). Bez pliku `loading.tsx` App Router nie ma czego
 * pokazać w tym czasie — na telefonie ekran po prostu ZAMIERA po tapnięciu
 * „Szukaj". Gość uznaje, że tap nie zadziałał, i klika drugi raz.
 *
 * Ten plik tworzy granicę Suspense dla całej trasy: nagłówek i szkielet kart
 * pojawiają się natychmiast, a wyniki dochodzą, gdy Hostify odpowie.
 */
export default function LoadingApartamenty() {
  return (
    <div className="pt-20" aria-busy="true" aria-live="polite">
      {/* Nagłówek + miejsce na SearchBar */}
      <div className="border-b border-neutral-100 bg-white">
        <div className="mx-auto max-w-7xl px-6 py-8 lg:px-8">
          <h1 className="text-3xl md:text-4xl text-brand-dark mb-2">
            Apartamenty w Łodzi
          </h1>
          <div className="h-5 w-72 max-w-full rounded bg-neutral-100 animate-pulse mb-6" />
          <div className="h-[76px] md:h-[68px] w-full max-w-3xl rounded-2xl border border-neutral-200 bg-white shadow-lg animate-pulse" />
          <div className="mt-5 flex flex-wrap gap-2">
            <div className="h-7 w-40 rounded-full bg-neutral-100 animate-pulse" />
            <div className="h-7 w-28 rounded-full bg-neutral-100 animate-pulse" />
          </div>
        </div>
      </div>

      {/* Pasek filtrów */}
      <div className="border-b border-neutral-100 bg-white">
        <div className="mx-auto max-w-7xl px-6 py-4 lg:px-8">
          <div className="flex gap-2 overflow-hidden">
            {[112, 88, 120, 104, 128].map((w, i) => (
              <div
                key={i}
                style={{ width: w }}
                className="h-9 flex-none rounded-full bg-neutral-100 animate-pulse"
              />
            ))}
          </div>
        </div>
      </div>

      {/* Siatka kart — identyczna jak w ApartmentsView, żeby nie było CLS */}
      <div className="mx-auto max-w-7xl px-6 py-8 lg:px-8">
        <p className="sr-only">Szukamy wolnych apartamentów…</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="rounded-lg overflow-hidden">
              <div className="aspect-[4/3] rounded-lg bg-neutral-200 animate-pulse" />
              <div className="pt-3 space-y-2">
                <div className="h-5 w-3/4 rounded bg-neutral-200 animate-pulse" />
                <div className="h-4 w-1/2 rounded bg-neutral-100 animate-pulse" />
                <div className="h-4 w-2/3 rounded bg-neutral-100 animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
