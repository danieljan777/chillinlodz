"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Hotel, Building2, ArrowRight, ExternalLink } from "lucide-react";
import type { Brand } from "@/lib/brands";

interface Props {
  brands: Brand[];
  adminEmail: string;
}

/**
 * Portal selector — pierwsza strona po loginie gdy admin nie ma jeszcze
 * cookie `cockpit_active_brand`. Renderuje 2 (lub więcej) kafelki dla
 * każdego skonfigurowanego brandu w `.env.local`.
 *
 * Klik w kafelek → POST `/api/portal/select` → cookie set → router.push
 * na `/[brand]/dashboard` + refresh (Server Component re-renderuje z
 * aktywnym brandem).
 *
 * Wzorzec UI: duże kafelki z ikoną + nazwą + URL portalu + linkiem
 * "Otwórz stronę" (zewnętrzny link do publicznej strony, dla quick
 * reference). Hover state z accent borderem.
 *
 * Ikony per brand (heurystyka po key):
 *   pietryna → Hotel (boutique 2 apartamenty)
 *   chillin  → Building2 (większa skala, 20+ apartamentów)
 *   default  → Building2
 */

const BRAND_ICONS: Record<string, React.ComponentType<{ size?: number }>> = {
  pietryna: Hotel,
  chillin: Building2,
};

function getBrandIcon(key: string) {
  return BRAND_ICONS[key] ?? Building2;
}

export function PortalSelector({ brands, adminEmail }: Props) {
  const router = useRouter();
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSelect(brandKey: string) {
    setLoadingKey(brandKey);
    setError(null);
    try {
      const res = await fetch("/api/portal/select", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brand: brandKey }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Wystąpił błąd podczas wybierania portalu");
        setLoadingKey(null);
        return;
      }
      // Sukces — przekieruj na dashboard wybranego brandu.
      router.push(data.redirect);
      router.refresh();
    } catch (e) {
      setError(
        `Nie udało się połączyć z serwerem: ${
          e instanceof Error ? e.message : String(e)
        }`
      );
      setLoadingKey(null);
    }
  }

  return (
    <div className="min-h-screen bg-cockpit-50 flex flex-col">
      {/* Top bar — minimalistyczny header */}
      <header className="border-b border-cockpit-200 bg-white">
        <div className="mx-auto max-w-5xl px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-accent text-white flex items-center justify-center text-xs font-bold">
              C
            </div>
            <span className="font-semibold tracking-tight text-cockpit-900">
              Cockpit
            </span>
          </div>
          <span className="text-xs text-cockpit-500">{adminEmail}</span>
        </div>
      </header>

      {/* Main content */}
      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-4xl">
          <div className="text-center mb-10">
            <h1 className="text-3xl font-semibold text-cockpit-900 tracking-tight">
              Którym portalem chcesz zarządzać?
            </h1>
            <p className="text-cockpit-500 mt-3 text-sm max-w-md mx-auto">
              Wybór możesz zmienić w każdej chwili z menu w prawym górnym
              rogu po wejściu w panel.
            </p>
          </div>

          {error && (
            <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              {error}
            </div>
          )}

          {brands.length === 0 ? (
            <div className="rounded-2xl border border-warning/30 bg-white p-8 text-center">
              <p className="font-medium text-cockpit-900">
                Brak skonfigurowanych portali
              </p>
              <p className="text-sm text-cockpit-500 mt-2">
                Dodaj zmienne <code className="font-mono">BRAND_*_NAME</code> +{" "}
                <code className="font-mono">BRAND_*_HOSTIFY_KEY</code> w{" "}
                <code className="font-mono">.env.local</code> i zrestartuj
                serwer.
              </p>
            </div>
          ) : (
            <div
              className={`grid gap-5 ${
                brands.length === 1
                  ? "grid-cols-1 max-w-md mx-auto"
                  : "grid-cols-1 md:grid-cols-2"
              }`}
            >
              {brands.map((brand) => {
                const Icon = getBrandIcon(brand.key);
                const isLoading = loadingKey === brand.key;
                const isAnyLoading = loadingKey !== null;
                const cleanUrl = brand.siteUrl.replace(/^https?:\/\//, "");

                return (
                  <button
                    key={brand.key}
                    type="button"
                    onClick={() => handleSelect(brand.key)}
                    disabled={isAnyLoading}
                    className={`group text-left rounded-2xl border-2 bg-white p-6 transition-all ${
                      isLoading
                        ? "border-accent ring-2 ring-accent/20"
                        : "border-cockpit-200 hover:border-accent hover:shadow-md"
                    } ${
                      isAnyLoading && !isLoading
                        ? "opacity-40 cursor-not-allowed"
                        : "cursor-pointer"
                    }`}
                  >
                    <div className="flex items-start justify-between mb-4">
                      <div
                        className={`w-12 h-12 rounded-xl flex items-center justify-center transition ${
                          isLoading
                            ? "bg-accent text-white"
                            : "bg-cockpit-100 text-cockpit-700 group-hover:bg-accent group-hover:text-white"
                        }`}
                      >
                        <Icon size={22} />
                      </div>
                      <ArrowRight
                        size={18}
                        className={`transition ${
                          isLoading
                            ? "text-accent translate-x-1"
                            : "text-cockpit-300 group-hover:text-accent group-hover:translate-x-1"
                        }`}
                      />
                    </div>

                    <h2 className="text-lg font-semibold text-cockpit-900 mb-1">
                      {brand.name}
                    </h2>

                    {brand.siteUrl && (
                      <div className="flex items-center gap-1.5 text-xs text-cockpit-500">
                        <span>{cleanUrl}</span>
                        <a
                          href={brand.siteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="text-cockpit-400 hover:text-accent transition"
                          title="Otwórz stronę w nowej karcie"
                        >
                          <ExternalLink size={11} />
                        </a>
                      </div>
                    )}

                    {isLoading && (
                      <p className="text-xs text-accent mt-3 font-medium">
                        Otwieram panel...
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-cockpit-200 bg-white">
        <div className="mx-auto max-w-5xl px-6 py-4 text-xs text-cockpit-500 text-center">
          Chill In Łódź sp. z o.o. — Cockpit administracyjny
        </div>
      </footer>
    </div>
  );
}
