"use client";

import { useState } from "react";
import Image from "next/image";
import Lightbox from "yet-another-react-lightbox";
import Counter from "yet-another-react-lightbox/plugins/counter";
import Fullscreen from "yet-another-react-lightbox/plugins/fullscreen";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import { Images } from "lucide-react";
// @ts-ignore: CSS side-effect import with no type declarations
import "yet-another-react-lightbox/styles.css";
// @ts-ignore: CSS side-effect import with no type declarations
import "yet-another-react-lightbox/plugins/counter.css";

interface ApartmentImage {
  url: string;
  caption?: string;
}

interface ApartmentGalleryProps {
  images: ApartmentImage[];
  apartmentName: string;
}

/**
 * Apartment image gallery with:
 *  - Desktop: Airbnb-style 1+4 grid
 *  - Mobile: full-width swipe slider (horizontal scroll-snap)
 *  - Click any image → fullscreen lightbox with arrows, swipe, zoom, ESC
 *  - "Zobacz wszystkie zdjęcia (N)" button bottom-right when there are images
 */
export function ApartmentGallery({
  images,
  apartmentName,
}: ApartmentGalleryProps) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);

  const slides = images.map((img) => ({
    src: img.url,
    alt: img.caption || apartmentName,
    title: img.caption,
  }));

  const openAt = (i: number) => {
    setIndex(i);
    setOpen(true);
  };

  // No images at all — graceful empty state.
  if (images.length === 0) {
    return (
      <div className="aspect-16/7 rounded-xl bg-neutral-100 flex items-center justify-center text-neutral-400 text-sm">
        Brak zdjęć
      </div>
    );
  }

  const main = images[0];
  const secondary = images.slice(1, 5);

  return (
    <>
      {/* ── Mobile: swipe slider ─────────────────────────────── */}
      <div className="md:hidden -mx-6">
        <div className="flex gap-2 overflow-x-auto snap-x snap-mandatory px-6 pb-1 scrollbar-hide">
          {images.map((img, i) => (
            <button
              key={i}
              onClick={() => openAt(i)}
              className="snap-start shrink-0 w-[85%] aspect-4/3 bg-neutral-100 rounded-lg overflow-hidden relative"
              aria-label={`Otwórz zdjęcie ${i + 1} z ${images.length}`}
            >
              <Image
                src={img.url}
                alt={img.caption || `${apartmentName} ${i + 1}`}
                fill
                sizes="85vw"
                priority={i === 0}
                loading={i === 0 ? "eager" : "lazy"}
                className="object-cover"
              />
            </button>
          ))}
        </div>
        <div className="mt-2 px-6 text-xs text-neutral-500 text-center">
          Przesuń palcem, aby zobaczyć więcej zdjęć
        </div>
      </div>

      {/* ── Desktop: 1+4 Airbnb-style grid ───────────────────── */}
      <div className="hidden md:block relative">
        <div className="grid grid-cols-4 grid-rows-2 gap-2 rounded-xl overflow-hidden">
          {/* Main image — 2 cols × 2 rows. To jest LCP hero apartamentu! */}
          <button
            onClick={() => openAt(0)}
            className="col-span-2 row-span-2 aspect-square bg-neutral-100 group relative overflow-hidden"
            aria-label="Otwórz galerię"
          >
            <Image
              src={main.url}
              alt={main.caption || apartmentName}
              fill
              sizes="(max-width: 1024px) 50vw, 600px"
              priority
              className="object-cover transition-transform duration-500 group-hover:scale-[1.02]"
            />
          </button>

          {/* Secondary 4 — fill empty slots with placeholder */}
          {Array.from({ length: 4 }).map((_, i) => {
            const img = secondary[i];
            if (!img) {
              return (
                <div
                  key={`ph-${i}`}
                  className="bg-neutral-100 flex items-center justify-center text-neutral-300 text-xs"
                >
                  Zdjęcie
                </div>
              );
            }
            return (
              <button
                key={i}
                onClick={() => openAt(i + 1)}
                className="bg-neutral-100 group relative overflow-hidden"
                aria-label={`Otwórz zdjęcie ${i + 2}`}
              >
                <Image
                  src={img.url}
                  alt={img.caption || `${apartmentName} ${i + 2}`}
                  fill
                  sizes="(max-width: 1024px) 25vw, 200px"
                  loading="lazy"
                  className="object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                />
              </button>
            );
          })}
        </div>

        {/* "Zobacz wszystkie zdjęcia" pill */}
        <button
          onClick={() => openAt(0)}
          className="absolute bottom-4 right-4 flex items-center gap-2 rounded-lg bg-white/95 backdrop-blur-sm px-4 py-2 text-xs font-medium text-neutral-800 shadow-sm hover:shadow-md hover:bg-white transition-all"
          aria-label={`Zobacz wszystkie zdjęcia (${images.length})`}
        >
          <Images size={14} />
          Zobacz wszystkie zdjęcia ({images.length})
        </button>
      </div>

      {/* ── Lightbox ─────────────────────────────────────────── */}
      <Lightbox
        open={open}
        close={() => setOpen(false)}
        slides={slides}
        index={index}
        plugins={[Counter, Fullscreen, Zoom]}
        counter={{ container: { style: { top: "unset", bottom: 0 } } }}
        carousel={{ finite: false }}
        animation={{ swipe: 300 }}
      />

      <style jsx global>{`
        .scrollbar-hide {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }
        .scrollbar-hide::-webkit-scrollbar {
          display: none;
        }
      `}</style>
    </>
  );
}
