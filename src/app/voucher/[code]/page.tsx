import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import {
  Ticket,
  Calendar,
  CheckCircle,
  XCircle,
  Clock,
  Printer,
  Copy,
  ArrowLeft,
} from "lucide-react";
import { findVoucherByCode, formatVoucherValue } from "../../../lib/voucher";

interface PageProps {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ print?: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { code } = await params;
  return {
    title: `Voucher ${decodeURIComponent(code).toUpperCase()} — Chill In Łódź`,
    robots: { index: false, follow: false },
  };
}

// ── Formatowanie ─────────────────────────────────────────────────

function fmtDate(s: string | null): string {
  if (!s) return "—";
  return new Date(s).toLocaleDateString("pl-PL", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function fmtSeq(seqNumber: number, createdAt: string): string {
  const year = new Date(createdAt).getFullYear();
  return `V-${year}-${String(seqNumber).padStart(3, "0")}`;
}

// ── Strona ────────────────────────────────────────────────────────

export default async function VoucherPage({ params, searchParams }: PageProps) {
  const { code: rawCode } = await params;
  const { print } = await searchParams;

  const code = decodeURIComponent(rawCode).toUpperCase();
  const voucher = findVoucherByCode(code);

  if (!voucher) notFound();

  const isActive = voucher.status === "active";
  const isExpired =
    voucher.status === "expired" ||
    (voucher.expires_at
      ? new Date(voucher.expires_at).getTime() < Date.now()
      : false);
  const isCancelled = voucher.status === "cancelled";
  const isUsed = voucher.status === "used";

  const valueLabel = formatVoucherValue(voucher);
  const seqLabel = fmtSeq(voucher.sequential_number, voucher.created_at);
  const autoOpen = print === "1";

  return (
    <>
      {/* Auto-drukuj (gdy ?print=1) */}
      {autoOpen && (
        <script
          dangerouslySetInnerHTML={{
            __html: `window.addEventListener('load', function(){ window.print(); });`,
          }}
        />
      )}

      <div className="min-h-screen bg-neutral-100 flex flex-col items-center justify-center py-12 px-4 print:bg-white print:py-0">
        {/* Przycisk powrotu (nie drukowany) */}
        <div className="w-full max-w-md mb-4 print:hidden">
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-brand-dark transition-colors"
          >
            <ArrowLeft size={14} />
            chillinlodz.pl
          </Link>
        </div>

        {/* Karta vouchera */}
        <div
          id="voucher-card"
          className={`w-full max-w-md rounded-3xl overflow-hidden shadow-xl print:shadow-none print:rounded-none print:max-w-full ${
            isActive
              ? "bg-gradient-to-br from-[#1a1a2e] to-[#16213e]"
              : "bg-white border border-neutral-200"
          }`}
        >
          {/* Nagłówek marki */}
          <div
            className={`px-8 pt-8 pb-4 flex items-center justify-between ${
              isActive ? "text-white" : "text-neutral-400 border-b border-neutral-100"
            }`}
          >
            <div>
              <p className={`text-xs font-semibold uppercase tracking-[0.25em] ${isActive ? "text-white/50" : "text-neutral-400"}`}>
                Chill In Łódź sp. z o.o.
              </p>
              <p className={`text-xs mt-0.5 ${isActive ? "text-white/30" : "text-neutral-300"}`}>
                ul. Lorentza 2, Łódź
              </p>
            </div>
            <Ticket size={32} className={isActive ? "text-white/20" : "text-neutral-200"} />
          </div>

          {/* Główna wartość */}
          <div className={`px-8 py-6 text-center border-b ${isActive ? "border-white/10" : "border-neutral-100"}`}>
            <p className={`text-6xl font-extralight tracking-tight ${isActive ? "text-white" : "text-neutral-700"}`}>
              {isActive ? (
                valueLabel
              ) : (
                <span className="line-through opacity-40">{valueLabel}</span>
              )}
            </p>
            <p className={`text-sm mt-2 ${isActive ? "text-white/60" : "text-neutral-400"}`}>
              {voucher.type === "fixed" ? "zniżka od ceny pobytu" : "zniżka procentowa"}
            </p>
          </div>

          {/* Kod vouchera */}
          <div className={`px-8 py-5 border-b ${isActive ? "border-white/10" : "border-neutral-100"}`}>
            <p className={`text-xs uppercase tracking-[0.2em] mb-2 ${isActive ? "text-white/40" : "text-neutral-400"}`}>
              Kod vouchera
            </p>
            <p
              className={`font-mono text-2xl font-semibold tracking-widest ${
                isActive ? "text-white" : "text-neutral-500 line-through"
              }`}
            >
              {voucher.code}
            </p>
            {/* CopyButton — client tylko */}
            <div className="mt-2 print:hidden">
              <VoucherCopyButton code={voucher.code} isActive={isActive} />
            </div>
          </div>

          {/* Metadane */}
          <div className={`px-8 py-5 space-y-2`}>
            {/* Imię odbiorcy (jeśli imienny) */}
            {voucher.recipient_name && (
              <div className="flex justify-between items-baseline">
                <span className={`text-xs uppercase tracking-wider ${isActive ? "text-white/40" : "text-neutral-400"}`}>
                  Dla
                </span>
                <span className={`text-sm font-medium ${isActive ? "text-white/90" : "text-neutral-700"}`}>
                  {voucher.recipient_name}
                </span>
              </div>
            )}

            {/* Ważność */}
            <div className="flex justify-between items-baseline">
              <span className={`text-xs uppercase tracking-wider ${isActive ? "text-white/40" : "text-neutral-400"}`}>
                Ważny do
              </span>
              <span className={`text-sm ${isActive ? "text-white/80" : "text-neutral-600"}`}>
                {voucher.expires_at ? fmtDate(voucher.expires_at) : "Bezterminowy"}
              </span>
            </div>

            {/* Nr vouchera */}
            <div className="flex justify-between items-baseline">
              <span className={`text-xs uppercase tracking-wider ${isActive ? "text-white/40" : "text-neutral-400"}`}>
                Nr vouchera
              </span>
              <span className={`text-xs font-mono ${isActive ? "text-white/50" : "text-neutral-400"}`}>
                {seqLabel}
              </span>
            </div>
          </div>

          {/* Status badge */}
          <div className={`px-8 pb-8 pt-2`}>
            <StatusBadge
              isActive={isActive}
              isUsed={isUsed}
              isExpired={isExpired}
              isCancelled={isCancelled}
              usedAt={voucher.used_at}
            />
          </div>

          {/* Stopka — warunki */}
          <div
            className={`px-8 py-4 text-center text-[10px] leading-relaxed border-t ${
              isActive
                ? "border-white/10 text-white/25"
                : "border-neutral-100 text-neutral-300"
            }`}
          >
            Voucher jednorazowy · Nie łączy się z innymi promocjami ·
            Rabat od ceny zakwaterowania · chillinlodz.pl
          </div>
        </div>

        {/* Akcje (nie drukowane) */}
        <div className="w-full max-w-md mt-4 flex gap-3 print:hidden">
          <button
            onClick={() => window.print()}
            className="flex-1 flex items-center justify-center gap-2 rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-sm text-neutral-600 hover:bg-neutral-50 transition"
          >
            <Printer size={15} />
            Drukuj / Zapisz PDF
          </button>
          <Link
            href="/apartamenty"
            className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-brand-dark px-4 py-2.5 text-sm text-white hover:bg-neutral-700 transition"
          >
            Zarezerwuj
          </Link>
        </div>

        {/* Nota prawna (nie drukowana) */}
        {isActive && (
          <p className="mt-4 text-xs text-neutral-400 text-center max-w-md print:hidden">
            Wprowadź powyższy kod w polu &ldquo;Kod rabatowy&rdquo; podczas rezerwacji
            apartamentu na chillinlodz.pl
          </p>
        )}
      </div>

      {/* Druk — style */}
      <style>{`
        @media print {
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          #voucher-card { page-break-inside: avoid; }
        }
      `}</style>
    </>
  );
}

// ── Sub-komponenty ────────────────────────────────────────────────

function StatusBadge({
  isActive,
  isUsed,
  isExpired,
  isCancelled,
  usedAt,
}: {
  isActive: boolean;
  isUsed: boolean;
  isExpired: boolean;
  isCancelled: boolean;
  usedAt: string | null;
}) {
  if (isActive) {
    return (
      <div className="flex items-center gap-2 rounded-xl bg-emerald-500/15 px-4 py-2.5">
        <CheckCircle size={16} className="text-emerald-400 shrink-0" />
        <span className="text-sm text-emerald-300 font-medium">Aktywny — gotowy do użycia</span>
      </div>
    );
  }
  if (isUsed) {
    return (
      <div className="flex items-center gap-2 rounded-xl bg-neutral-100 px-4 py-2.5">
        <CheckCircle size={16} className="text-neutral-400 shrink-0" />
        <span className="text-sm text-neutral-500">
          Wykorzystany{usedAt ? ` ${new Date(usedAt).toLocaleDateString("pl-PL")}` : ""}
        </span>
      </div>
    );
  }
  if (isCancelled) {
    return (
      <div className="flex items-center gap-2 rounded-xl bg-red-50 border border-red-100 px-4 py-2.5">
        <XCircle size={16} className="text-red-400 shrink-0" />
        <span className="text-sm text-red-600">Voucher anulowany</span>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2 rounded-xl bg-neutral-100 px-4 py-2.5">
      <Clock size={16} className="text-neutral-400 shrink-0" />
      <span className="text-sm text-neutral-500">Voucher wygasł</span>
    </div>
  );
}

// ── Client component (copy to clipboard) ─────────────────────────
// Inline "use client" w bloku — prosty pattern bez osobnego pliku.

function VoucherCopyButton({ code, isActive }: { code: string; isActive: boolean }) {
  return (
    <button
      suppressHydrationWarning
      onClick={() => {
        if (typeof navigator !== "undefined") {
          navigator.clipboard.writeText(code).catch(() => {});
        }
        // Prosty feedback — zmiana tekstu przycisku
        const btn = document.activeElement as HTMLButtonElement | null;
        if (btn) {
          const orig = btn.textContent;
          btn.textContent = "Skopiowano ✓";
          setTimeout(() => { btn.textContent = orig; }, 1500);
        }
      }}
      className={`inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full transition ${
        isActive
          ? "bg-white/10 text-white/60 hover:bg-white/15 hover:text-white/80"
          : "bg-neutral-100 text-neutral-500 hover:bg-neutral-200"
      }`}
    >
      <Copy size={11} />
      Kopiuj kod
    </button>
  );
}
