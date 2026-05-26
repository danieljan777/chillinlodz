"use client";

import { useState, useEffect, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import type { DateRange } from "react-day-picker";
import { CalendarDays, Users, Sparkles, Receipt } from "lucide-react";

const IS_TEST_MODE = (
  process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || ""
).startsWith("pk_test_");
import { AvailabilityCalendar } from "../components/AvailabilityCalendar";
import type { Listing } from "../lib/hostify";

interface BookingWidgetProps {
  apartment: Listing;
}

interface CalendarDay {
  date: string;
  available: boolean;
  price: number | null;
}

const fmtKey = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};
const fmtPolish = (d: Date) =>
  d.toLocaleDateString("pl-PL", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

export function BookingWidget({ apartment }: BookingWidgetProps) {
  const searchParams = useSearchParams();

  // Pre-fill range/guests from URL when the user came in from a search.
  // Lazy-initialised once on mount; subsequent param changes won't override
  // user edits (matches Airbnb behaviour — URL → form, not the other way).
  const [range, setRange] = useState<DateRange | undefined>(() => {
    const ci = searchParams.get("checkin");
    const co = searchParams.get("checkout");
    if (!ci || !/^\d{4}-\d{2}-\d{2}$/.test(ci)) return undefined;
    const from = new Date(ci + "T00:00:00");
    if (Number.isNaN(from.getTime())) return undefined;
    if (!co || !/^\d{4}-\d{2}-\d{2}$/.test(co)) return { from };
    const to = new Date(co + "T00:00:00");
    if (Number.isNaN(to.getTime()) || !(from < to)) return { from };
    return { from, to };
  });
  const [guests, setGuests] = useState(() => {
    const g = searchParams.get("guests");
    if (g && /^\d+$/.test(g)) {
      const n = parseInt(g, 10);
      if (n > 0 && n <= apartment.maxGuests) return n;
    }
    return 2;
  });
  const [calendarDays, setCalendarDays] = useState<CalendarDay[]>([]);
  const [loading, setLoading] = useState(true);

  // Fetch calendar once on mount / listing change.
  useEffect(() => {
    const start = new Date();
    const end = new Date();
    end.setMonth(end.getMonth() + 12); // rok do przodu — zarezerwowane terminy w sezonie+1

    const ctrl = new AbortController();
    setLoading(true);
    fetch(
      `/api/booking/calendar?listing_id=${apartment.id}&start_date=${fmtKey(start)}&end_date=${fmtKey(end)}`,
      { signal: ctrl.signal }
    )
      .then((r) => r.json())
      .then((d: { success: boolean; days?: CalendarDay[] }) => {
        if (d.success && d.days) setCalendarDays(d.days);
        setLoading(false);
      })
      .catch((e: Error) => {
        if (e.name === "AbortError") return;
        setLoading(false);
      });
    return () => ctrl.abort();
  }, [apartment.id]);

  const unavailableDates = useMemo(
    () =>
      calendarDays
        .filter((d) => !d.available)
        .map((d) => new Date(d.date + "T00:00:00")),
    [calendarDays]
  );

  const priceByDate = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of calendarDays) {
      if (typeof d.price === "number" && d.price > 0) m.set(d.date, d.price);
    }
    return m;
  }, [calendarDays]);

  const nights =
    range?.from && range?.to
      ? Math.max(
          0,
          Math.ceil(
            (range.to.getTime() - range.from.getTime()) / (1000 * 60 * 60 * 24)
          )
        )
      : 0;

  const accommodation = useMemo(() => {
    if (!range?.from || !range?.to) return 0;
    let sum = 0;
    const cur = new Date(range.from);
    cur.setHours(0, 0, 0, 0);
    const endDate = new Date(range.to);
    endDate.setHours(0, 0, 0, 0);
    while (cur < endDate) {
      const key = fmtKey(cur);
      sum += priceByDate.get(key) ?? apartment.basePrice;
      cur.setDate(cur.getDate() + 1);
    }
    return sum;
  }, [range, priceByDate, apartment.basePrice]);

  const cleaning = nights > 0 ? apartment.cleaningFee : 0;
  const total = accommodation + cleaning;
  const avgPerNight =
    nights > 0 ? Math.round(accommodation / nights) : apartment.basePrice;

  const handleBook = () => {
    if (!range?.from || !range?.to) return;
    const params = new URLSearchParams();
    params.set("checkin", fmtKey(range.from));
    params.set("checkout", fmtKey(range.to));
    params.set("guests", String(guests));
    // Custom checkout on chillinlodz.pl (Etap 3)
    window.location.href = `/rezerwacja/${apartment.slug}?${params.toString()}`;
  };

  return (
    <div className="sticky top-24 rounded-2xl border border-neutral-200 bg-white p-6 shadow-md">
      {/* Headline price */}
      <div className="mb-5 flex items-baseline gap-2">
        <span className="text-2xl font-semibold text-brand-dark">
          {avgPerNight} {apartment.currency}
        </span>
        <span className="text-sm text-neutral-500">/ noc</span>
      </div>

      {/* Date pair + guests — Airbnb-style stacked rounded card */}
      <div className="rounded-xl border border-neutral-300 overflow-hidden mb-4 transition-shadow hover:shadow-sm">
        <div className="grid grid-cols-2 border-b border-neutral-300">
          <div className="p-3 border-r border-neutral-300">
            <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-700 mb-1">
              Zameldowanie
            </div>
            <div className="text-sm text-neutral-900 truncate">
              {range?.from ? fmtPolish(range.from) : "Wybierz datę"}
            </div>
          </div>
          <div className="p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-700 mb-1">
              Wymeldowanie
            </div>
            <div className="text-sm text-neutral-900 truncate">
              {range?.to ? fmtPolish(range.to) : "Wybierz datę"}
            </div>
          </div>
        </div>
        <div className="p-3">
          <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-700 mb-1">
            Goście
          </div>
          <div className="flex items-center gap-2">
            <Users size={14} className="text-neutral-500" />
            <select
              value={guests}
              onChange={(e) => setGuests(Number(e.target.value))}
              className="w-full text-sm text-neutral-900 bg-transparent outline-none cursor-pointer"
            >
              {Array.from({ length: apartment.maxGuests }, (_, i) => i + 1).map(
                (n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? "gość" : "gości"}
                  </option>
                )
              )}
            </select>
          </div>
        </div>
      </div>

      {/* Inline calendar */}
      <div className="mb-4 -mx-1">
        <AvailabilityCalendar
          range={range}
          onRangeChange={setRange}
          unavailableDates={unavailableDates}
          priceByDate={priceByDate}
          loading={loading}
          numberOfMonths={1}
        />
      </div>

      {/* CTA button */}
      <button
        onClick={handleBook}
        disabled={nights === 0}
        className={`w-full rounded-lg py-3.5 text-sm font-semibold text-white transition-all ${
          nights === 0
            ? "bg-neutral-300 cursor-not-allowed"
            : "bg-brand-dark hover:bg-neutral-800 hover:shadow-md active:scale-[0.99]"
        }`}
      >
        {nights === 0 ? "Wybierz daty" : "Zarezerwuj"}
      </button>

      {/* Microcopy under CTA — Airbnb-ism */}
      {nights > 0 && (
        <p className="mt-3 text-center text-xs text-neutral-500">
          {IS_TEST_MODE
            ? "Tryb testowy — żadna prawdziwa płatność nie zostanie pobrana"
            : "Nie zostaniesz teraz obciążony — płatność po przekierowaniu"}
        </p>
      )}

      {/* Price breakdown — fade-in animation */}
      {nights > 0 && (
        <div className="mt-6 space-y-3 border-t border-neutral-200 pt-5 animate-[fadeIn_220ms_ease-out]">
          <div className="flex items-start justify-between text-sm">
            <span className="flex items-center gap-2 text-neutral-700">
              <CalendarDays size={14} className="text-neutral-400 mt-0.5" />
              <span className="underline decoration-dotted underline-offset-2">
                {avgPerNight} {apartment.currency} × {nights}{" "}
                {nights === 1 ? "noc" : nights < 5 ? "noce" : "nocy"}
              </span>
            </span>
            <span className="text-neutral-900 tabular-nums">
              {accommodation} {apartment.currency}
            </span>
          </div>
          {cleaning > 0 && (
            <div className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-2 text-neutral-700">
                <Sparkles size={14} className="text-neutral-400" />
                Opłata za sprzątanie
              </span>
              <span className="text-neutral-900 tabular-nums">
                {cleaning} {apartment.currency}
              </span>
            </div>
          )}
          <div className="flex items-center justify-between border-t border-neutral-200 pt-4 text-base font-semibold text-neutral-900">
            <span className="flex items-center gap-2">
              <Receipt size={15} className="text-neutral-500" />
              Razem
            </span>
            <span className="tabular-nums">
              {total} {apartment.currency}
            </span>
          </div>
        </div>
      )}

      <style jsx>{`
        @keyframes fadeIn {
          from {
            opacity: 0;
            transform: translateY(4px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>
    </div>
  );
}
