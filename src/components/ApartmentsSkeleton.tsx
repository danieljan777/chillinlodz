/**
 * Skeleton loader dla sekcji "Wyróżnione apartamenty" i "Apartamenty dla ekip".
 * Renderowany jako Suspense fallback podczas ładowania danych z Hostify API.
 *
 * Imituje layout FeaturedScroller (poziomy scroll z kartami) żeby uniknąć CLS
 * gdy prawdziwe karty zastąpią skeleton.
 */
export function ApartmentsSkeleton() {
  return (
    <>
      {/* ── Featured Apartments skeleton ─────────────────── */}
      <section className="py-20 md:py-28">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          <div className="text-center mb-14">
            <div className="h-9 w-64 bg-neutral-200 rounded animate-pulse mx-auto" />
            <div className="mt-4 h-4 w-96 bg-neutral-100 rounded animate-pulse mx-auto" />
            <div className="mt-2 h-4 w-72 bg-neutral-100 rounded animate-pulse mx-auto" />
          </div>
          {/* Karty skeleton */}
          <div className="flex gap-6 overflow-hidden">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="flex-none w-72 md:w-80 rounded-lg overflow-hidden bg-neutral-100"
              >
                <div className="aspect-[4/3] bg-neutral-200 animate-pulse" />
                <div className="p-4 space-y-2">
                  <div className="h-5 w-3/4 bg-neutral-200 rounded animate-pulse" />
                  <div className="h-4 w-1/2 bg-neutral-100 rounded animate-pulse" />
                  <div className="h-4 w-2/3 bg-neutral-100 rounded animate-pulse" />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-12 flex justify-center">
            <div className="h-10 w-56 bg-neutral-100 rounded animate-pulse" />
          </div>
        </div>
      </section>
    </>
  );
}
