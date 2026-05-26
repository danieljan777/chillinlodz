"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Search, Minus, Plus } from "lucide-react";
import { DayPicker, type DateRange } from "react-day-picker";
import { pl } from "date-fns/locale";
import "react-day-picker/style.css";

// Maks. liczba gości w wyszukiwarce — pokrywa nasz największy apartament
// (do 18 osób). Filtr po apartamentach obcina tych którzy mają mniej miejsc.
const MAX_GUESTS = 18;

const fmtKey = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

const fmtShort = (d: Date) =>
  d.toLocaleDateString("pl-PL", { day: "numeric", month: "short" });

const parseIsoDate = (s: string | undefined): Date | undefined => {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return undefined;
  const d = new Date(s + "T00:00:00");
  return Number.isNaN(d.getTime()) ? undefined : d;
};

interface SearchBarProps {
  /** Pre-fill from URL when guest comes back to the search header. */
  defaultCheckin?: string;
  defaultCheckout?: string;
  defaultGuests?: number;
}

/**
 * SearchBar — strona główna.
 *
 * Airbnb-style popover z react-day-picker (range mode), polski locale,
 * 2 miesiące obok siebie na desktopie / 1 na mobile, disabled past dates.
 * Goście jako osobny popover ze stepperem +/-.
 *
 * Brak cen i dostępności — strona główna nie wie jeszcze który apartament
 * wybierze gość, więc tu jest TYLKO wyszukiwarka, która przekierowuje na
 * /apartamenty?checkin=...&checkout=...&guests=... gdzie BookingWidget
 * dopiero pobiera kalendarz cen z Hostify.
 */
