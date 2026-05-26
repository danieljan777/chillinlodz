"use client";

import { SlidersHorizontal, X, ArrowDownUp } from "lucide-react";

/** Filter chip identifiers. Keep in sync with matches() w ApartmentsBrowser. */
export type FilterId =
  // Quality
  | "featured"
  | "for-crew"
  // Guests (group, OR within)
  | "1-2-guests"
  | "3-4-guests"
  | "5-plus-guests"
  // Bedrooms (group, OR within)
  | "1-bedroom"
  | "2-bedrooms"
  | "3-plus-bedrooms"
  // Amenities
  | "ac"
  | "parking"
  | "balcony"
  | "family-friendly"
  | "self-checkin"
  | "sauna-jacuzzi"
  | "city-view"
  // Quality / Price
  | "premium";

/** Sortowanie wyników. */
export type SortBy = "featured" | "price-asc" | "price-desc" | "rating-desc";

const SORT_OPTIONS: { id: SortBy; label: string }[] = [
  { id: "featured", label: "Polecane" },
  { id: "rating-desc", label: "Najwyżej oceniane" },
  { id: "price-asc", label: "Cena: od najniższej" },
  { id: "price-desc", label: "Cena: od najwyższej" },
];

/**
 * Primary chips — najczęściej używane filtry, dostępne jednym kliknięciem
 * w top barze. Reszta jest w drawerze ("Wszystkie filtry").
 */
const PRIMARY_CHIPS: { id: FilterId; label: string }[] = [
  { id: "featured", label: "Wyróżnione" },
  { id: "for-crew", label: "Dla ekip" },
  { id: "ac", label: "Klimatyzacja" },
  { id: "parking", label: "Z parkingiem" },
];

interface FiltersBarProps {
  active: Set<FilterId>;
  onToggle: (id: FilterId) => void;
  onClear: () => void;
  onOpenDrawer: () => void;
  resultCount: number;
  totalCount: number;
  sortBy: SortBy;
  onSortChange: (sort: SortBy) => void;
}

export function FiltersBar({
  active,
  onToggle,
  onClear,
  onOpenDrawer,
  resultCount,
  totalCount,
  sortBy,
  onSortChange,
}: FiltersBarProps) {
  // Liczba aktywnych filtrów (wszystkie poza primary chipami pokazujemy też
  // jako badge na "Wszystkie filtry" — żeby gość widział że ma 3 filtry
  // ustawione w drawerze nawet gdy drawer zamknięty).
  const activeCount = active.size;

  // Aktywne filtry NIE z primary chips — pokażemy je jako removable chip-row
  // pod paskiem (active filter bar).
  const primaryIds = new Set(PRIMARY_CHIPS.map((c) => c.id));
  const drawerActive = Array.from(active).filter((id) => !primaryIds.has(id));

  return (
    <div className="flex flex-col gap-3">
      {/* Top bar: primary chipy + "Wszystkie filtry" + sort */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 -mb-1 flex-1 min-w-0">
          {/* Primary chips */}
          {PRIMARY_CHIPS.map((chip) => {
            const isActive = active.has(chip.id);
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => onToggle(chip.id)}
                className={`flex-shrink-0 rounded-full border px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? "border-brand-dark bg-brand-dark text-white"
                    : "border-neutral-200 text-neutral-700 hover:border-brand-dark hover:text-brand-dark"
                }`}
              >
                {chip.label}
              </button>
            );
          })}

          {/* "Wszystkie filtry" — otwiera drawer */}
          <button
            type="button"
            onClick={onOpenDrawer}
            className={`flex-shrink-0 inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              activeCount > 0
                ? "border-brand-dark text-brand-dark"
                : "border-neutral-300 text-neutral-700 hover:border-brand-dark"
            }`}
          >
            <SlidersHorizontal size={14} />
            Wszystkie filtry
            {activeCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-brand-dark text-white text-[10px] font-bold">
                {activeCount}
              </span>
            )}
          </button>
        </div>

        {/* Sort dropdown — desktop right side */}
        <div className="hidden md:flex items-center gap-2 flex-shrink-0">
          <ArrowDownUp size={14} className="text-neutral-400" />
          <span className="text-xs text-neutral-500">Sortuj:</span>
          <select
            value={sortBy}
            onChange={(e) => onSortChange(e.target.value as SortBy)}
            className="bg-transparent border-none text-xs font-medium text-neutral-800 outline-none cursor-pointer hover:text-brand-dark transition-colors"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Mobile sort — pod chipami, prosty dropdown */}
      <div className="md:hidden flex items-center justify-between gap-3 -mt-1">
        <p className="text-xs text-neutral-500 tabular-nums">
          {activeCount > 0
            ? `${resultCount} z ${totalCount}`
            : `${totalCount} apartamentów`}
        </p>
        <div className="flex items-center gap-1.5">
          <ArrowDownUp size={12} className="text-neutral-400" />
          <select
            value={sortBy}
            onChange={(e) => onSortChange(e.target.value as SortBy)}
            className="bg-transparent border-none text-xs font-medium text-neutral-800 outline-none cursor-pointer"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Active filters chip-row (nie-primary) — kasowalne X */}
      {drawerActive.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {drawerActive.map((id) => (
            <ActiveFilterChip
              key={id}
              id={id}
              onRemove={() => onToggle(id)}
            />
          ))}
          <button
            type="button"
            onClick={onClear}
            className="text-xs text-neutral-500 hover:text-brand-dark underline underline-offset-2 ml-1"
          >
            Wyczyść wszystko
          </button>
        </div>
      )}

      {/* Result counter — desktop only (mobile ma w pasku sort) */}
      <p className="hidden md:block text-xs text-neutral-500">
        {activeCount > 0 ? (
          <>
            Pasuje{" "}
            <span className="font-medium text-neutral-700">{resultCount}</span>{" "}
            z {totalCount} apartamentów
          </>
        ) : (
          <>Wszystkich apartamentów: {totalCount}</>
        )}
      </p>
    </div>
  );
}

// ── Chip aktywnego filtra ze X ─────────────────────────────────

const FILTER_LABELS: Record<FilterId, string> = {
  featured: "Wyróżnione",
  "for-crew": "Dla ekip",
  "1-2-guests": "1–2 osoby",
  "3-4-guests": "3–4 osoby",
  "5-plus-guests": "5+ osób",
  "1-bedroom": "1 sypialnia",
  "2-bedrooms": "2 sypialnie",
  "3-plus-bedrooms": "3+ sypialni",
  ac: "Klimatyzacja",
  parking: "Z parkingiem",
  balcony: "Z balkonem",
  "family-friendly": "Dla rodzin",
  "self-checkin": "Self check-in",
  "sauna-jacuzzi": "Sauna / Jacuzzi",
  "city-view": "Z widokiem",
  premium: "Premium",
};

function ActiveFilterChip({
  id,
  onRemove,
}: {
  id: FilterId;
  onRemove: () => void;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-neutral-100 border border-neutral-200 px-3 py-1 text-xs text-neutral-800">
      {FILTER_LABELS[id]}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Usuń filtr ${FILTER_LABELS[id]}`}
        className="inline-flex items-center justify-center w-4 h-4 rounded-full text-neutral-500 hover:bg-neutral-300 hover:text-neutral-800 transition-colors"
      >
        <X size={10} />
      </button>
    </span>
  );
}
