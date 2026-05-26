"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { ApartmentMiniCard } from "../components/ApartmentMiniCard";
import { ApartmentsMap } from "../components/ApartmentsMap";
import type { Listing, StayInfo } from "../lib/hostify";

interface ApartmentsMapPanelProps {
  apartments: Listing[];
  searchCheckin?: string;
  searchCheckout?: string;
  searchGuests?: number;
  priceByListingId?: Record<string, StayInfo>;
}

/**
 * Split-view used INSIDE the map overlay on `/apartamenty`:
 *   - Left (380px on md+, hidden on small mobile): scrollable list of
 *     `ApartmentMiniCard`s
 *   - Right (flex-1): `ApartmentsMap` with all markers
 *
 * Hover is bi-directional:
 *   - Hover a mini-card → matching marker on the map gets the highlighted
 *     style (darker, larger, raised z-index)
 *   - Hover a marker → matching mini-card gets a brand-coloured ring and is
 *     auto-scrolled into view in the list
 *
 * Two separate state slots (`hoveredFromList` / `hoveredFromMap`) let us
 * tell which side initiated the hover so we only auto-scroll when the
 * trigger came from the map (avoids janky scrolling while moving the cursor
 * across cards).
 */
export function ApartmentsMapPanel({
  apartments,
  searchCheckin,
  searchCheckout,
  searchGuests,
  priceByListingId,
}: ApartmentsMapPanelProps) {
  const [hoveredFromList, setHoveredFromList] = useState<string | null>(null);
  const [hoveredFromMap, setHoveredFromMap] = useState<string | null>(null);

  // Either source counts as "highlighted" for visual state.
  const highlightedId = hoveredFromList ?? hoveredFromMap;

  // Refs for each mini-card so we can scroll one into view when the user
  // hovers its pin on the map.
  const cardRefs = useRef(new Map<string, HTMLAnchorElement>());

  const setCardRef = useCallback(
    (id: string, el: HTMLAnchorElement | null) => {
      if (el) cardRefs.current.set(id, el);
      else cardRefs.current.delete(id);
    },
    []
  );

  // Auto-scroll the list to the highlighted card — but only when the hover
  // originated from a map marker. Hovering the list itself shouldn't trigger
  // a scroll-loop on the same card.
  useEffect(() => {
    if (!hoveredFromMap) return;
    const el = cardRefs.current.get(hoveredFromMap);
    el?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [hoveredFromMap]);

  return (
    <div className="flex h-full w-full">
      {/* ── Left panel: scrollable mini-cards ─────────────────── */}
      <aside
        className="hidden md:flex flex-col w-[380px] flex-shrink-0 border-r border-neutral-200 bg-white"
        aria-label="Lista apartamentów"
      >
        <div className="px-4 py-3 border-b border-neutral-200">
          <p className="text-xs text-neutral-500">
            Najedź kursorem na apartament, żeby zobaczyć go na mapie
          </p>
        </div>
        <div className="flex-1 overflow-y-auto">
          <div className="p-3 space-y-2.5">
            {apartments.map((apt) => (
              <ApartmentMiniCard
                key={apt.id}
                ref={(el) => setCardRef(apt.id, el)}
                apartment={apt}
                isHighlighted={highlightedId === apt.id}
                onHoverEnter={() => setHoveredFromList(apt.id)}
                onHoverLeave={() =>
                  setHoveredFromList((cur) =>
                    cur === apt.id ? null : cur
                  )
                }
                searchCheckin={searchCheckin}
                searchCheckout={searchCheckout}
                searchGuests={searchGuests}
                stayInfo={priceByListingId?.[apt.id]}
              />
            ))}
          </div>
        </div>
      </aside>

      {/* ── Right panel: map ──────────────────────────────────── */}
      <div className="flex-1 min-w-0">
        <ApartmentsMap
          apartments={apartments}
          heightClass="h-full"
          highlightedId={highlightedId}
          onMarkerHover={(id) => setHoveredFromMap(id)}
          onMarkerLeave={(id) =>
            setHoveredFromMap((cur) => (cur === id ? null : cur))
          }
        />
      </div>
    </div>
  );
}
