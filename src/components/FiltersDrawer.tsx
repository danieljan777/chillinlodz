"use client";

import { useEffect } from "react";
import {
  X,
  Wifi,
  Wind,
  Car,
  Trees,
  KeyRound,
  Bath,
  Eye,
  Baby,
  Award,
  Sparkles,
  Users,
  BedDouble,
  Wallet,
  Briefcase,
} from "lucide-react";
import type { FilterId } from "../components/FiltersBar";

interface PriceRange {
  min: number | null;
  max: number | null;
}

interface Props {
  open: boolean;
  onClose: () => void;
  active: Set<FilterId>;
  onToggle: (id: FilterId) => void;
  priceRange: PriceRange;
  onPriceChange: (range: PriceRange) => void;
  onClearAll: () => void;
  resultCount: number;
}

interface AmenityOption {
  id: FilterId;
  label: string;
  icon: React.ReactNode;
}

const AMENITY_OPTIONS: AmenityOption[] = [
  { id: "ac", label: "Klimatyzacja", icon: <Wind size={18} /> },
  { id: "parking", label: "Parking", icon: <Car size={18} /> },
  { id: "balcony", label: "Balkon / Taras", icon: <Trees size={18} /> },
  { id: "self-checkin", label: "Self check-in", icon: <KeyRound size={18} /> },
  { id: "sauna-jacuzzi", label: "Sauna / Jacuzzi", icon: <Bath size={18} /> },
  { id: "city-view", label: "Z widokiem", icon: <Eye size={18} /> },
  { id: "family-friendly", label: "Dla rodzin", icon: <Baby size={18} /> },
  { id: "for-crew", label: "Dla ekip (8+ osób)", icon: <Briefcase size={18} /> },
];

const QUALITY_OPTIONS: AmenityOption[] = [
  { id: "featured", label: "Wyróżnione", icon: <Award size={18} /> },
  { id: "premium", label: "Premium", icon: <Sparkles size={18} /> },
];

const GUEST_CHIPS: { id: FilterId; label: string }[] = [
  { id: "1-2-guests", label: "1–2 osoby" },
  { id: "3-4-guests", label: "3–4 osoby" },
  { id: "5-plus-guests", label: "5+ osób" },
];

const BEDROOM_CHIPS: { id: FilterId; label: string }[] = [
  { id: "1-bedroom", label: "1 sypialnia" },
  { id: "2-bedrooms", label: "2 sypialnie" },
  { id: "3-plus-bedrooms", label: "3+ sypialni" },
];

/**
 * Drawer z pełnym setem filtrów — Airbnb-style.
 *
 * Layout:
 *   - Desktop (md+): slide-in z prawej, szerokość 480px
 *   - Mobile (sm): bottom sheet, ~80% wysokości
 *   - Backdrop click + ESC zamykają
 *   - Sticky header z X i tytułem
 *   - Sticky footer z "Wyczyść" + "Pokaż X apartamentów"
 */
