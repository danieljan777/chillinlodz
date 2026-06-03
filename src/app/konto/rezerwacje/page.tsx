import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import {
  ChevronLeft,
  Calendar,
  MapPin,
  Users,
  Clock,
  Tag,
  CheckCircle,
  RotateCcw,
} from "lucide-react";
import { getCurrentUser } from "../../../lib/auth";
import { getBookingsByEmail, type PublicBooking } from "../../../lib/bookings";

export const metadata: Metadata = {
  title: "Moje rezerwacje",
  robots: { index: false, follow: false },
};

// ── Helpery ───────────────────────────────────────────────────────────────────

function formatDate(dateStr: string): string {
  // YYYY-MM-DD → "3 cze 2026"
  const d = new Date(dateStr + "T00:00:00");
  return d.toLocaleDateString("pl-PL", { day: "numeric", month: "short", year: "numeric" });
}

function formatPrice(gr: number): string {
  return (gr / 100).toLocaleString("pl-PL", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " PLN";
}

function isUpcoming(checkin: string): boolean {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return new Date(checkin + "T00:00:00") >= today;
}

// ── Karta rezerwacji ──────────────────────────────────────────────────────────

function BookingCard({ booking }: { booking: PublicBooking }) {
  const upcoming = isUpcoming(booking.checkin);
  const hasEarlyLate = booking.earlyHours > 0 || booking.lateHours > 0;

  const statusLabel =
    booking.status === "refunded"
      ? "Zwrócona"
      : upcoming
      ? "Nadchodząca"
      : "Zakończona";

  const statusColor =
    booking.status === "refunded"
      ? "bg-red-50 text-red-600 border-red-100"
      : upcoming
      ? "bg-amber-50 text-amber-700 border-amber-100"
      : "bg-neutral-100 text-neutral-500 border-neutral-200";

  return (
    <div className="rounded-2xl border border-neutral-200 bg-white overflow-hidden">
      {/* Nagłówek karty */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-100">
        <div>
          <p className="text-xs text-neutral-400 mb-0.5">Nr rezerwacji</p>
          <p className="font-mono text-sm font-semibold text-brand-dark">
            {booking.bookingId}
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${statusColor}`}
        >
          {booking.status === "refunded" ? (
            <RotateCcw size={12} />
          ) : (
            <CheckCircle size={12} />
          )}
          {statusLabel}
        </span>
      </div>

      {/* Treść */}
      <div className="px-6 py-5 space-y-4">
        {/* Nazwa apartamentu */}
        <div className="flex items-start gap-2">
          <MapPin size={16} className="mt-0.5 shrink-0 text-neutral-400" />
          <Link
            href={`/apartamenty/${booking.apartmentSlug}`}
            className="text-base font-semibold text-brand-dark hover:underline leading-snug"
          >
            {booking.apartmentName}
          </Link>
        </div>

        {/* Daty */}
        <div className="flex items-center gap-2 text-sm text-neutral-600">
          <Calendar size={15} className="shrink-0 text-neutral-400" />
          <span>
            {formatDate(booking.checkin)}
            <span className="mx-2 text-neutral-300">→</span>
            {formatDate(booking.checkout)}
          </span>
          <span className="ml-auto text-xs text-neutral-400 whitespace-nowrap">
            {booking.nights}{" "}
            {booking.nights === 1 ? "noc" : booking.nights < 5 ? "noce" : "nocy"}
          </span>
        </div>

        {/* Goście */}
        <div className="flex items-center gap-2 text-sm text-neutral-600">
          <Users size={15} className="shrink-0 text-neutral-400" />
          <span>
            {booking.guests}{" "}
            {booking.guests === 1 ? "gość" : "gości"}
          </span>
        </div>

        {/* Early/Late check-in */}
        {hasEarlyLate && (
          <div className="flex flex-wrap gap-2">
            {booking.earlyHours > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-100 px-3 py-1 text-xs text-amber-700">
                <Clock size={11} />
                Early check-in{booking.actualCheckin ? ` ${booking.actualCheckin}` : ""}
                {` (−${booking.earlyHours}h)`}
              </span>
            )}
            {booking.lateHours > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-100 px-3 py-1 text-xs text-amber-700">
                <Clock size={11} />
                Late check-out{booking.actualCheckout ? ` ${booking.actualCheckout}` : ""}
                {` (+${booking.lateHours}h)`}
              </span>
            )}
          </div>
        )}

        {/* Voucher */}
        {booking.voucherCode && (
          <div className="flex items-center gap-2 text-sm text-emerald-700">
            <Tag size={14} className="shrink-0" />
            <span>
              Rabat {booking.voucherDiscountPct}% · kod{" "}
              <span className="font-mono font-semibold">{booking.voucherCode}</span>
            </span>
          </div>
        )}
      </div>

      {/* Stopka z ceną */}
      <div className="flex items-end justify-between px-6 py-4 bg-neutral-50 border-t border-neutral-100">
        <div className="text-xs text-neutral-400 space-y-0.5">
          {booking.cleaningFeeGr > 0 && (
            <p>Sprzątanie: {formatPrice(booking.cleaningFeeGr)}</p>
          )}
          {booking.discountGr > 0 && (
            <p className="text-emerald-600">
              Zniżka: −{formatPrice(booking.discountGr)}
            </p>
          )}
        </div>
        <div className="text-right">
          {booking.status === "refunded" && (
            <p className="text-xs text-red-500 mb-0.5">Zwrócono</p>
          )}
          <p className="text-lg font-bold text-brand-dark">
            {formatPrice(booking.totalGr)}
          </p>
        </div>
      </div>
    </div>
  );
}

// ── Strona ────────────────────────────────────────────────────────────────────

export default async function ReservationsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const bookings = getBookingsByEmail(user.email);

  const upcoming = bookings.filter(
    (b) => b.status === "paid" && isUpcoming(b.checkin)
  );
  const past = bookings.filter(
    (b) => b.status !== "paid" || !isUpcoming(b.checkin)
  );

  return (
    <div className="pt-24 min-h-screen bg-neutral-50 pb-16">
      <div className="mx-auto max-w-3xl px-6 py-8 lg:px-8">
        <Link
          href="/konto"
          className="inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-brand-dark transition-colors mb-6"
        >
          <ChevronLeft size={16} />
          Moje konto
        </Link>

        <h1 className="text-3xl md:text-4xl text-brand-dark mb-2">
          Moje rezerwacje
        </h1>
        <p className="text-neutral-500 mb-10">
          Twoje pobyty w apartamentach Chill In Łódź.
        </p>

        {bookings.length === 0 ? (
          <div className="rounded-2xl border border-neutral-200 bg-white p-12 text-center">
            <Calendar size={32} className="mx-auto mb-3 text-neutral-300" />
            <p className="text-neutral-600 mb-2">
              Nie masz jeszcze żadnych rezerwacji.
            </p>
            <p className="text-xs text-neutral-400 mb-6">
              Po opłaceniu rezerwacji pojawi się ona tutaj automatycznie.
            </p>
            <Link
              href="/apartamenty"
              className="inline-flex items-center gap-2 rounded-full bg-brand-dark px-5 py-2.5 text-sm font-medium text-white hover:bg-neutral-700 transition-colors"
            >
              Wybierz apartament
            </Link>
          </div>
        ) : (
          <div className="space-y-10">
            {upcoming.length > 0 && (
              <section>
                <h2 className="text-sm font-semibold uppercase tracking-widest text-neutral-400 mb-4">
                  Nadchodzące
                </h2>
                <div className="space-y-4">
                  {upcoming.map((b) => (
                    <BookingCard key={b.bookingId} booking={b} />
                  ))}
                </div>
              </section>
            )}

            {past.length > 0 && (
              <section>
                <h2 className="text-sm font-semibold uppercase tracking-widest text-neutral-400 mb-4">
                  Historia
                </h2>
                <div className="space-y-4">
                  {past.map((b) => (
                    <BookingCard key={b.bookingId} booking={b} />
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
