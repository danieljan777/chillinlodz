import type { Metadata } from "next";
import Link from "next/link";
import {
  Users,
  FileText,
  Receipt,
  RefreshCw,
  ArrowUpRight,
  ExternalLink,
} from "lucide-react";
import { getCurrentAdmin } from "@/lib/auth";
import { getBrandByKey } from "@/lib/brands";
import { DashboardHeader } from "@/components/DashboardHeader";

export const metadata: Metadata = {
  title: "Pulpit",
  robots: { index: false, follow: false },
};

interface PageProps {
  params: Promise<{ brand: string }>;
}

/**
 * Dashboard główny danego brandu — pierwsza strona po wejściu w portal.
 *
 * Pełni rolę "rozdzielacza" — kafelki kierują do konkretnych modułów:
 *   - Klienci (już istnieje)
 *   - Faktury (#47, w trakcie wdrażania)
 *   - Refundy (#48, placeholder)
 *   - SMS (etap 2, placeholder)
 *
 * Każdy kafelek pokazuje krótki opis + ikon + arrow. Po kliku → odpowiednia
 * podstrona pod `/[brand]/<modul>`.
 *
 * Layout (`[brand]/layout.tsx`) już zweryfikował auth + brand existence,
 * tu tylko zbieramy ich do renderowania bez redundantnych checks.
 */
export default async function BrandDashboardPage({ params }: PageProps) {
  const { brand: brandKey } = await params;
  const brand = getBrandByKey(brandKey)!; // layout już zweryfikował, ! jest bezpieczne
  const admin = (await getCurrentAdmin())!;

  return (
    <div className="min-h-screen bg-cockpit-50">
      <DashboardHeader email={admin} activeBrand={brand} />

      <main className="mx-auto max-w-5xl px-6 py-10 space-y-8">
        {/* Hero — aktywny brand */}
        <div>
          <div className="flex items-center gap-3 mb-2">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-accent/10 text-accent">
              Aktywny portal
            </span>
            {brand.siteUrl && (
              <a
                href={brand.siteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs text-cockpit-500 hover:text-accent transition"
              >
                {brand.siteUrl.replace(/^https?:\/\//, "")}
                <ExternalLink size={11} />
              </a>
            )}
          </div>
          <h1 className="text-3xl font-semibold text-cockpit-900 tracking-tight">
            {brand.name}
          </h1>
          <p className="text-sm text-cockpit-500 mt-2">
            Wybierz moduł żeby przejść do zarządzania.
          </p>
        </div>

        {/* Moduły */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <ModuleCard
            href={`/${brand.key}/klienci`}
            icon={<Users size={20} />}
            title="Klienci"
            description="Lista wszystkich gości zagregowanych z Hostify, deduplikowanych po telefonie i emailu."
            badge="aktywne"
            badgeVariant="success"
          />
          <ModuleCard
            href={`/${brand.key}/faktury`}
            icon={<Receipt size={20} />}
            title="Faktury manualne"
            description="Rezerwacje z prośbą o fakturę VAT — kandydaci do wystawienia we własnym systemie księgowym."
            badge="#47 — w budowie"
            badgeVariant="warning"
          />
          <ModuleCard
            href="#"
            disabled
            icon={<RefreshCw size={20} />}
            title="Refundy"
            description="Pełne i częściowe refundy z modalem kwoty + powiadomienie klienta mailem."
            badge="#48 — planowane"
            badgeVariant="neutral"
          />
          <ModuleCard
            href="#"
            disabled
            icon={<FileText size={20} />}
            title="Raporty"
            description="Eksport CSV przychodu, listy rezerwacji, breakdown po kanałach."
            badge="planowane"
            badgeVariant="neutral"
          />
        </div>
      </main>
    </div>
  );
}

// ── ModuleCard helper ──────────────────────────────────────────────

interface ModuleCardProps {
  href: string;
  icon: React.ReactNode;
  title: string;
  description: string;
  badge?: string;
  badgeVariant?: "success" | "warning" | "neutral";
  disabled?: boolean;
}

function ModuleCard({
  href,
  icon,
  title,
  description,
  badge,
  badgeVariant = "neutral",
  disabled = false,
}: ModuleCardProps) {
  const badgeClasses = {
    success: "bg-success/10 text-success",
    warning: "bg-warning/10 text-warning",
    neutral: "bg-cockpit-100 text-cockpit-600",
  }[badgeVariant];

  const inner = (
    <div
      className={`group h-full rounded-2xl border border-cockpit-200 bg-white p-6 transition-all ${
        disabled
          ? "opacity-50 cursor-not-allowed"
          : "hover:border-accent hover:shadow-md cursor-pointer"
      }`}
    >
      <div className="flex items-start justify-between mb-3">
        <div
          className={`w-11 h-11 rounded-xl flex items-center justify-center transition ${
            disabled
              ? "bg-cockpit-100 text-cockpit-400"
              : "bg-cockpit-100 text-cockpit-700 group-hover:bg-accent group-hover:text-white"
          }`}
        >
          {icon}
        </div>
        {!disabled && (
          <ArrowUpRight
            size={18}
            className="text-cockpit-300 group-hover:text-accent transition"
          />
        )}
      </div>
      <div className="flex items-center gap-2 mb-1.5">
        <h2 className="text-base font-semibold text-cockpit-900">{title}</h2>
        {badge && (
          <span
            className={`text-[10px] uppercase tracking-wider font-bold px-1.5 py-0.5 rounded ${badgeClasses}`}
          >
            {badge}
          </span>
        )}
      </div>
      <p className="text-sm text-cockpit-500 leading-relaxed">{description}</p>
    </div>
  );

  if (disabled) return inner;
  return <Link href={href}>{inner}</Link>;
}
