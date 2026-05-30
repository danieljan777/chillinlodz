"use client";

import { useEffect, useState } from "react";
import { Map as MapIcon, X } from "lucide-react";
import { ApartmentCard } from "../components/ApartmentCard";
import { ApartmentsMapPanel } from "../components/ApartmentsMapPanel";
import type { Listing, StayInfo } from "../lib/hostify";

interface ApartmentsViewProps {
  apartments: Listing[];
  /** Forwarded onto each ApartmentCard so links carry the search context. */
  searchCheckin?: string;
  searchCheckout?: string;
  searchGuests?: number;
  priceByListingId?: Record<string, StayInfo>;
}

/**
 * Apartment list view for `/apartamenty`.
 *
 * Layout: full-width responsive grid (1 / 2 / 3 / 4 columns depending on
 * viewport). Map is hidden by default; a floating button at the bottom
 * opens it as a full-screen overlay with a close (X) button.
 */
export function ApartmentsView({
  apartments,
  searchCheckin,
  searchCheckout,
  searchGuests,
  priceByListingId,
}: ApartmentsViewProps) {
  const [mapOpen, setMapOpen] = useState(false);

  // Lock body scroll while map overlay is open.
  useEffect(() => {
    if (mapOpen) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = prev;
      };
    }
  }, [mapOpen]);

  // Close on Escape key.
  useEffect(() => {
    if (!mapOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMapOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mapOpen]);

  return (
    <>
      {/* Apartment grid — full width, more columns on bigger screens */}
      <div className="mx-auto max-w-7xl px-6 py-8 lg:px-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {apartments.map((apt, idx) => (
            <ApartmentCard
              key={apt.id}
              apartment={apt}
              searchCheckin={searchCheckin}
              searchCheckout={searchCheckout}
              searchGuests={searchGuests}
              stayInfo={priceByListingId?.[apt.id]}
              priorityFirst={idx === 0}
            />
          ))}
        </div>
      </div>

      {/* Floating "Pokaż mapę" button (visible only when map is closed) */}
      {!mapOpen && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-40">
          <button
            onClick={() => setMapOpen(true)}
            className="flex items-center gap-2 rounded-full bg-brand-dark px-6 py-3 text-sm font-medium text-white shadow-lg hover:bg-neutral-700 transition-colors"
            aria-label="Pokaż mapę z apartamentami"
          >
            <MapIcon size={16} />
            Pokaż mapę
          </button>
        </div>
      )}

      {/* Full-screen map overlay */}
      {mapOpen && (
        <div className="fixed inset-0 z-50 bg-white animate-[fadeIn_180ms_ease-out]">
          {/* Header bar with close button */}
          <div className="absolute top-0 left-0 right-0 z-10 flex items-center justify-between border-b border-neutral-200 bg-white/95 backdrop-blur-sm px-4 py-3">
            <h2 className="text-sm font-medium text-brand-dark">
              Mapa apartamentów ({apartments.length})
            </h2>
            <button
              onClick={() => setMapOpen(false)}
              className="rounded-full p-2 hover:bg-neutral-100 transition-colors"
              aria-label="Zamknij mapę"
            >
              <X size={20} className="text-neutral-700" />
            </button>
          </div>

          {/* Full-screen split-view: list panel (md+) + map (offset by header).
              Hover on a card highlights its pin; hover on a pin highlights
              the matching card and scrolls it into view. */}
          <div className="absolute inset-0 pt-13">
            <ApartmentsMapPanel
              apartments={apartments}
              searchCheckin={searchCheckin}
              searchCheckout={searchCheckout}
              searchGuests={searchGuests}
              priceByListingId={priceByListingId}
            />
          </div>
        </div>
      )}

      <style jsx>{`
        @keyframes fadeIn {
          from {
            opacity: 0;
          }
          to {
            opacity: 1;
          }
        }
      `}</style>
    </>
  );
}