export function SearchBar({
  defaultCheckin,
  defaultCheckout,
  defaultGuests,
}: SearchBarProps = {}) {
  const router = useRouter();
  const [range, setRange] = useState<DateRange | undefined>(() => {
    const from = parseIsoDate(defaultCheckin);
    const to = parseIsoDate(defaultCheckout);
    if (from && to) return { from, to };
    if (from) return { from };
    return undefined;
  });
  const [guests, setGuests] = useState(
    typeof defaultGuests === "number" && defaultGuests > 0 ? defaultGuests : 2
  );
  const [openPopover, setOpenPopover] = useState<"dates" | "guests" | null>(
    null
  );
  const [isDesktop, setIsDesktop] = useState(false);

  const containerRef = useRef<HTMLFormElement>(null);

  // Track viewport size: 2 miesiące na desktopie, 1 na mobile.
  // Initial render = mobile (false) żeby uniknąć hydration mismatch — popover
  // i tak otwiera się dopiero po kliknięciu, czyli po hydration.
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    setIsDesktop(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Click outside zamyka popover.
  useEffect(() => {
    if (!openPopover) return;
    const onClick = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpenPopover(null);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [openPopover]);

  // ESC zamyka popover.
  useEffect(() => {
    if (!openPopover) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenPopover(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [openPopover]);

  const today = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (range?.from) params.set("checkin", fmtKey(range.from));
    if (range?.to) params.set("checkout", fmtKey(range.to));
    params.set("guests", String(guests));
    router.push(`/apartamenty?${params.toString()}`);
    setOpenPopover(null);
  };

  return (
    <form
      ref={containerRef}
      onSubmit={handleSearch}
      className="searchbar relative w-full max-w-3xl"
    >
      <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2 md:gap-0 rounded-2xl bg-white shadow-lg border border-neutral-200 p-2">
        {/* Check-in */}
        <button
          type="button"
          onClick={() =>
            setOpenPopover(openPopover === "dates" ? null : "dates")
          }
          className={`flex-1 px-4 py-2.5 text-left rounded-xl transition-colors hover:bg-neutral-50 ${
            openPopover === "dates" ? "bg-neutral-50" : ""
          }`}
        >
          <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 mb-1">
            Zameldowanie
          </p>
          <p className="text-sm text-neutral-800 truncate">
            {range?.from ? fmtShort(range.from) : "Dodaj datę"}
          </p>
        </button>

        <div className="hidden md:block w-px h-10 bg-neutral-200" />

        {/* Check-out */}
        <button
          type="button"
          onClick={() =>
            setOpenPopover(openPopover === "dates" ? null : "dates")
          }
          className={`flex-1 px-4 py-2.5 text-left rounded-xl transition-colors hover:bg-neutral-50 ${
            openPopover === "dates" ? "bg-neutral-50" : ""
          }`}
        >
          <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 mb-1">
            Wymeldowanie
          </p>
          <p className="text-sm text-neutral-800 truncate">
            {range?.to ? fmtShort(range.to) : "Dodaj datę"}
          </p>
        </button>

        <div className="hidden md:block w-px h-10 bg-neutral-200" />

        {/* Goście */}
        <button
          type="button"
          onClick={() =>
            setOpenPopover(openPopover === "guests" ? null : "guests")
          }
          className={`flex-1 px-4 py-2.5 text-left rounded-xl transition-colors hover:bg-neutral-50 ${
            openPopover === "guests" ? "bg-neutral-50" : ""
          }`}
        >
          <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400 mb-1">
            Goście
          </p>
          <p className="text-sm text-neutral-800">
            {guests} {guests === 1 ? "gość" : "gości"}
          </p>
        </button>

        {/* Search button */}
        <button
          type="submit"
          className="flex items-center justify-center gap-2 rounded-xl bg-brand-dark px-6 py-3 text-sm font-medium text-white transition-all hover:bg-neutral-700"
        >
          <Search size={18} />
          <span>Szukaj</span>
        </button>
      </div>

      {/* Popover: kalendarz dat */}
      {openPopover === "dates" && (
        <div
          className="absolute left-1/2 -translate-x-1/2 top-full mt-3 z-50 rounded-2xl bg-white shadow-2xl border border-neutral-200 p-4 md:p-6"
          role="dialog"
          aria-label="Wybierz daty pobytu"
        >
          <DayPicker
            mode="range"
            selected={range}
            onSelect={setRange}
            locale={pl}
            numberOfMonths={isDesktop ? 2 : 1}
            disabled={{ before: today }}
            weekStartsOn={1}
            showOutsideDays={false}
            captionLayout="label"
          />
          <div className="flex items-center justify-between mt-2 pt-3 border-t border-neutral-100">
            <button
              type="button"
              onClick={() => setRange(undefined)}
              className="text-sm text-neutral-500 hover:text-neutral-800 underline underline-offset-2 transition-colors"
            >
              Wyczyść daty
            </button>
            <button
              type="button"
              onClick={() => setOpenPopover(null)}
              className="rounded-lg bg-brand-dark px-5 py-2 text-sm font-medium text-white hover:bg-neutral-700 transition-colors"
            >
              Zatwierdź
            </button>
          </div>
        </div>
      )}

      {/* Popover: goście */}
      {openPopover === "guests" && (
        <div
          className="absolute right-0 top-full mt-3 z-50 rounded-2xl bg-white shadow-2xl border border-neutral-200 p-5 w-72"
          role="dialog"
          aria-label="Wybierz liczbę gości"
        >
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-neutral-800">Goście</p>
              <p className="text-xs text-neutral-500 mt-0.5">
                Maks. {MAX_GUESTS} osób
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={guests <= 1}
                onClick={() => setGuests((g) => Math.max(1, g - 1))}
                className="w-8 h-8 rounded-full border border-neutral-300 text-neutral-600 hover:border-neutral-700 hover:text-neutral-900 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center transition-colors"
                aria-label="Mniej gości"
              >
                <Minus size={14} />
              </button>
              <span className="text-base font-medium text-neutral-800 min-w-[1.5rem] text-center tabular-nums">
                {guests}
              </span>
              <button
                type="button"
                disabled={guests >= MAX_GUESTS}
                onClick={() => setGuests((g) => Math.min(MAX_GUESTS, g + 1))}
                className="w-8 h-8 rounded-full border border-neutral-300 text-neutral-600 hover:border-neutral-700 hover:text-neutral-900 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center transition-colors"
                aria-label="Więcej gości"
              >
                <Plus size={14} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Scoped styles dla react-day-picker w popoverze SearchBar */}
      <style jsx global>{`
        .searchbar .rdp-root {
          --rdp-accent-color: #4a4a4a;
          --rdp-accent-background-color: #f5f1ec;
          --rdp-day_button-border-radius: 8px;
          --rdp-day-height: 2.5rem;
          --rdp-day-width: 2.5rem;
          --rdp-font-size: 0.875rem;
          --rdp-months-gap: 2rem;
        }
        .searchbar .rdp-month_caption {
          font-weight: 500;
          color: #4a4a4a;
          font-family: var(--font-heading);
        }
        .searchbar .rdp-caption_label {
          text-transform: capitalize;
          font-size: 1rem;
          font-weight: 500;
        }
        .searchbar .rdp-day_button:hover:not(:disabled) {
          background-color: #f5f1ec;
        }
        .searchbar .rdp-day_button:disabled {
          color: #cbd5e1;
          text-decoration: line-through;
          text-decoration-thickness: 1px;
        }
        .searchbar .rdp-range_start .rdp-day_button,
        .searchbar .rdp-range_end .rdp-day_button {
          background-color: #4a4a4a;
          color: white;
        }
        .searchbar .rdp-range_middle .rdp-day_button {
          background-color: #f5f1ec;
          color: #4a4a4a;
          border-radius: 0;
        }
        .searchbar .rdp-weekday {
          font-size: 0.7rem;
          font-weight: 600;
          color: #a3a3a3;
          text-transform: uppercase;
          letter-spacing: 0.05em;
        }
        .searchbar .rdp-button_previous,
        .searchbar .rdp-button_next {
          color: #4a4a4a;
        }
        .searchbar .rdp-button_previous:hover,
        .searchbar .rdp-button_next:hover {
          background-color: #f5f1ec;
        }
      `}</style>
    </form>
  );
}
