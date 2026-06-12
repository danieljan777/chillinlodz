import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { ChevronLeft, Ticket, Check, Clock, X, Ban, ExternalLink } from "lucide-react";
import { getCurrentUser } from "../../../lib/auth";
import { listVouchersForUser, formatVoucherValue } from "../../../lib/voucher";
import type { VoucherRow } from "../../../lib/db";

export const metadata: Metadata = {
  title: "Moje vouchery",
  robots: { index: false, follow: false },
};

const fmtDate = (s: string) =>
  new Date(s).toLocaleDateString("pl-PL", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });

function fmtSeq(v: VoucherRow): string {
  const year = new Date(v.created_at).getFullYear();
  return `V-${year}-${String(v.sequential_number).padStart(3, "0")}`;
}

export default async function VouchersPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const vouchers = listVouchersForUser(user.id);

  const active    = vouchers.filter((v) => v.status === "active");
  const used      = vouchers.filter((v) => v.status === "used");
  const expired   = vouchers.filter((v) => v.status === "expired");
  const cancelled = vouchers.filter((v) => v.status === "cancelled");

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

        <h1 className="text-3xl md:text-4xl text-brand-dark mb-2">Moje vouchery</h1>
        <p className="text-neutral-500 mb-8">Aktywne kody zniżkowe oraz historia wykorzystań.</p>

        {vouchers.length === 0 && (
          <div className="rounded-2xl border border-neutral-200 bg-white p-12 text-center">
            <Ticket size={32} className="mx-auto mb-3 text-neutral-300" />
            <p className="text-neutral-600">Nie masz jeszcze żadnych voucherów.</p>
          </div>
        )}

        {active.length > 0 && (
          <Section title="Aktywne" subtitle="Możesz ich użyć przy najbliższej rezerwacji">
            {active.map((v) => <VoucherCard key={v.id} v={v} variant="active" />)}
          </Section>
        )}

        {used.length > 0 && (
          <Section title="Wykorzystane">
            {used.map((v) => <VoucherCard key={v.id} v={v} variant="used" />)}
          </Section>
        )}

        {expired.length > 0 && (
          <Section title="Wygasłe">
            {expired.map((v) => <VoucherCard key={v.id} v={v} variant="expired" />)}
          </Section>
        )}

        {cancelled.length > 0 && (
          <Section title="Anulowane">
            {cancelled.map((v) => <VoucherCard key={v.id} v={v} variant="cancelled" />)}
          </Section>
        )}
      </div>
    </div>
  );
}

function Section({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mb-8">
      <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-500 mb-1">{title}</h2>
      {subtitle && <p className="text-xs text-neutral-400 mb-4">{subtitle}</p>}
      <div className="space-y-3">{children}</div>
    </section>
  );
}

function VoucherCard({
  v,
  variant,
}: {
  v: VoucherRow;
  variant: "active" | "used" | "expired" | "cancelled";
}) {
  const isActive = variant === "active";
  const valueLabel = formatVoucherValue(v);

  const iconEl =
    variant === "used" ? (
      <Check size={20} className="text-emerald-600" />
    ) : variant === "cancelled" ? (
      <Ban size={20} className="text-red-400" />
    ) : variant === "expired" ? (
      <X size={20} className="text-neutral-400" />
    ) : (
      <Clock size={20} className="text-white" />
    );

  return (
    <div
      className={`rounded-2xl border p-5 flex items-center gap-4 ${
        isActive
          ? "bg-gradient-to-br from-brand-dark to-neutral-700 text-white border-transparent shadow-md"
          : "bg-white border-neutral-200 text-neutral-700 opacity-90"
      }`}
    >
      <div
        className={`flex-shrink-0 w-12 h-12 rounded-full flex items-center justify-center ${
          isActive
            ? "bg-white/15"
            : variant === "used"
              ? "bg-emerald-100"
              : variant === "cancelled"
                ? "bg-red-50"
                : "bg-neutral-100"
        }`}
      >
        {iconEl}
      </div>

      <div className="flex-1 min-w-0">
        <p className={`text-xl font-light leading-tight ${!isActive && "text-neutral-700"}`}>
          {isActive ? `−${valueLabel} na cały pobyt` : `−${valueLabel}`}
        </p>
        <p
          className={`font-mono text-sm tracking-wider mt-1 ${
            isActive ? "text-white/90" : "text-neutral-500 line-through"
          }`}
        >
          {v.code}
        </p>
        <p className={`text-xs mt-1 ${isActive ? "text-white/70" : "text-neutral-400"}`}>
          {variant === "used" && v.used_at && `Wykorzystany ${fmtDate(v.used_at)}`}
          {variant === "expired" && v.expires_at && `Wygasł ${fmtDate(v.expires_at)}`}
          {variant === "cancelled" && `Anulowany`}
          {variant === "active" &&
            (v.expires_at ? `Ważny do ${fmtDate(v.expires_at)}` : "Bezterminowy")}
        </p>
        <p className={`text-[10px] mt-0.5 font-mono ${isActive ? "text-white/40" : "text-neutral-300"}`}>
          {fmtSeq(v)}
        </p>
      </div>

      {/* Link do podglądu */}
      <Link
        href={`/voucher/${encodeURIComponent(v.code)}`}
        className={`flex-shrink-0 p-2 rounded-full transition ${
          isActive ? "hover:bg-white/10 text-white/50 hover:text-white" : "hover:bg-neutral-100 text-neutral-300"
        }`}
        title="Podgląd vouchera"
        target="_blank"
      >
        <ExternalLink size={15} />
      </Link>
    </div>
  );
}
