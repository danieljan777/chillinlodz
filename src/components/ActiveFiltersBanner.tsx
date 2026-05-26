"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { CalendarDays, Users, X } from "lucide-react";

interface Props {
  checkin?: string;
  checkout?: string;
  guests?: number;
  resultCount: number;
}

const fmtPolish = (iso: string) => {
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString("pl-PL", {
    day: "numeric",
    month: "short",
  });
};

const fmtPolishYear = (iso: string) => {
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString("pl-PL", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const nightsBetween = (a: string, b: string) =>
  Math.round(
    (new Date(b + "T00:00:00").getTime() - new Date(a + "T00:00:00").getTime()) /
      (24 * 60 * 60 * 1000)
  );

/**
 * Chip-row showing the currently active search filters with an "X" to drop
 * each one. Mirrors how Booking.com / Airbnb expose their applied filters
 * above the listing.
 */
export function ActiveFiltersBanner({
  checkin,
  checkout,
  guests,
  resultCount,
}: Props) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Build a URL with one (or more) params dropped — used for the "X" links.
  const urlWithout = (...keys: string[]) => {
    const next = new URLSearchParams(searchParams.toString());
    for (const k of keys) next.delete(k);
    const qs = next.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  };

  const sameYear =
    checkin &&
    checkout &&
    new Date(checkin + "T00:00:00").getFullYear() ===
      new Date(checkout + "T00:00:00").getFullYear();

  const datesLabel =
    checkin && checkout
      ? sameYear
        ? `${fmtPolish(checkin)} → ${fmtPolishYear(checkout)}`
        : `${fmtPolishYear(checkin)} → ${fmtPolishYear(checkout)}`
      : null;

  const nights = checkin && checkout ? nightsBetween(checkin, checkout) : 0;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {datesLabel && (
        <Chip
          icon={<CalendarDays size={14} />}
          label={datesLabel}
          sublabel={
            nights > 0
              ? `${nights} ${nights === 1 ? "noc" : nights < 5 ? "noce" : "nocy"}`
              : undefined
          }
          removeHref={urlWithout("checkin", "checkout")}
          removeLabel="Usuń daty"
        />
      )}

      {guests !== undefined && (
        <Chip
          icon={<Users size={14} />}
          label={`${guests} ${guests === 1 ? "gość" : "gości"}`}
          removeHref={urlWithout("guests")}
          removeLabel="Usuń liczbę gości"
        />
      )}

      {/* "Wyczyść wszystko" — pojawia się gdy mamy więcej niż jeden chip. */}
      {datesLabel && guests !== undefined && (
        <Link
          href={urlWithout("checkin", "checkout", "guests")}
          className="text-sm text-neutral-500 hover:text-neutral-800 underline underline-offset-2 ml-1"
        >
          Wyczyść wszystko
        </Link>
      )}

      <span className="ml-auto text-sm text-neutral-500 tabular-nums">
        {resultCount === 0
          ? "Brak wyników"
          : `${resultCount} ${resultCount === 1 ? "wynik" : resultCount < 5 ? "wyniki" : "wyników"}`}
      </span>
    </div>
  );
}

interface ChipProps {
  icon: React.ReactNode;
  label: string;
  sublabel?: string;
  removeHref: string;
  removeLabel: string;
}

function Chip({ icon, label, sublabel, removeHref, removeLabel }: ChipProps) {
  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-neutral-300 bg-white pl-3 pr-1 py-1.5 text-sm text-neutral-800">
      <span className="text-neutral-500">{icon}</span>
      <span className="font-medium">{label}</span>
      {sublabel && (
        <span className="text-xs text-neutral-500">· {sublabel}</span>
      )}
      <Link
        href={removeHref}
        aria-label={removeLabel}
        className="ml-1 inline-flex items-center justify-center w-6 h-6 rounded-full text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 transition-colors"
      >
        <X size={14} />
      </Link>
    </div>
  );
}
