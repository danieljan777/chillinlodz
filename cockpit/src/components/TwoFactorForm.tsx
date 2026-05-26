"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, AlertCircle, KeyRound } from "lucide-react";

export function TwoFactorForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length !== 6) return;
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/verify-2fa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const d = await res.json();
      if (!res.ok || !d.success) {
        throw new Error(d.error || `HTTP ${res.status}`);
      }
      // Po sukcesie 2FA → root cockpit'a. `src/app/page.tsx` zdecyduje:
      // jeśli admin ma cookie `cockpit_active_brand` → przekierowanie na
      // `/[brand]/dashboard`. Jeśli nie → portal selector (świeży login).
      router.push("/");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3">
          <AlertCircle size={16} className="text-red-500 mt-0.5 flex-shrink-0" />
          <p className="text-xs text-red-700">{error}</p>
        </div>
      )}
      <label className="block">
        <span className="block text-xs font-bold uppercase tracking-wider text-cockpit-700 mb-1">
          Kod uwierzytelnienia (6 cyfr)
        </span>
        <div className="relative">
          <KeyRound
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-cockpit-400"
          />
          <input
            type="text"
            inputMode="numeric"
            pattern="\d{6}"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            required
            autoFocus
            autoComplete="one-time-code"
            placeholder="123456"
            className="w-full rounded-lg border border-cockpit-300 pl-9 pr-3 py-2.5 text-2xl font-mono tracking-widest text-center outline-none focus:border-accent focus:ring-1 focus:ring-accent transition"
          />
        </div>
        <p className="text-xs text-cockpit-500 mt-2">
          Wpisz kod z aplikacji uwierzytelniającej (Google Authenticator, Authy
          itp.)
        </p>
      </label>
      <button
        type="submit"
        disabled={loading || code.length !== 6}
        className={`w-full rounded-lg py-3 text-sm font-semibold text-white transition flex items-center justify-center gap-2 ${
          loading || code.length !== 6
            ? "bg-cockpit-300 cursor-not-allowed"
            : "bg-accent hover:bg-accent-hover"
        }`}
      >
        {loading && <Loader2 size={16} className="animate-spin" />}
        {loading ? "Weryfikuję…" : "Zaloguj się"}
      </button>
    </form>
  );
}
