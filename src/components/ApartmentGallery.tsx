"use client";

import { useState, useEffect, useCallback, useRef, useId } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight, X, Grid3x3, ArrowLeft, Images } from "lucide-react";

interface ApartmentImage {
  url: string;
  caption?: string;
}

interface ApartmentGalleryProps {
  images: ApartmentImage[];
  apartmentName: string;
}

export function ApartmentGallery({
  images,
  apartmentName,
}: ApartmentGalleryProps) {
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  const [mode, setMode] = useState<"single" | "grid">("single");

  const dialogTitleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const thumbStripRef = useRef<HTMLDivElement>(null);
  const triggerRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const lastTriggerIdx = useRef<number | null>(null);

  const openSingle = useCallback((idx: number) => {
    lastTriggerIdx.current = idx;
    setMode("single");
    setOpenIdx(idx);
  }, []);

  const openGridView = useCallback(() => {
    lastTriggerIdx.current = 0;
    setMode("grid");
    setOpenIdx(0);
  }, []);

  const close = useCallback(() => {
    setOpenIdx(null);
    setMode("single");
  }, []);

  const next = useCallback(() => {
    setOpenIdx((i) => (i === null ? null : (i + 1) % images.length));
  }, [images.length]);

  const prev = useCallback(() => {
    setOpenIdx((i) => (i === null ? null : (i - 1 + images.length) % images.length));
  }, [images.length]);

  // Klawiatura + focus trap
  useEffect(() => {
    if (openIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); close(); return; }
      if (mode === "single") {
        if (e.key === "ArrowRight") { e.preventDefault(); next(); return; }
        if (e.key === "ArrowLeft") { e.preventDefault(); prev(); return; }
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (e.shiftKey && active === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openIdx, mode, close, next, prev]);

  // Blokada scrolla body
  useEffect(() => {
    if (openIdx === null) return;
    const orig = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = orig; };
  }, [openIdx]);

  // Fokus management
  useEffect(() => {
    if (openIdx !== null) {
      const t = window.setTimeout(() => closeButtonRef.current?.focus(), 0);
      return () => window.clearTimeout(t);
    }
    if (lastTriggerIdx.current !== null) {
      triggerRefs.current[lastTriggerIdx.current]?.focus();
      lastTriggerIdx.current = null;
    }
  }, [openIdx]);

  // Auto-scroll thumbnail strip
  useEffect(() => {
    if (openIdx === null || mode !== "single") return;
    const strip = thumbStripRef.current;
    if (!strip) return;
    const activeThumb = strip.querySelector<HTMLElement>(`[data-thumb-idx="${openIdx}"]`);
    activeThumb?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  }, [openIdx, mode]);

  if (images.length === 0) {
    return (
      <div className="aspect-[16/7] rounded-xl bg-neutral-100 flex items-center justify-center text-neutral-400 text-sm">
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
              onClick={() => openSingle(i)}
              className="snap-start shrink-0 w-[85%] aspect-[4/3] bg-neutral-100 rounded-lg overflow-hidden relative"
              aria-label={`Otwórz zdjęcie ${i + 1} z ${images.length}`}
            >
              <Image
                src={img.url}
                alt={img.caption || `${apartmentName} ${i + 1}`}
                fill
                sizes="85vw"
                priority={i === 0}
                className="object-cover"
              />
            </button>
          ))}
        </div>
        <p className="mt-2 px-6 text-xs text-neutral-500 text-center">
          Przesuń palcem, aby zobaczyć więcej zdjęć
        </p>
      </div>

      {/* ── Desktop: 1+4 grid ────────────────────────────────── */}
      <div className="hidden md:block relative">
        <div className="grid grid-cols-4 grid-rows-2 gap-2 rounded-xl overflow-hidden">
          <button
            ref={(el) => { triggerRefs.current[0] = el; }}
            onClick={() => openSingle(0)}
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

          {Array.from({ length: 4 }).map((_, i) => {
            const img = secondary[i];
            if (!img) return (
              <div key={`ph-${i}`} className="bg-neutral-100 flex items-center justify-center text-neutral-300 text-xs">
                Zdjęcie
              </div>
            );
            return (
              <button
                key={i}
                ref={(el) => { triggerRefs.current[i + 1] = el; }}
                onClick={() => openSingle(i + 1)}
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

        <button
          onClick={openGridView}
          className="absolute bottom-4 right-4 flex items-center gap-2 rounded-lg bg-white/95 backdrop-blur-sm px-4 py-2 text-xs font-medium text-neutral-800 shadow-sm hover:shadow-md hover:bg-white transition-all"
          aria-label={`Zobacz wszystkie zdjęcia (${images.length})`}
        >
          <Images size={14} />
          Zobacz wszystkie zdjęcia ({images.length})
        </button>
      </div>

      {/* ── Lightbox ─────────────────────────────────────────── */}
        {openIdx !== null && (
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={dialogTitleId}
            className="fixed inset-0 z-[100] bg-neutral-950 flex flex-col"
          >
            <h2 id={dialogTitleId} className="sr-only">
              Galeria — {apartmentName}
            </h2>

            {/* Header */}
            <div className="flex items-center justify-between px-4 sm:px-6 py-4 text-white">
              {mode === "single" ? (
                <button
                  type="button"
                  onClick={() => setMode("grid")}
                  className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium hover:bg-white/10 transition-colors"
                  aria-label="Pokaż wszystkie zdjęcia"
                >
                  <Grid3x3 size={18} aria-hidden="true" />
                  <span>Wszystkie ({images.length})</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setMode("single")}
                  className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium hover:bg-white/10 transition-colors"
                  aria-label="Wróć do widoku zdjęcia"
                >
                  <ArrowLeft size={18} aria-hidden="true" />
                  <span>Wróć</span>
                </button>
              )}

              {mode === "single" && (
                <p className="text-sm tabular-nums" aria-live="polite" aria-atomic="true">
                  {openIdx + 1} <span className="text-white/50">/</span> {images.length}
                </p>
              )}

              <button
                ref={closeButtonRef}
                type="button"
                onClick={close}
                className="rounded-lg p-2 hover:bg-white/10 transition-colors"
                aria-label="Zamknij galerię"
              >
                <X size={22} aria-hidden="true" />
              </button>
            </div>

            {/* ── Tryb SINGLE ── */}
            {mode === "single" && (
              <>
                <div className="relative flex-1 flex items-center justify-center px-4 sm:px-16">
                  <button
                    type="button"
                    onClick={prev}
                    className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 z-10 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-sm w-12 h-12 text-white transition-colors"
                    aria-label="Poprzednie zdjęcie"
                  >
                    <ChevronLeft size={24} aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={next}
                    className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 z-10 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-sm w-12 h-12 text-white transition-colors"
                    aria-label="Następne zdjęcie"
                  >
                    <ChevronRight size={24} aria-hidden="true" />
                  </button>

                  <div
                    key={openIdx}
                    className="relative w-full h-full max-w-7xl max-h-full flex items-center justify-center"
                  >
                    <Image
                      src={images[openIdx].url}
                      alt={images[openIdx].caption || `${apartmentName} ${openIdx + 1}`}
                      fill
                      sizes="100vw"
                      priority
                      quality={95}
                      className="object-contain select-none pointer-events-none"
                    />
                  </div>
                </div>

                {/* Caption */}
                {images[openIdx].caption && (
                  <p className="text-center text-sm text-white/80 px-4 pb-2" aria-live="polite">
                    {images[openIdx].caption}
                  </p>
                )}

                {/* Thumbnail strip — pełna szerokość, przewijany */}
                <div
                  ref={thumbStripRef}
                  className="flex gap-2 px-4 sm:px-6 pb-4 pt-2 overflow-x-auto scrollbar-hide"
                  style={{ scrollSnapType: "x proximity" }}
                  aria-label="Miniatury galerii"
                >
                  {images.map((img, i) => (
                    <button
                      key={img.url}
                      type="button"
                      data-thumb-idx={i}
                      onClick={() => setOpenIdx(i)}
                      className={`relative flex-shrink-0 w-20 h-14 sm:w-28 sm:h-20 rounded-md overflow-hidden transition-all ${
                        i === openIdx
                          ? "ring-2 ring-brand-warm opacity-100 scale-100"
                          : "opacity-50 hover:opacity-90 scale-95 hover:scale-100"
                      }`}
                      style={{ scrollSnapAlign: "center" }}
                      aria-label={`Zdjęcie ${i + 1} z ${images.length}${i === openIdx ? " (aktywne)" : ""}`}
                      aria-current={i === openIdx ? "true" : undefined}
                    >
                      <Image
                        src={img.url}
                        alt={img.caption || `${apartmentName} ${i + 1}`}
                        fill
                        sizes="112px"
                        className="object-cover"
                      />
                    </button>
                  ))}
                </div>
              </>
            )}

            {/* ── Tryb GRID ── */}
            {mode === "grid" && (
              <div className="flex-1 overflow-y-auto px-4 sm:px-6 pb-6">
                <div className="mx-auto max-w-6xl">
                  <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3 list-none m-0 p-0">
                    {images.map((img, i) => (
                      <li key={img.url}>
                        <button
                          type="button"
                          onClick={() => { setOpenIdx(i); setMode("single"); }}
                          className="relative w-full aspect-[4/3] rounded-lg overflow-hidden group bg-neutral-800"
                          aria-label={`Otwórz zdjęcie ${i + 1} z ${images.length}`}
                        >
                          <Image
                            src={img.url}
                            alt={img.caption || `${apartmentName} ${i + 1}`}
                            fill
                            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                            className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                          <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>
        )}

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
