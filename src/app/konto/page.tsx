import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import {
  Ticket,
  Calendar,
  User as UserIcon,
  Sparkles,
  Mail,
  Phone,
} from "lucide-react";
import { getCurrentUser } from "../../lib/auth";
import { listVouchersForUser, getActiveVoucherForUser } from "../../lib/voucher";

interface PageProps {
  searchParams: Promise<{ welcome?: string }>;
}

export const metadata: Metadata = {
  title: "Moje konto",
  robots: { index: false, follow: false },
};

export default async function KontoPage({ searchParams }: PageProps) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const sp = await searchParams;
  const showWelcome = sp.welcome === "1";

  const activeVoucher = getActiveVoucherForUser(user.id);
  const allVouchers = listVouchersForUser(user.id);
  const usedCount = allVouchers.filter((v) => v.status === "used").length;

  return (
    <div className="pt-24 min-h-screen bg-neutral-50 pb-16">
      <div className="mx-auto max-w-4xl px-6 py-8 lg:px-8">
        {/* Welcome banner po rejestracji */}
        {showWelcome && activeVoucher && (
          <div className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 flex items-start gap-3">
            <Sparkles size={22} className="text-emerald-600 flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-medium text-emerald-900">
                Witamy w Chill In Łódź, {user.firstName}!
              </p>
              <p className="text-sm text-emerald-800 mt-1">
                Twój voucher na -{activeVoucher.percentage}% jest już aktywny i
                czeka w sekcji <strong>Moje vouchery</strong>. Wysłaliśmy Ci go
                też mailem.
              </p>
            </div>
          </div>
        )}

        <h1 className="text-3xl md:text-4xl text-brand-dark mb-2">
          Moje konto
        </h1>
        <p className="text-neutral-500 mb-8">
          Cześć {user.firstName}! Zarządzaj rezerwacjami i voucherami.
        </p>

        {/* Active voucher highlight */}
        {activeVoucher ? (
          <div className="mb-8 rounded-2xl bg-gradient-to-br from-brand-dark to-neutral-700 p-6 text-white shadow-lg">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-white/60 mb-2">
                  Twój aktywny voucher
                </p>
                <p className="text-3xl font-light mb-1">
                  -{activeVoucher.percentage}% na cały pobyt
                </p>
                <p className="font-mono text-lg tracking-wider mt-3 bg-white/10 inline-block px-3 py-1 rounded">
                  {activeVoucher.code}
                </p>
              </div>
              <Link
                href="/apartamenty"
                className="hidden sm:inline-flex items-center gap-2 rounded-full bg-white text-brand-dark px-5 py-2.5 text-sm font-medium hover:bg-neutral-100 transition-colors flex-shrink-0"
              >
                Wybierz apartament
              </Link>
            </div>
            <p className="text-xs text-white/70 mt-4">
              Zniżka stosuje się automatycznie po wybraniu vouchera w kasie.
            </p>
          </div>
        ) : (
          <div className="mb-8 rounded-2xl border border-neutral-200 bg-white p-6">
            <p className="text-neutral-600">
              Nie masz aktualnie aktywnych voucherów.{" "}
              {usedCount > 0 && (
                <span className="text-neutral-500 text-sm">
                  Wykorzystałeś już {usedCount}.
                </span>
              )}
            </p>
          </div>
        )}

        {/* Cards grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <DashboardCard
            href="/konto/rezerwacje"
            icon={<Calendar size={22} className="text-brand-warm" />}
            title="Moje rezerwacje"
            description="Historia pobytów i nadchodzące przyjazdy"
          />
          <DashboardCard
            href="/konto/vouchers"
            icon={<Ticket size={22} className="text-brand-warm" />}
            title="Moje vouchery"
            description={`${
              allVouchers.filter((v) => v.status === "active").length
            } aktywnych · ${usedCount} wykorzystanych`}
          />
          <DashboardCard
            href="#"
            icon={<UserIcon size={22} className="text-brand-warm" />}
            title="Dane kontaktowe"
            description="Email, telefon, hasło"
            comingSoon
          />
        </div>

        {/* Profile summary */}
        <div className="mt-10 rounded-2xl border border-neutral-200 bg-white p-6">
          <h2 className="text-lg font-medium text-brand-dark mb-4">Twoje dane</h2>
          <dl className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <DataRow icon={<UserIcon size={14} />} label="Imię i nazwisko">
              {user.firstName} {user.lastName}
            </DataRow>
            <DataRow icon={<Mail size={14} />} label="Email">
              {user.email}
            </DataRow>
            {user.phone && (
              <DataRow icon={<Phone size={14} />} label="Telefon">
                {user.phone}
              </DataRow>
            )}
          </dl>
        </div>
      </div>
    </div>
  );
}

function DashboardCard({
  href,
  icon,
  title,
  description,
  comingSoon,
}: {
  href: string;
  icon: React.ReactNode;
  title: string;
  description: string;
  comingSoon?: boolean;
}) {
  const inner = (
    <>
      <div className="mb-3">{icon}</div>
      <h3 className="text-base font-medium text-brand-dark mb-1 flex items-center gap-2">
        {title}
        {comingSoon && (
          <span className="text-[10px] uppercase font-semibold tracking-wider px-1.5 py-0.5 bg-neutral-100 text-neutral-500 rounded">
            Wkrótce
          </span>
        )}
      </h3>
      <p className="text-xs text-neutral-500 leading-relaxed">{description}</p>
    </>
  );

  if (comingSoon) {
    return (
      <div className="rounded-2xl border border-neutral-200 bg-white p-5 cursor-not-allowed opacity-60">
        {inner}
      </div>
    );
  }

  return (
    <Link
      href={href}
      className="rounded-2xl border border-neutral-200 bg-white p-5 hover:border-brand-warm hover:shadow-md transition-all"
    >
      {inner}
    </Link>
  );
}

function DataRow({
  icon,
  label,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <dt className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-1">
        <span className="text-neutral-400">{icon}</span>
        {label}
      </dt>
      <dd className="text-neutral-900">{children}</dd>
    </div>
  );
}
