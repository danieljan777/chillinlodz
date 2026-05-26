"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, AlertCircle, Lock, Mail } from "lucide-react";

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const d = await res.json();
      if (!res.ok || !d.success) {
        throw new Error(d.error || `HTTP ${res.status}`);
      }
      router.push("/2fa");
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
          Email administratora
        </span>
        <div className="relative">
          <Mail
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-cockpit-400"
          />
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
            className="w-full rounded-lg border border-cockpit-300 pl-9 pr-3 py-2.5 text-sm outline-none focus:border-accent focus:ring-1 focus:ring-accent transition"
          />
        </div>
      </label>
      <label className="block">
        <span className="block text-xs font-bold uppercase tracking-wider text-cockpit-700 mb-1">
          Hasło
        </span>
        <div className="relative">
          <Lock
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-cockpit-400"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
            className="w-full rounded-lg border border-cockpit-300 pl-9 pr-3 py-2.5 text-sm outline-none focus:border-accent focus:ring-1 focus:ring-accent transition"
          />
        </div>
      </label>
      <button
        type="submit"
        disabled={loading}
        className={`w-full rounded-lg py-3 text-sm font-semibold text-white transition flex items-center justify-center gap-2 ${
          loading
            ? "bg-cockpit-300 cursor-not-allowed"
            : "bg-accent hover:bg-accent-hover"
        }`}
      >
        {loading && <Loader2 size={16} className="animate-spin" />}
        {loading ? "Sprawdzam…" : "Dalej →"}
      </button>
    </form>
  );
}
