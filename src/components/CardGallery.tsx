"use client";

import { useState, useRef } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface CardGalleryProps {
  images: { url: string; caption?: string }[];
  alt: string;
  /** Hard cap on how many images to render per card. Airbnb-style. */
  maxImages?: number;
  /**
   * Czy pierwsza fotografia tej karty jest LCP kandydatem.
   * Przekazuj `true` TYLKO dla pierwszej karty na stronie — preloaduje
   * jej zdjęcie. Pozostałe karty: `false` (domyślnie) → lazy load.
   * Poprzedni bug: `priority={i===0}` na każdej karcie → ~20 eager preloadów
   * jednocześnie → przeciążenie sieci, wyższy LCP zamiast niższego.
   */
  priorityFirst?: boolean;
}

/**
 * Compact image slider used inside `ApartmentCard`.
 *
 * Behaviour:
 *   - Desktop: arrow buttons appear on hover (top-1/2, left/right edges).
 *   - Mobile: arrows hidden — primary interaction is touch swipe (≥40px).
 *   - Pagination dots at the bottom indicate current slide.
 *   - First image loads eagerly; remaining ones lazy. Limits to `maxImages`
 *     (default 5) to keep request weight reasonable on listing pages.
 *
 * The card is wrapped in a `<Link>` higher up the tree, so arrow clicks
 * call `preventDefault()` + `stopPropagation()` to cancel navigation. Dots
 * do the same. Tapping anywhere else on the image still navigates.
 */
export function CardGallery({
  images,
  alt,
  maxImages = 5,
  priorityFirst = false,
}: CardGalleryProps) {
  const slides = images.slice(0, maxImages);
  const total = slides.length;
  const [index, setIndex] = useState(0);
  const touchStartX = useRef<number | null>(null);

  // Empty state — keep aspect ratio, render placeholder background.
  if (total === 0) {
    return (
      <div className="relative aspect-4/3 overflow-hidden bg-neutral-100" />
    );
  }

  const go = (delta: number) => {
    setIndex((i) => (i + delta + total) % total);
  };

  const handlePrev = (e: React.MouseEvent | React.KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    go(-1);
  };

  const handleNext = (e: React.MouseEvent | React.KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    go(1);
  };

  const onTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const diff = touchStartX.current - e.changedTouches[0].clientX;
    if (Math.abs(diff) > 40) {
      // Don't navigate to detail page on swipe gesture.
      e.preventDefault();
      e.stopPropagation();
      go(diff > 0 ? 1 : -1);
    }
    touchStartX.current = null;
  };

  const showControls = total > 1;

  return (
    <div
      className="card-gallery relative aspect-4/3 overflow-hidden bg-neutral-100"
      onTouchStart={showControls ? onTouchStart : undefined}
      onTouchEnd={showControls ? onTouchEnd : undefined}
    >
      {/* Slides — single horizontal track with translate-x animation. */}
      <div
        className="flex h-full w-full transition-transform duration-300 ease-out"
        style={{ transform: `translateX(-${index * 100}%)` }}
      >
        {slides.map((img, i) => (
          // next/image z fill + sizes — Hostify CDN auto-zoptymalizowane przez
          // Next.js (WebP/AVIF, responsywne srcset). Pierwsze zdjęcie eager
          // (LCP), reszta lazy. Wrapper musi mieć position:relative — jest
          // przez `.card-gallery` z `relative`.
          <div
            key={i}
            className="relative w-full h-full shrink-0"
          >
            <Image
              src={img.url}
              alt={img.caption || alt}
              fill
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 400px"
              priority={i === 0 && priorityFirst}
              loading={i === 0 && priorityFirst ? "eager" : "lazy"}
              draggable={false}
              className="object-cover transition-transform duration-500 group-hover:scale-105 select-none"
            />
          </div>
        ))}
      </div>

      {/* Arrow buttons — hidden on mobile (swipe instead), on desktop visible
          only when the user hovers the card. */}
      {showControls && (
        <>
          <button
            type="button"
            onClick={handlePrev}
            tabIndex={-1}
            aria-label="Poprzednie zdjęcie"
            className="hidden md:flex absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 items-center justify-center rounded-full bg-white/95 text-neutral-800 shadow-md opacity-0 group-hover:opacity-100 hover:scale-110 transition-all duration-150"
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            onClick={handleNext}
            tabIndex={-1}
            aria-label="Następne zdjęcie"
            className="hidden md:flex absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 items-center justify-center rounded-full bg-white/95 text-neutral-800 shadow-md opacity-0 group-hover:opacity-100 hover:scale-110 transition-all duration-150"
          >
            <ChevronRight size={18} />
          </button>
        </>
      )}

      {/* Pagination dots — always visible (subtle), helpful on both
          desktop and mobile to signal "there are more photos". */}
      {showControls && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1.5">
          {slides.map((_, i) => (
            <button
              key={i}
              type="button"
              tabIndex={-1}
              aria-label={`Zdjęcie ${i + 1} z ${total}`}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIndex(i);
              }}
              className={`h-1.5 rounded-full transition-all duration-200 ${
                i === index
                  ? "w-4 bg-white"
                  : "w-1.5 bg-white/60 hover:bg-white/80"
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