export function FiltersDrawer({
  open,
  onClose,
  active,
  onToggle,
  priceRange,
  onPriceChange,
  onClearAll,
  resultCount,
}: Props) {
  // ESC zamyka
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Lock body scroll gdy otwarte
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open) return null;

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-50 bg-black/40 animate-[fadeIn_180ms_ease-out]"
        onClick={onClose}
      />

      {/* Drawer panel */}
      <div
        className="fixed z-50 bg-white shadow-2xl flex flex-col inset-x-0 bottom-0 rounded-t-2xl max-h-[90vh] md:inset-y-0 md:right-0 md:left-auto md:bottom-auto md:top-0 md:rounded-none md:rounded-l-2xl md:w-[480px] md:max-h-none md:h-full animate-[slideUp_240ms_ease-out] md:animate-[slideLeft_240ms_ease-out]"
      >
        {/* Header — sticky */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200 bg-white sticky top-0 z-10">
          <h2 className="text-lg font-semibold text-brand-dark">Filtry</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 hover:bg-neutral-100 transition-colors"
            aria-label="Zamknij filtry"
          >
            <X size={20} className="text-neutral-700" />
          </button>
        </div>

        {/* Body — scrollable content */}
        <div className="flex-1 overflow-y-auto px-5 py-6 space-y-8">
          {/* Liczba gości */}
          <Section icon={<Users size={18} />} title="Liczba gości">
            <ChipRow items={GUEST_CHIPS} active={active} onToggle={onToggle} />
          </Section>

          {/* Sypialnie */}
          <Section icon={<BedDouble size={18} />} title="Sypialnie">
            <ChipRow items={BEDROOM_CHIPS} active={active} onToggle={onToggle} />
          </Section>

          {/* Cena */}
          <Section icon={<Wallet size={18} />} title="Cena za noc">
            <PriceRangeInput
              value={priceRange}
              onChange={onPriceChange}
            />
          </Section>

          {/* Udogodnienia */}
          <Section icon={<Wifi size={18} />} title="Udogodnienia">
            <div className="grid grid-cols-2 gap-3">
              {AMENITY_OPTIONS.map((opt) => (
                <CheckboxOption
                  key={opt.id}
                  option={opt}
                  checked={active.has(opt.id)}
                  onToggle={() => onToggle(opt.id)}
                />
              ))}
            </div>
          </Section>

          {/* Inne */}
          <Section icon={<Award size={18} />} title="Wyróżnienia">
            <div className="grid grid-cols-2 gap-3">
              {QUALITY_OPTIONS.map((opt) => (
                <CheckboxOption
                  key={opt.id}
                  option={opt}
                  checked={active.has(opt.id)}
                  onToggle={() => onToggle(opt.id)}
                />
              ))}
            </div>
          </Section>
        </div>

        {/* Footer — sticky */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-t border-neutral-200 bg-white">
          <button
            type="button"
            onClick={onClearAll}
            className="text-sm font-medium text-neutral-600 hover:text-brand-dark underline underline-offset-4"
          >
            Wyczyść wszystko
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 max-w-[260px] rounded-lg bg-brand-dark px-5 py-3 text-sm font-semibold text-white hover:bg-neutral-700 transition-colors"
          >
            Pokaż{" "}
            {resultCount === 0
              ? "0 wyników"
              : `${resultCount} ${
                  resultCount === 1
                    ? "apartament"
                    : resultCount < 5
                      ? "apartamenty"
                      : "apartamentów"
                }`}
          </button>
        </div>
      </div>

      {/* Animacje */}
      <style jsx global>{`
        @keyframes fadeIn {
          from {
            opacity: 0;
          }
          to {
            opacity: 1;
          }
        }
        @keyframes slideUp {
          from {
            transform: translateY(100%);
          }
          to {
            transform: translateY(0);
          }
        }
        @keyframes slideLeft {
          from {
            transform: translateX(100%);
          }
          to {
            transform: translateX(0);
          }
        }
      `}</style>
    </>
  );
}

// ── Sub-komponenty ─────────────────────────────────────────────

function Section({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-neutral-700 mb-3">
        <span className="text-brand-warm">{icon}</span>
        {title}
      </h3>
      {children}
    </section>
  );
}

function ChipRow({
  items,
  active,
  onToggle,
}: {
  items: { id: FilterId; label: string }[];
  active: Set<FilterId>;
  onToggle: (id: FilterId) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((it) => {
        const isActive = active.has(it.id);
        return (
          <button
            key={it.id}
            type="button"
            onClick={() => onToggle(it.id)}
            className={`rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
              isActive
                ? "border-brand-dark bg-brand-dark text-white"
                : "border-neutral-300 text-neutral-700 hover:border-brand-dark"
            }`}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );
}

function CheckboxOption({
  option,
  checked,
  onToggle,
}: {
  option: AmenityOption;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-sm text-left transition-all ${
        checked
          ? "border-brand-dark bg-brand-dark/5 ring-1 ring-brand-dark"
          : "border-neutral-200 hover:border-neutral-400"
      }`}
    >
      <span
        className={
          checked ? "text-brand-dark" : "text-neutral-400"
        }
      >
        {option.icon}
      </span>
      <span
        className={`flex-1 ${
          checked ? "text-brand-dark font-medium" : "text-neutral-700"
        }`}
      >
        {option.label}
      </span>
    </button>
  );
}

function PriceRangeInput({
  value,
  onChange,
}: {
  value: PriceRange;
  onChange: (range: PriceRange) => void;
}) {
  const sanitize = (raw: string): number | null => {
    const n = parseInt(raw.replace(/\D/g, ""), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  };

  return (
    <div className="grid grid-cols-2 gap-3">
      <label className="block">
        <span className="block text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-1">
          Min
        </span>
        <div className="relative">
          <input
            type="text"
            inputMode="numeric"
            value={value.min ?? ""}
            onChange={(e) =>
              onChange({ ...value, min: sanitize(e.target.value) })
            }
            placeholder="0"
            className="w-full rounded-lg border border-neutral-300 px-3 py-2.5 pr-10 text-sm tabular-nums outline-none focus:border-brand-dark focus:ring-1 focus:ring-brand-dark transition"
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-neutral-400">
            zł
          </span>
        </div>
      </label>
      <label className="block">
        <span className="block text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-1">
          Max
        </span>
        <div className="relative">
          <input
            type="text"
            inputMode="numeric"
            value={value.max ?? ""}
            onChange={(e) =>
              onChange({ ...value, max: sanitize(e.target.value) })
            }
            placeholder="bez limitu"
            className="w-full rounded-lg border border-neutral-300 px-3 py-2.5 pr-10 text-sm tabular-nums outline-none focus:border-brand-dark focus:ring-1 focus:ring-brand-dark transition"
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-neutral-400">
            zł
          </span>
        </div>
      </label>
    </div>
  );
}
