"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, Loader2, AlertCircle, CheckCircle2 } from "lucide-react";

interface Props {
  /** 32-znakowy token z URL (z linka w emailu). */
  token: string;
}

export function SetNewPasswordForm({ token }: Props) {
  const router = useRouter();
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      setError("Hasło musi mieć minimum 8 znaków");
      return;
    }
    if (newPassword !== confirm) {
      setError("Hasła się nie zgadzają");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, newPassword }),
      });
      const d = await res.json();
      if (!res.ok || !d.success) {
        throw new Error(d.error || `HTTP ${res.status}`);
      }
      setDone(true);
      setTimeout(() => {
        router.push("/konto");
        router.refresh();
      }, 2000);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  if (done) {
    return (
      <div className="text-center py-8">
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-emerald-50 mb-4">
          <CheckCircle2 size={32} className="text-emerald-500" />
        </div>
        <h2 className="text-xl font-medium text-brand-dark mb-2">
          Hasło zmienione!
        </h2>
        <p className="text-sm text-neutral-500">Logujemy Cię na konto…</p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3">
          <AlertCircle size={16} className="text-red-500 mt-0.5 flex-shrink-0" />
          <div className="text-xs text-red-700">{error}</div>
        </div>
      )}

      <label className="block">
        <span className="block text-[11px] font-bold uppercase tracking-wider text-neutral-700 mb-1">
          Nowe hasło (min. 8 znaków)
        </span>
        <div className="relative">
          <Lock
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
          />
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
            minLength={8}
            autoFocus
            autoComplete="new-password"
            className="w-full rounded-lg border border-neutral-300 pl-9 pr-3 py-2.5 text-sm outline-none focus:border-brand-dark focus:ring-1 focus:ring-brand-dark transition"
          />
        </div>
      </label>

      <label className="block">
        <span className="block text-[11px] font-bold uppercase tracking-wider text-neutral-700 mb-1">
          Powtórz nowe hasło
        </span>
        <div className="relative">
          <Lock
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
          />
          <input
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
            minLength={8}
            autoComplete="new-password"
            className="w-full rounded-lg border border-neutral-300 pl-9 pr-3 py-2.5 text-sm outline-none focus:border-brand-dark focus:ring-1 focus:ring-brand-dark transition"
          />
        </div>
      </label>

      <button
        type="submit"
        disabled={loading}
        className={`w-full rounded-lg py-3 text-sm font-semibold text-white transition flex items-center justify-center gap-2 ${
          loading
            ? "bg-neutral-300 cursor-not-allowed"
            : "bg-brand-dark hover:bg-neutral-800"
        }`}
      >
        {loading && <Loader2 size={16} className="animate-spin" />}
        {loading ? "Zmieniam hasło…" : "Ustaw nowe hasło"}
      </button>
    </form>
  );
}
