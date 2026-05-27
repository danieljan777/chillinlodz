"use client";

import { useCallback, useMemo } from "react";
import { DayPicker, type DateRange, type DayButtonProps } from "react-day-picker";
import { pl } from "date-fns/locale";
import "react-day-picker/style.css";

interface AvailabilityCalendarProps {
  range: DateRange | undefined;
  onRangeChange: (range: DateRange | undefined) => void;
  /** Already-blocked dates (booked / unavailable) — coming from the parent
   * which fetches the calendar (so it can also use prices for breakdown). */
  unavailableDates: Date[];
  /** Map of YYYY-MM-DD → daily price. Rendered under each day in small text. */
  priceByDate?: Map<string, number>;
  loading?: boolean;
  /** How many months to show side-by-side. Default: 1 (fits sticky widget). */
  numberOfMonths?: number;
  /** Minimum nights for this listing (from Hostify). */
  minNights?: number;
}

const fmtKey = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

/**
 * Stateless date-range picker. Parent owns `range` and `unavailableDates`.
 * Past dates are also disabled. `excludeDisabled` prevents picking ranges
 * that span any blocked day in the middle.
 */
export function AvailabilityCalendar({
  range,
  onRangeChange,
  unavailableDates,
  priceByDate,
  loading = false,
  numberOfMonths = 1,
  minNights = 1,
}: AvailabilityCalendarProps) {
  const disabledMatcher = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return [{ before: today }, ...unavailableDates];
  }, [unavailableDates]);

  // Custom day cell: renders the day number + a small price below it.
  // Price is rendered for non-disabled days only — for booked/past days
  // it would be misleading.
  const DayButton = useCallback(
    ({ day, modifiers, ...buttonProps }: DayButtonProps) => {
      const price = priceByDate?.get(fmtKey(day.date));
      const isDisabled = !!modifiers.disabled;
      return (
        <button {...buttonProps}>
          <span className="rdp-day-number">{day.date.getDate()}</span>
          {price && !isDisabled && (
            <span className="rdp-day-price">{price}</span>
          )}
        </button>
      );
    },
    [priceByDate]
  );

  return (
    <div className="availability-calendar">
      <DayPicker
        mode="range"
        selected={range}
        onSelect={onRangeChange}
        disabled={disabledMatcher}
        // Forces ranges to consist of enabled days only — selecting 4–6 when
        // 5 is blocked won't be allowed.
        excludeDisabled
        numberOfMonths={numberOfMonths}
        locale={pl}
        weekStartsOn={1}
        min={minNights}
        showOutsideDays={false}
        captionLayout="label"
        components={{ DayButton }}
        // Fix UX 2026-05-27 (Daniel feedback): kalendarz INITIAL ustawia widoczny miesiąc
        // na miesiąc z zaznaczonej daty check-in (np. klient przyszedł z URL
        // ?checkin=2026-09-07 → kalendarz od razu pokazuje wrzesień, nie maj).
        // Bez tego DayPicker domyślnie pokazuje aktualny miesiąc i klient
        // musi ręcznie przewijać żeby zobaczyć swoje wybrane dni.
        // `defaultMonth` (uncontrolled) — user może swobodnie przewijać po mount
        // bez "skakania" kalendarza na zmianę zaznaczenia.
        defaultMonth={range?.from}
      />
      {loading && (
        <p className="text-center text-xs text-neutral-400 mt-2">
          Ładowanie kalendarza…
        </p>
      )}

      <style jsx global>{`
        .availability-calendar .rdp-root {
          --rdp-accent-color: #8b6f47;
          --rdp-accent-background-color: #f5f1ec;
          --rdp-day_button-border-radius: 8px;
          --rdp-day-height: 3rem;
          --rdp-day-width: 3rem;
          --rdp-font-size: 0.85rem;
        }
        /* Day cell: stack number and price vertically. */
        .availability-calendar .rdp-day_button {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 1px;
          line-height: 1;
        }
        .availability-calendar .rdp-day-number {
          font-size: 0.85rem;
          font-weight: 500;
        }
        .availability-calendar .rdp-day-price {
          font-size: 0.72rem;
          font-weight: 500;
          color: #78716c;
          letter-spacing: 0;
        }
        .availability-calendar .rdp-day_button:disabled {
          color: #cbd5e1;
          text-decoration: line-through;
          text-decoration-thickness: 1px;
        }
        .availability-calendar .rdp-day_button:hover:not(:disabled) {
          background-color: #f5f1ec;
        }
        /* Hide price label inside selected days for visual clarity. */
        .availability-calendar .rdp-selected .rdp-day-price,
        .availability-calendar .rdp-range_start .rdp-day-price,
        .availability-calendar .rdp-range_middle .rdp-day-price,
        .availability-calendar .rdp-range_end .rdp-day-price {
          color: rgba(255, 255, 255, 0.7);
        }
        .availability-calendar .rdp-caption_label {
          font-weight: 500;
          color: #4a4a4a;
          text-transform: capitalize;
        }
      `}</style>
    </div>
  );
}
