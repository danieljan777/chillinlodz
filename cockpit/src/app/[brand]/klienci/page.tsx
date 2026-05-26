import type { Metadata } from "next";
import Link from "next/link";
import {
  Users,
  Smartphone,
  Mail,
  Repeat,
  Wallet,
  CalendarCheck,
  AlertTriangle,
  ArrowLeft,
} from "lucide-react";
import { getCurrentAdmin } from "@/lib/auth";
import { getBrandByKey } from "@/lib/brands";
import { fetchAllReservations, type Reservation } from "@/lib/hostify";
import { aggregateCustomers, computeStats } from "@/lib/customers";
import { DashboardHeader } from "@/components/DashboardHeader";
import { CustomerTable } from "@/components/CustomerTable";

export const metadata: Metadata = {
  title: "Klienci",
  robots: { index: false, follow: false },
};

interface PageProps {
  params: Promise<{ brand: string }>;
}

/**
 * Lista klientów per brand (przeniesione z `/klienci?brand=X` w 47A.5).
 *
 * Brand pochodzi z dynamic segment (`/[brand]/klienci`) — walidacja
 * istnieje już w `[brand]/layout.tsx`, więc tu zakładamy że brand
 * istnieje i admin jest zalogowany.
 *
 * Funkcjonalność niezmieniona vs poprzedni `/klienci`:
 *   - Pobiera rezerwacje z Hostify (per brand API key)
 *   - Agreguje gości z dedupe po phone/email
 *   - Liczy statystyki (SMS-able, email, totalRevenue, returning)
 *   - Renderuje stats grid + CustomerTable
 */
export default async function ClientsPage({ params }: PageProps) {
  const { brand: brandKey } = await params;
  const brand = getBrandByKey(brandKey)!; // layout zweryfikował
  const admin = (await getCurrentAdmin())!;

  let reservations: Reservation[] = [];
  let fetchError: string | null = null;
  try {
    reservations = await fetchAllReservations(brand);
  } catch (e) {
    fetchError = (e as Error).message;
  }

  const customers = aggregateCustomers(reservations);
  const stats = computeStats(reservations, customers);

  return (
    <div className="min-h-screen bg-cockpit-50">
      <DashboardHeader email={admin} activeBrand={brand} />

      <main className="mx-auto max-w-7xl px-6 py-8 space-y-6">
        {/* Breadcrumb */}
        <div className="text-sm">
          <Link
            href={`/${brand.key}/dashboard`}
            className="inline-flex items-center gap-1 text-cockpit-500 hover:text-accent transition"
          >
            <ArrowLeft size={14} />
            <span>Pulpit</span>
          </Link>
        </div>

        {/* Header */}
        <div>
          <h1 className="text-2xl font-semibold text-cockpit-900">Klienci</h1>
          <p className="text-sm text-cockpit-500 mt-1">
            Wszyscy goście zarejestrowani w Hostify, zagregowani i
            zdeduplikowani po telefonie / emailu.
          </p>
        </div>

        {fetchError && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4">
            <div className="flex items-start gap-2">
              <AlertTriangle size={18} className="text-red-500 mt-0.5" />
              <div>
                <p className="font-medium text-red-900">
                  Nie udało się pobrać danych z Hostify
                </p>
                <p className="text-sm text-red-700 mt-1">{fetchError}</p>
                <p className="text-xs text-red-600 mt-2">
                  Sprawdź BRAND_{brand.key.toUpperCase()}_HOSTIFY_KEY w
                  .env.local i czy klucz ma uprawnienia do /reservations.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Stats grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <StatCard
            icon={<Users size={18} />}
            label="Unikalni klienci"
            value={stats.totalCustomers}
            sub={`${stats.totalReservations} rezerwacji łącznie`}
            highlight
          />
          <StatCard
            icon={<Smartphone size={18} />}
            label="Z polską komórką"
            value={stats.smsable}
            sub={`${pct(stats.smsable, stats.totalCustomers)}% — kandydaci SMS`}
            highlight={stats.smsable > 0}
          />
          <StatCard
            icon={<Mail size={18} />}
            label="Z emailem"
            value={stats.withEmail}
            sub={`${pct(stats.withEmail, stats.totalCustomers)}%`}
          />
          <StatCard
            icon={<Repeat size={18} />}
            label="Powracający"
            value={stats.returning}
            sub={`${pct(stats.returning, stats.totalCustomers)}% bywało więcej niż raz`}
          />
        </div>

        {/* Money + estimate */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <StatCard
            icon={<Wallet size={18} />}
            label="Łączny przychód od klientów"
            value={`${formatPLN(stats.totalRevenue)} zł`}
            sub="Suma rezerwacji ze wszystkich kanałów"
          />
          <StatCard
            icon={<CalendarCheck size={18} />}
            label="Szacowany koszt SMS-ów"
            value={`${formatPLN(stats.estimatedSmsCost)} zł`}
            sub={`Przy stawce 0.10 zł × ${stats.smsable} kandydatów`}
          />
        </div>

        {/* SMS preview */}
        <section className="rounded-2xl bg-white border border-cockpit-200 p-5">
          <h2 className="text-sm font-bold uppercase tracking-wider text-cockpit-500 mb-3">
            Podgląd SMS-a (gdy będzie etap wysyłki)
          </h2>
          <div className="rounded-xl bg-cockpit-50 border border-cockpit-200 p-4 font-mono text-sm">
            Witaj {`{imię}`}! Dziękujemy że gościłeś u nas w {brand.name}.
            Załóż darmowe konto i odbierz <strong>-5%</strong> na kolejny pobyt:{" "}
            {brand.siteUrl}/rejestracja
          </div>
          <p className="text-xs text-cockpit-500 mt-2">
            ~140 znaków, jeden segment SMS. Imię wstawiane automatycznie z
            Hostify.
          </p>
        </section>

        {/* Customer table */}
        <CustomerTable customers={customers} brandKey={brand.key} />
      </main>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  sub,
  highlight,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  sub?: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={`rounded-2xl p-4 border ${
        highlight
          ? "bg-white border-accent/20 shadow-sm"
          : "bg-white border-cockpit-200"
      }`}
    >
      <div className="flex items-center gap-2 text-cockpit-500 mb-2">
        <span className={highlight ? "text-accent" : "text-cockpit-400"}>
          {icon}
        </span>
        <span className="text-xs font-medium uppercase tracking-wider">
          {label}
        </span>
      </div>
      <p className="text-2xl font-semibold text-cockpit-900 tabular-nums">
        {typeof value === "number" ? value.toLocaleString("pl-PL") : value}
      </p>
      {sub && <p className="text-xs text-cockpit-500 mt-1">{sub}</p>}
    </div>
  );
}

function pct(part: number, whole: number): string {
  if (whole === 0) return "0";
  return ((part / whole) * 100).toFixed(0);
}

function formatPLN(n: number): string {
  return n.toLocaleString("pl-PL", { maximumFractionDigits: 2 });
}
