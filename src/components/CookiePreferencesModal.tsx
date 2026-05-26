"use client";

import { useState, useEffect } from "react";
import { X, Lock } from "lucide-react";
import {
  saveConsent,
  getConsent,
  DEFAULT_CATEGORIES,
  type ConsentCategories,
} from "../lib/cookie-consent";

interface Category {
  id: keyof ConsentCategories;
  title: string;
  description: string;
  required: boolean;
}

/**
 * Definicje kategorii cookies — wyświetlane w modalu.
 * Każda ma toggle (poza essential która jest wymuszona).
 *
 * RODO requirement: opisy muszą być przejrzyste — gość rozumie co akceptuje.
 */
const CATEGORIES: Category[] = [
  {
    id: "essential",
    title: "Niezbędne",
    description:
      "Niezbędne do działania strony — utrzymują Twoją sesję, koszyk rezerwacji, zalogowanie. Bez nich strona nie działa. Nie wymagają zgody.",
    required: true,
  },
  {
    id: "analytics",
    title: "Analityczne",
    description:
      "Pomagają nam zrozumieć jak goście używają strony — Google Analytics, statystyki ruchu. Dane są zanonimizowane i agregowane.",
    required: false,
  },
  {
    id: "marketing",
    title: "Marketingowe",
    description:
      "Wykorzystywane do wyświetlania reklam dopasowanych do Twoich zainteresowań — Meta Pixel, Google Ads. Mogą śledzić Cię na innych stronach.",
    required: false,
  },
  {
    id: "functional",
    title: "Funkcjonalne",
    description:
      "Zapamiętują Twoje preferencje — np. ostatnio przeglądane apartamenty, wybrana waluta, ulubione filtry.",
    required: false,
  },
];

interface Props {
  onClose: () => void;
  onSaved: () => void;
}

export function CookiePreferencesModal({ onClose, onSaved }: Props) {
  // Stan local — odczytany z istniejącej zgody lub default
  const [state, setState] = useState<ConsentCategories>(() => {
    return getConsent()?.categories || DEFAULT_CATEGORIES;
  });

  // ESC zamyka
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Lock body scroll
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const handleToggle = (id: keyof ConsentCategories) => {
    setState((prev) => {
      const next = { ...prev };
      // essential zawsze true — ignore toggle
      if (id === "essential") return next;
      next[id] = !prev[id];
      return next;
    });
  };

  const handleSave = () => {
    saveConsent(state);
    onSaved();
  };

  const handleAcceptAll = () => {
    setState({
      essential: true,
      analytics: true,
      marketing: true,
      functional: true,
    });
    saveConsent({
      essential: true,
      analytics: true,
      marketing: true,
      functional: true,
    });
    onSaved();
  };

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-50 bg-black/50 animate-[fadeIn_180ms_ease-out]"
        onClick={onClose}
      />

      {/* Modal — bottom sheet on mobile, centered on desktop */}
      <div className="fixed z-50 inset-x-0 bottom-0 sm:inset-0 sm:flex sm:items-center sm:justify-center sm:p-4">
        <div
          role="dialog"
          aria-label="Ustawienia cookies"
          className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-lg max-h-[90vh] flex flex-col shadow-2xl animate-[slideUp_240ms_ease-out]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <header className="flex items-center justify-between px-5 py-4 border-b border-neutral-200">
            <h2 className="text-lg font-semibold text-brand-dark">
              Ustawienia cookies
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-2 hover:bg-neutral-100 transition-colors"
              aria-label="Zamknij"
            >
              <X size={20} className="text-neutral-700" />
            </button>
          </header>

          {/* Body — scrollable */}
          <div className="flex-1 overflow-y-auto px-5 py-5 space-y-3">
            <p className="text-sm text-neutral-600 leading-relaxed mb-4">
              Wybierz które kategorie cookies chcesz zaakceptować. Niezbędne
              są zawsze włączone — bez nich strona nie działa. Pozostałe
              możesz włączyć lub wyłączyć w dowolnym momencie.
            </p>

            {CATEGORIES.map((cat) => (
              <CategoryRow
                key={cat.id}
                category={cat}
                checked={state[cat.id]}
                onToggle={() => handleToggle(cat.id)}
              />
            ))}
          </div>

          {/* Footer */}
          <footer className="flex items-center gap-3 px-5 py-4 border-t border-neutral-200">
            <button
              type="button"
              onClick={handleAcceptAll}
              className="flex-1 rounded-lg border border-neutral-300 py-2.5 text-sm font-medium text-neutral-700 hover:border-brand-dark hover:text-brand-dark transition-colors"
            >
              Akceptuję wszystkie
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="flex-1 rounded-lg bg-brand-dark py-2.5 text-sm font-semibold text-white hover:bg-neutral-700 transition-colors"
            >
              Zapisz wybór
            </button>
          </footer>
        </div>
      </div>

      <style jsx>{`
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
            transform: translateY(20px);
            opacity: 0;
          }
          to {
            transform: translateY(0);
            opacity: 1;
          }
        }
      `}</style>
    </>
  );
}

// ── Sub-component: jeden wiersz kategorii ──────────────────────

function CategoryRow({
  category,
  checked,
  onToggle,
}: {
  category: Category;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="rounded-xl border border-neutral-200 p-4">
      <div className="flex items-start justify-between gap-3 mb-2">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="font-medium text-brand-dark">{category.title}</h3>
          {category.required && (
            <span
              className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-neutral-500 bg-neutral-100 rounded-full px-2 py-0.5"
              title="Zawsze włączone — niezbędne dla działania strony"
            >
              <Lock size={10} />
              Wymagane
            </span>
          )}
        </div>
        <Toggle
          checked={checked}
          disabled={category.required}
          onToggle={onToggle}
          label={`Przełącz ${category.title}`}
        />
      </div>
      <p className="text-xs text-neutral-600 leading-relaxed">
        {category.description}
      </p>
    </div>
  );
}

// ── Sub-component: switch toggle ──────────────────────────────

function Toggle({
  checked,
  disabled,
  onToggle,
  label,
}: {
  checked: boolean;
  disabled?: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className={`relative inline-flex flex-shrink-0 h-6 w-11 rounded-full transition-colors duration-200 ${
        checked ? "bg-brand-dark" : "bg-neutral-300"
      } ${disabled ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}`}
    >
      <span
        className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-200 ${
          checked ? "translate-x-[22px]" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}
