"use client";

import { useState, useEffect, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import type { DateRange } from "react-day-picker";
import { CalendarDays, Users, Sparkles, Receipt, Building2 } from "lucide-react";

const IS_TEST_MODE = (
  process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || ""
).startsWith("pk_test_");
import { AvailabilityCalendar } from "../components/AvailabilityCalendar";
import type { Listing } from "../lib/hostify";
import { findGroupByLeadingId, unitsForGuests } from "../lib/multi-unit";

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

/** Polska odmiana słowa „studio": 1 studio / 2-4 studia / 5+ studii. */
const studiaLabel = (n: number) =>
  n === 1 ? "studio" : n < 5 ? "studia" : "studii";

export function BookingWidget({ apartment }: BookingWidgetProps) {
  const searchParams = useSearchParams();

  // ── Multi-Unit: czy ten apartament jest leaderem grupy? ──────────
  // findGroupByLeadingId jest czyste (zero importów server-only), więc
  // bezpieczne w komponencie klienta. Gdy zwróci grupę → tryb multi-unit:
  // gość wybiera liczbę OSÓB, a system dobiera tyle studiów, by się zmieścili.
  const group = useMemo(
    () => findGroupByLeadingId(apartment.id),
    [apartment.id],
  );
  const isMultiUnit = !!group;
  const capacity = apartment.maxGuests; // pojemność jednego studia

  // Pre-fill range/guests from URL when the user came in from a search.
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
      if (n > 0) return n;
    }
    return 2;
  });
  const [calendarDays, setCalendarDays] = useState<CalendarDay[]>([]);
  const [loading, setLoading] = useState(true);

  // Multi-Unit: wolne jednostki dla wybranego zakresu + rozmiar grupy.
  const [availableUnits, setAvailableUnits] = useState<number | null>(null);
  const [totalUnits, setTotalUnits] = useState<number | null>(null);

  // Fetch calendar once on mount / listing change. Dla multi-unit pobieramy
  // SCALONY kalendarz grupy (dzień wolny, jeśli wolna ≥1 jednostka).
  useEffect(() => {
    const start = new Date();
    const end = new Date();
    end.setMonth(end.getMonth() + 12); // rok do przodu

    const ctrl = new AbortController();
    setLoading(true);
    const url = isMultiUnit
      ? `/api/booking/group-availability?leading_id=${apartment.id}&start_date=${fmtKey(start)}&end_date=${fmtKey(end)}`
      : `/api/booking/calendar?listing_id=${apartment.id}&start_date=${fmtKey(start)}&end_date=${fmtKey(end)}`;
    fetch(url, { signal: ctrl.signal })
      .then((r) => r.json())
      .then(
        (d: {
          success: boolean;
          days?: CalendarDay[];
          totalUnits?: number;
        }) => {
          if (d.success && d.days) setCalendarDays(d.days);
          if (typeof d.totalUnits === "number") setTotalUnits(d.totalUnits);
          setLoading(false);
        },
      )
      .catch((e: Error) => {
        if (e.name === "AbortError") return;
        setLoading(false);
      });
    return () => ctrl.abort();
  }, [apartment.id, isMultiUnit]);

  // Multi-Unit: po wyborze zakresu policz wolne jednostki DLA TYCH DAT.
  useEffect(() => {
    if (!isMultiUnit || !range?.from || !range?.to) {
      setAvailableUnits(null);
      return;
    }
    const ci = fmtKey(range.from);
    const co = fmtKey(range.to);
    const ctrl = new AbortController();
    fetch(
      `/api/booking/group-availability?leading_id=${apartment.id}&start_date=${ci}&end_date=${co}`,
      { signal: ctrl.signal },
    )
      .then((r) => r.json())
      .then(
        (d: {
          success: boolean;
          availableCount?: number;
          totalUnits?: number;
        }) => {
          if (d.success && typeof d.availableCount === "number") {
            setAvailableUnits(d.availableCount);
          }
          if (typeof d.totalUnits === "number") setTotalUnits(d.totalUnits);
        },
      )
      .catch((e: Error) => {
        if (e.name === "AbortError") return;
      });
    return () => ctrl.abort();
  }, [isMultiUnit, apartment.id, range?.from, range?.to]);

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

  // Cena za JEDNO studio (suma cen dziennych z kalendarza leadera).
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

  // ── Multi-Unit: liczba studiów dobrana do liczby gości + limity ──
  // quantity = ile studiów, żeby zmieścić `guests` osób (≤ capacity / studio).
  const studios = isMultiUnit ? unitsForGuests(guests, capacity) : 1;
  // Górny limit gości = wolne jednostki × pojemność (gdy znamy dostępność dla
  // zakresu); zanim wybrano daty — rozmiar grupy × pojemność (optymistycznie).
  const unitCap = isMultiUnit
    ? Math.max(1, availableUnits ?? totalUnits ?? 1)
    : 1;
  const guestsMax = isMultiUnit ? unitCap * capacity : capacity;

  // Gdy limit się skurczy, przytnij wybór gości — ale tylko gdy znamy REALNY
  // limit: single-listing zawsze (= capacity), multi-unit dopiero gdy znamy
  // wolne jednostki dla wybranego zakresu (inaczej przycięlibyśmy gości z URL
  // zanim policzymy dostępność grupy).
  useEffect(() => {
    if (isMultiUnit && availableUnits === null) return;
    if (guests > guestsMax) setGuests(guestsMax);
  }, [guestsMax, guests, isMultiUnit, availableUnits]);

  const cleaning = nights > 0 ? apartment.cleaningFee : 0;
  // Total = liczba studiów × (nocleg + sprzątanie). Dla single-listing
  // studios=1, więc wartości są identyczne jak dotąd.
  const accommodationTotal = accommodation * studios;
  const cleaningTotal = cleaning * studios;
  const total = accommodationTotal + cleaningTotal;
  const avgPerNight =
    nights > 0 ? Math.round(accommodation / nights) : apartment.basePrice;

  // Multi-Unit: brak wolnych jednostek dla wybranego terminu.
  const noUnitsFree = Boolean(
    isMultiUnit && range?.from && range?.to && availableUnits === 0,
  );

  const handleBook = () => {
    if (!range?.from || !range?.to || noUnitsFree) return;
    const params = new URLSearchParams();
    params.set("checkin", fmtKey(range.from));
    params.set("checkout", fmtKey(range.to));
    params.set("guests", String(guests));
    // Multi-Unit: przekazujemy ile studiów (jednostek) rezerwujemy.
    if (isMultiUnit) params.set("quantity", String(studios));
    // Custom checkout on chillinlodz.pl (Etap 3)
    window.location.href = `/rezerwacja/${apartment.slug}?${params.toString()}`;
  };

  const guestsOptions = Math.max(1, guestsMax);

  return (
    <div className="sticky top-24 rounded-2xl border border-neutral-200 bg-white p-6 shadow-md">
      {/* Headline price */}
      <div className="mb-5 flex items-baseline gap-2">
        <span className="text-2xl font-semibold text-brand-dark">
          {avgPerNight} {apartment.currency}
        </span>
        <span className="text-sm text-neutral-500">
          / noc{isMultiUnit ? " za studio" : ""}
        </span>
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
              {Array.from({ length: guestsOptions }, (_, i) => i + 1).map(
                (n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? "gość" : "gości"}
                  </option>
                )
              )}
            </select>
          </div>
          {/* Multi-Unit: ile studiów + ile wolnych */}
          {isMultiUnit && (
            <div className="mt-2 flex items-center gap-2 text-xs text-neutral-600">
              <Building2 size={13} className="text-neutral-400" />
              <span>
                {studios} {studiaLabel(studios)} dla {guests}{" "}
                {guests === 1 ? "gościa" : "gości"}
                {range?.from && range?.to && availableUnits !== null
                  ? ` · dostępność: ${availableUnits} z ${totalUnits ?? availableUnits}`
                  : totalUnits
                    ? ` · dostępność: ${totalUnits} ${studiaLabel(totalUnits)}`
                    : ""}
              </span>
            </div>
          )}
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
        disabled={nights === 0 || noUnitsFree}
        className={`w-full rounded-lg py-3.5 text-sm font-semibold text-white transition-all ${
          nights === 0 || noUnitsFree
            ? "bg-neutral-300 cursor-not-allowed"
            : "bg-brand-dark hover:bg-neutral-800 hover:shadow-md active:scale-[0.99]"
        }`}
      >
        {noUnitsFree
          ? "Brak wolnych studii"
          : nights === 0
            ? "Wybierz daty"
            : "Zarezerwuj"}
      </button>

      {/* Microcopy under CTA — Airbnb-ism */}
      {nights > 0 && !noUnitsFree && (
        <p className="mt-3 text-center text-xs text-neutral-500">
          {IS_TEST_MODE
            ? "Tryb testowy — żadna prawdziwa płatność nie zostanie pobrana"
            : "Nie zostaniesz teraz obciążony — płatność po przekierowaniu"}
        </p>
      )}
      {noUnitsFree && (
        <p className="mt-3 text-center text-xs text-red-600">
          W wybranym terminie wszystkie studia są zajęte. Wybierz inny termin.
        </p>
      )}

      {/* Price breakdown — fade-in animation */}
      {nights > 0 && !noUnitsFree && (
        <div className="mt-6 space-y-3 border-t border-neutral-200 pt-5 animate-[fadeIn_220ms_ease-out]">
          <div className="flex items-start justify-between text-sm">
            <span className="flex items-center gap-2 text-neutral-700">
              <CalendarDays size={14} className="text-neutral-400 mt-0.5" />
              <span className="underline decoration-dotted underline-offset-2">
                {avgPerNight} {apartment.currency} × {nights}{" "}
                {nights === 1 ? "noc" : nights < 5 ? "noce" : "nocy"}
                {studios > 1 ? ` × ${studios} ${studiaLabel(studios)}` : ""}
              </span>
            </span>
            <span className="text-neutral-900 tabular-nums">
              {accommodationTotal} {apartment.currency}
            </span>
          </div>
          {cleaningTotal > 0 && (
            <div className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-2 text-neutral-700">
                <Sparkles size={14} className="text-neutral-400" />
                Opłata za sprzątanie
                {studios > 1 ? ` × ${studios}` : ""}
              </span>
              <span className="text-neutral-900 tabular-nums">
                {cleaningTotal} {apartment.currency}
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
