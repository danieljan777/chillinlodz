"use client";

import { forwardRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { Star, Users, BedDouble, Award } from "lucide-react";
import { isFeaturedListing } from "../lib/listing-badges";
import type { Listing, StayInfo } from "../lib/hostify";

const fmtPLN = (n: number) => n.toLocaleString("pl-PL");
const nightsLabel = (n: number) =>
  n === 1 ? "noc" : n < 5 ? "noce" : "nocy";

interface ApartmentMiniCardProps {
  apartment: Listing;
  /** True when the cursor is hovering this card (from list) OR the matching
   *  marker (from map). Drives the highlight ring + lift shadow. */
  isHighlighted?: boolean;
  /** Hover handlers — used by parent to broadcast hover state to the map. */
  onHoverEnter?: () => void;
  onHoverLeave?: () => void;
  /** Forwarded into the link so search context survives the click. */
  searchCheckin?: string;
  searchCheckout?: string;
  searchGuests?: number;
  /** Gdy zdefiniowane, mini-karta pokazuje TOTAL price zamiast "od X / noc". */
  stayInfo?: StayInfo;
}

/**
 * Compact apartment card used inside the map overlay's left-side panel.
 * Smaller than the main grid `ApartmentCard` — designed to fit ~6-8 visible
 * cards in a 380px-wide scrollable list. Thumbnail on the left, key info on
 * the right.
 *
 * Highlight state syncs with the map: when a marker is hovered, the
 * matching card gains a brand-coloured ring and a subtle lift shadow.
 */
export const ApartmentMiniCard = forwardRef<
  HTMLAnchorElement,
  ApartmentMiniCardProps
>(function ApartmentMiniCard(
  {
    apartment,
    isHighlighted = false,
    onHoverEnter,
    onHoverLeave,
    searchCheckin,
    searchCheckout,
    searchGuests,
    stayInfo,
  },
  ref
) {
  const qs = (() => {
    const p = new URLSearchParams();
    if (searchCheckin) p.set("checkin", searchCheckin);
    if (searchCheckout) p.set("checkout", searchCheckout);
    if (searchGuests !== undefined) p.set("guests", String(searchGuests));
    const s = p.toString();
    return s ? `?${s}` : "";
  })();

  return (
    <Link
      ref={ref}
      href={`/apartamenty/${apartment.slug}${qs}`}
      onMouseEnter={onHoverEnter}
      onMouseLeave={onHoverLeave}
      className={`group flex gap-3 rounded-xl border bg-white p-2.5 transition-all duration-150 ${
        isHighlighted
          ? "border-brand-dark shadow-md ring-2 ring-brand-dark/20 -translate-y-0.5"
          : "border-neutral-200 hover:border-neutral-300"
      }`}
    >
      {/* Thumbnail */}
      <div className="relative w-24 h-24 sm:w-28 sm:h-28 flex-shrink-0 rounded-lg overflow-hidden bg-neutral-100">
        {apartment.images[0]?.url && (
          <Image
            src={apartment.images[0].url}
            alt={`${apartment.name} — Łódź`}
            fill
            sizes="(max-width: 640px) 96px, 112px"
            loading="lazy"
            className="object-cover transition-transform duration-300 group-hover:scale-105"
          />
        )}
        {/* "Wyróżniony" — kompaktowa plakietka w lewym górnym rogu mini.
            Wersja ikoną-tylko (bez tekstu) bo jest mało miejsca. */}
        {isFeaturedListing(apartment) && (
          <div
            className="absolute top-1 left-1 inline-flex items-center justify-center w-5 h-5 rounded-full bg-brand-warm/95 text-white shadow-sm"
            title="Wyróżniony — wysoko oceniany przez gości"
          >
            <Award size={10} strokeWidth={2.5} />
          </div>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm font-medium text-brand-dark line-clamp-2 leading-snug">
            {apartment.name}
          </h3>
          {apartment.rating && (
            <div className="flex shrink-0 items-center gap-0.5 pt-0.5">
              <Star
                size={12}
                className="fill-amber-400 text-amber-400"
                aria-hidden
              />
              <span className="text-xs font-medium text-neutral-800 tabular-nums">
                {apartment.rating.toFixed(2)}
              </span>
            </div>
          )}
        </div>

        <div className="mt-1 flex items-center gap-2 text-[11px] text-neutral-500">
          <span className="flex items-center gap-1">
            <Users size={11} />
            {apartment.maxGuests}
          </span>
          <span className="flex items-center gap-1">
            <BedDouble size={11} />
            {apartment.bedrooms}
          </span>
        </div>

        <div className="mt-auto pt-2">
          {stayInfo ? (
            <>
              <span className="text-sm font-semibold text-brand-dark tabular-nums">
                {fmtPLN(stayInfo.total)} {apartment.currency}
              </span>
              <span className="text-[10px] text-neutral-500 ml-1">
                · {stayInfo.nights} {nightsLabel(stayInfo.nights)}
              </span>
            </>
          ) : (
            <>
              <span className="text-[10px] text-neutral-500 mr-0.5">od</span>
              <span className="text-sm font-semibold text-brand-dark tabular-nums">
                {apartment.basePrice} {apartment.currency}
              </span>
              <span className="text-xs text-neutral-500"> / noc</span>
            </>
          )}
        </div>
      </div>
    </Link>
  );
});
