"use client";

import { useRef, useState, useEffect, useCallback } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ApartmentCard } from "../components/ApartmentCard";
import type { Listing } from "../lib/hostify";

interface Props {
  apartments: Listing[];
}

/**
 * Horizontal-scroll lista kart apartamentów.
 *
 * Wzorzec Airbnb / Booking — sekcja "Polecane przez gości" w jednym pasie
 * z możliwością przewijania. Pokazuje WSZYSTKIE wyróżnione, nie limitujemy
 * do 4 jak wcześniejsza wersja gridowa.
 *
 * Działanie:
 *   - Mobile: touch swipe (snap-x snap-mandatory żeby zatrzymywało się
 *     na karcie a nie w połowie). 1 karta widoczna na raz.
 *   - Desktop: 3-4 karty widoczne w tym samym czasie, plus okrągłe
 *     przyciski strzałek na prawo/lewo (auto-hide gdy nie ma już dokąd
 *     scrollować). Touchpad scroll horyzontalny też działa natywnie.
 *
 * Ukryty scrollbar (CSS) — pasek scrollu byłby brzydki pod kartami.
 * Touch swipe + arrows + dots wystarczają jako affordance.
 */
export function FeaturedScroller({ apartments }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateArrows = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    // tolerance 8px na sub-pixel rounding
    setCanScrollLeft(el.scrollLeft > 8);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
  }, []);

  useEffect(() => {
    updateArrows();
    const el = scrollRef.current;
    if (!el) return;
    el.addEventListener("scroll", updateArrows, { passive: true });
    window.addEventListener("resize", updateArrows);
    return () => {
      el.removeEventListener("scroll", updateArrows);
      window.removeEventListener("resize", updateArrows);
    };
  }, [updateArrows, apartments.length]);

  const scrollByStep = (dir: "left" | "right") => {
    const el = scrollRef.current;
    if (!el) return;
    // Przewiń o ~80% widocznej szerokości (w przybliżeniu jedna karta + odstęp)
    const step = el.clientWidth * 0.8;
    el.scrollBy({
      left: dir === "left" ? -step : step,
      behavior: "smooth",
    });
  };

  if (apartments.length === 0) return null;

  return (
    <div className="relative">
      {/* Strzałka lewa — desktop only, hide gdy nie da się scrollować w lewo */}
      <button
        type="button"
        onClick={() => scrollByStep("left")}
        disabled={!canScrollLeft}
        aria-label="Poprzednie apartamenty"
        className={`hidden md:flex absolute left-0 top-1/2 -translate-y-1/2 -translate-x-1/2 z-10 w-10 h-10 rounded-full bg-white shadow-lg border border-neutral-200 items-center justify-center text-neutral-700 hover:bg-neutral-50 hover:scale-110 transition-all ${
          canScrollLeft ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
      >
        <ChevronLeft size={18} />
      </button>

      {/* Strzałka prawa */}
      <button
        type="button"
        onClick={() => scrollByStep("right")}
        disabled={!canScrollRight}
        aria-label="Następne apartamenty"
        className={`hidden md:flex absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 z-10 w-10 h-10 rounded-full bg-white shadow-lg border border-neutral-200 items-center justify-center text-neutral-700 hover:bg-neutral-50 hover:scale-110 transition-all ${
          canScrollRight ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
      >
        <ChevronRight size={18} />
      </button>

      {/* Scrollable container */}
      <div
        ref={scrollRef}
        className="featured-scroller flex gap-5 overflow-x-auto snap-x snap-mandatory pb-2"
      >
        {apartments.map((apt, idx) => (
          <div
            key={apt.id}
            className="flex-shrink-0 w-[85vw] sm:w-72 lg:w-[300px] snap-start"
          >
            <ApartmentCard apartment={apt} priorityFirst={idx === 0} />
          </div>
        ))}
      </div>

      {/* Ukryty scrollbar — wygląda lepiej bez paska pod kartami */}
      <style jsx global>{`
        .featured-scroller::-webkit-scrollbar {
          display: none;
        }
        .featured-scroller {
          scrollbar-width: none;
          -ms-overflow-style: none;
        }
      `}</style>
    </div>
  );
}
