"use client";

import { Copy, Printer } from "lucide-react";
import { useState } from "react";

export function VoucherCopyButton({
  code,
  isActive,
}: {
  code: string;
  isActive: boolean;
}) {
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    navigator.clipboard.writeText(code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <button
      onClick={handleCopy}
      className={`inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full transition ${
        isActive
          ? "bg-white/10 text-white/60 hover:bg-white/15 hover:text-white/80"
          : "bg-neutral-100 text-neutral-500 hover:bg-neutral-200"
      }`}
    >
      <Copy size={11} />
      {copied ? "Skopiowano ✓" : "Kopiuj kod"}
    </button>
  );
}

export function VoucherPrintButton() {
  return (
    <button
      onClick={() => window.print()}
      className="flex-1 flex items-center justify-center gap-2 rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-sm text-neutral-600 hover:bg-neutral-50 transition"
    >
      <Printer size={15} />
      Drukuj / Zapisz PDF
    </button>
  );
}
