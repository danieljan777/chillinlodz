"use client";

import { useState } from "react";
import { Star, ChevronDown } from "lucide-react";
import type { BcomReview } from "../lib/hostify";

interface Props {
  reviews: BcomReview[];
  /** Średnia ocena 1-10 (BCom) — pokazywana w nagłówku. */
  avgRating?: number;
  /** Łączna liczba recenzji (z tekstem + bez). */
  totalCount?: number;
}

const INITIAL_VISIBLE = 4;

const fmtMonthYear = (iso: string) => {
  if (!iso) return "";
  const d = new Date(iso + "T00:00:00");
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("pl-PL", {
    month: "long",
    year: "numeric",
  });
};

const initial = (name: string) =>
  (name.trim()[0] || "?").toUpperCase();

/**
 * Sekcja "Opinie gości" na stronie apartamentu.
 *
 * Pokazuje 4 najnowsze recenzje w gridzie 2x2 (mobile: 1 kolumna).
 * Jeśli jest ich więcej, klik "Pokaż wszystkie X opinii" rozwija resztę.
 *
 * Każda kafelka: avatar inicjału + imię + data + rating + tekst.
 *
 * Komponent jest renderowany TYLKO gdy mamy ≥1 recenzję z tekstem —
 * pusty stan obsługuje rodzic.
 */
export function ReviewsSection({ reviews, avgRating, totalCount }: Props) {
  const [showAll, setShowAll] = useState(false);

  if (reviews.length === 0) return null;

  const visible = showAll ? reviews : reviews.slice(0, INITIAL_VISIBLE);
  const hasMore = reviews.length > INITIAL_VISIBLE;

  return (
    <section className="py-8 border-b border-neutral-100">
      {/* Header: rating + count, jak na Booking */}
      <div className="flex items-baseline gap-3 mb-6">
        <h2 className="text-2xl text-brand-dark">Opinie gości</h2>
        {avgRating !== undefined && (
          <div className="flex items-center gap-1.5">
            <Star
              size={18}
              className="fill-amber-400 text-amber-400"
              aria-hidden
            />
            <span className="text-lg font-semibold text-neutral-900 tabular-nums">
              {avgRating.toFixed(2)}
            </span>
            {totalCount !== undefined && totalCount > 0 && (
              <span className="text-sm text-neutral-500">
                · {totalCount}{" "}
                {totalCount === 1
                  ? "opinia"
                  : totalCount < 5
                    ? "opinie"
                    : "opinii"}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {visible.map((r) => (
          <ReviewCard key={r.id} review={r} />
        ))}
      </div>

      {hasMore && !showAll && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="mt-6 inline-flex items-center gap-2 rounded-full border border-brand-dark px-5 py-2.5 text-sm font-medium text-brand-dark hover:bg-brand-dark hover:text-white transition-colors"
        >
          Pokaż wszystkie {reviews.length}{" "}
          {reviews.length === 1
            ? "opinię"
            : reviews.length < 5
              ? "opinie"
              : "opinii"}
          <ChevronDown size={16} />
        </button>
      )}
    </section>
  );
}

function ReviewCard({ review }: { review: BcomReview }) {
  const date = fmtMonthYear(review.date);
  // BCom 1-10 → procentowa wizualizacja gwiazdek (X.X / 10)
  const score = (review.rating / 1).toFixed(1);

  return (
    <article className="rounded-xl border border-neutral-200 bg-white p-5">
      <header className="flex items-start gap-3 mb-3">
        <div className="w-10 h-10 rounded-full bg-brand-warm/15 text-brand-warm flex items-center justify-center font-semibold text-sm flex-shrink-0">
          {initial(review.guestName)}
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-medium text-neutral-900 leading-tight truncate">
            {review.guestName}
          </p>
          {date && (
            <p className="text-xs text-neutral-500 mt-0.5 capitalize">
              {date}
            </p>
          )}
        </div>
        <div className="flex items-center gap-1 flex-shrink-0">
          <Star
            size={14}
            className="fill-amber-400 text-amber-400"
            aria-hidden
          />
          <span className="text-sm font-semibold text-neutral-800 tabular-nums">
            {score}
          </span>
        </div>
      </header>
      <p className="text-sm text-neutral-700 leading-relaxed whitespace-pre-line">
        {review.text}
      </p>
    </article>
  );
}
