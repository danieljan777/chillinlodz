"use client";

import { useState, useEffect } from "react";
import { Calendar } from "lucide-react";
import type { Listing } from "../lib/hostify";

interface Props {
  apartment: Listing;
}

/**
 * Sticky bar widoczny TYLKO na mobile (md:hidden).
 *
 * Tło: na desktopie BookingWidget jest sticky w prawej kolumnie i zawsze
 * widoczny — gość ma cenę i CTA pod ręką. Na mobile BookingWidget jest
 * gdzieś niżej w stacku → wymaga scrollowania w górę żeby zarezerwować.
 * Mobile bottom bar to standard branżowy (Airbnb, Booking) który podaje
 * "shortcut" do widgetu rezerwacji bez wracania na górę.
 *
 * Smart-hide: gdy BookingWidget wchodzi w viewport (gość już do niego
 * doscrollował), bar znika — nie ma sensu duplikować CTA.
 *
 * Klik na bar → smooth scroll do BookingWidget. Tam gość wybiera daty
 * i klika "Zarezerwuj" inside widget — flow normalny.
 */
export function MobileBookingBar({ apartment }: Props) {
  // Czy BookingWidget jest aktualnie w viewport — wtedy chowamy bar.
  const [hideForWidget, setHideForWidget] = useState(false);
  // Pierwszy render: hidden, bo czekamy aż JS się shyduje i pomierzy.
  // Bez tego bar pokazałby się przed wykryciem czy nie jest już widoczny widget.
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);

    const widget = document.getElementById("booking-widget");
    if (!widget) return;

    // threshold 0.15 — jak tylko 15% widgetu wjedzie w viewport, hide bar.
    const observer = new IntersectionObserver(
      ([entry]) => setHideForWidget(entry.isIntersecting),
      { threshold: 0.15 }
    );
    observer.observe(widget);
    return () => observer.disconnect();
  }, []);

  if (!mounted || hideForWidget) return null;

  const handleClick = () => {
    const widget = document.getElementById("booking-widget");
    widget?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-neutral-200 px-4 flex items-center justify-between gap-3 shadow-[0_-4px_16px_rgba(0,0,0,0.08)]"
      style={{
        // Górne padding stałe + dolne uwzględniające iPhone home indicator.
        paddingTop: "12px",
        paddingBottom: "max(12px, env(safe-area-inset-bottom))",
      }}
    >
      <div className="min-w-0">
        <p className="text-[10px] uppercase tracking-wider text-neutral-400 leading-tight">
          Cena od
        </p>
        <p className="text-base font-semibold text-brand-dark leading-tight tabular-nums">
          {apartment.basePrice} {apartment.currency}
          <span className="text-xs text-neutral-500 font-normal"> / noc</span>
        </p>
      </div>
      <button
        type="button"
        onClick={handleClick}
        className="flex-shrink-0 inline-flex items-center gap-2 rounded-full bg-brand-dark px-5 py-3 text-sm font-medium text-white hover:bg-neutral-700 transition-all active:scale-95"
      >
        <Calendar size={16} />
        Sprawdź dostępność
      </button>
    </div>
  );
}
