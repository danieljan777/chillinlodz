"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Mail,
  Lock,
  Loader2,
  AlertCircle,
  Smartphone,
  ArrowLeft,
  CheckCircle2,
} from "lucide-react";

const inputCls =
  "w-full rounded-lg border border-neutral-300 px-3 py-2.5 text-sm text-neutral-900 outline-none focus:border-brand-dark focus:ring-1 focus:ring-brand-dark transition";

const labelCls =
  "block text-[11px] font-bold uppercase tracking-wider text-neutral-700 mb-1";

const submitCls =
  "w-full rounded-lg py-3 text-sm font-semibold text-white transition flex items-center justify-center gap-2";

type Step =
  | { name: "email" }
  | { name: "sms"; email: string; hint: string }
  | { name: "email_sent"; hint: string }
  | { name: "done"; firstName?: string };

function ErrorAlert({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 mb-4">
      <AlertCircle size={16} className="text-red-500 mt-0.5 flex-shrink-0" />
      <div className="text-xs text-red-700">{message}</div>
    </div>
  );
}

/**
 * Wizard 3-stopniowy:
 *   1. Email — podaj email konta
 *   2a. SMS — wpisz kod + nowe hasło (gdy user ma telefon)
 *   2b. Email_sent — komunikat "sprawdź email" (gdy nie ma telefonu lub SMS padł)
 *   3. Done — sukces, redirect na /konto
 */
export function PasswordResetWizard() {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ name: "email" });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Step 1 state
  const [email, setEmail] = useState("");

  // Step 2 (SMS) state
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const handleSubmitEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const d = await res.json();
      if (!res.ok || !d.success) {
        throw new Error(d.error || `HTTP ${res.status}`);
      }
      if (d.method === "sms") {
        setStep({ name: "sms", email, hint: d.hint });
      } else {
        setStep({ name: "email_sent", hint: d.hint });
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitSms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step.name !== "sms") return;
    if (code.length !== 6 || newPassword.length < 8) return;
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: step.email,
          code,
          newPassword,
        }),
      });
      const d = await res.json();
      if (!res.ok || !d.success) {
        throw new Error(d.error || `HTTP ${res.status}`);
      }
      setStep({ name: "done", firstName: d.user?.firstName });
      // Auto-redirect po 2 sekundach.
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

  // ── Render per step ────────────────────────────────────────

  if (step.name === "done") {
    return (
      <div className="text-center py-8">
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-emerald-50 mb-4">
          <CheckCircle2 size={32} className="text-emerald-500" />
        </div>
        <h2 className="text-xl font-medium text-brand-dark mb-2">
          Hasło zmienione!
        </h2>
        <p className="text-sm text-neutral-500">
          {step.firstName
            ? `Cześć ${step.firstName}, logujemy Cię na konto…`
            : "Logujemy Cię na konto…"}
        </p>
      </div>
    );
  }

  if (step.name === "email_sent") {
    return (
      <div className="text-center py-4">
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-brand-warm/15 mb-4">
          <Mail size={28} className="text-brand-warm" />
        </div>
        <h2 className="text-xl font-medium text-brand-dark mb-2">
          Sprawdź swoją skrzynkę
        </h2>
        <p className="text-sm text-neutral-600 mb-6 leading-relaxed">
          Wysłaliśmy email z linkiem do resetu hasła
          {step.hint && (
            <>
              {" "}na <span className="font-medium text-neutral-900">{step.hint}</span>
            </>
          )}
          . Link jest ważny przez <strong>15 minut</strong>.
        </p>
        <p className="text-xs text-neutral-400 mb-6">
          Email nie dotarł? Sprawdź folder spam lub spróbuj ponownie.
        </p>
        <Link
          href="/login"
          className="inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-brand-dark transition-colors"
        >
          <ArrowLeft size={14} />
          Powrót do logowania
        </Link>
      </div>
    );
  }

  if (step.name === "sms") {
    return (
      <form onSubmit={handleSubmitSms} className="space-y-4">
        {error && <ErrorAlert message={error} />}
        <div className="rounded-lg bg-neutral-50 border border-neutral-200 p-4 mb-2">
          <div className="flex items-start gap-3">
            <Smartphone size={18} className="text-brand-warm mt-0.5 flex-shrink-0" />
            <div>
              <p className="text-sm text-neutral-800">
                Wysłaliśmy kod SMS na numer{" "}
                <span className="font-mono font-medium">{step.hint}</span>
              </p>
              <p className="text-xs text-neutral-500 mt-1">
                Kod jest ważny przez 15 minut. Wpisz go niżej razem z nowym hasłem.
              </p>
            </div>
          </div>
        </div>

        <label className="block">
          <span className={labelCls}>Kod z SMS (6 cyfr)</span>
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
            className={`${inputCls} text-center text-2xl tracking-widest font-mono`}
          />
        </label>

        <label className="block">
          <span className={labelCls}>Nowe hasło (min. 8 znaków)</span>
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
              autoComplete="new-password"
              className={`${inputCls} pl-9`}
            />
          </div>
        </label>

        <button
          type="submit"
          disabled={loading || code.length !== 6 || newPassword.length < 8}
          className={`${submitCls} ${
            loading || code.length !== 6 || newPassword.length < 8
              ? "bg-neutral-300 cursor-not-allowed"
              : "bg-brand-dark hover:bg-neutral-800"
          }`}
        >
          {loading && <Loader2 size={16} className="animate-spin" />}
          {loading ? "Zmieniam hasło…" : "Ustaw nowe hasło"}
        </button>

        <button
          type="button"
          onClick={() => setStep({ name: "email" })}
          className="w-full text-xs text-neutral-500 hover:text-brand-dark mt-2 inline-flex items-center justify-center gap-1"
        >
          <ArrowLeft size={12} />
          Wróć i podaj inny email
        </button>
      </form>
    );
  }

  // step.name === "email"
  return (
    <form onSubmit={handleSubmitEmail} className="space-y-4">
      {error && <ErrorAlert message={error} />}
      <p className="text-sm text-neutral-600 mb-4 leading-relaxed">
        Podaj email swojego konta. Jeśli masz podany numer telefonu w
        profilu, wyślemy SMS z kodem. Jeśli nie — link na email.
      </p>
      <label className="block">
        <span className={labelCls}>Email</span>
        <div className="relative">
          <Mail
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
          />
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoFocus
            autoComplete="email"
            className={`${inputCls} pl-9`}
          />
        </div>
      </label>
      <button
        type="submit"
        disabled={loading}
        className={`${submitCls} ${
          loading
            ? "bg-neutral-300 cursor-not-allowed"
            : "bg-brand-dark hover:bg-neutral-800"
        }`}
      >
        {loading && <Loader2 size={16} className="animate-spin" />}
        {loading ? "Wysyłam…" : "Wyślij kod"}
      </button>
      <p className="text-center text-sm text-neutral-500 pt-2">
        Pamiętasz hasło?{" "}
        <Link href="/login" className="text-brand-dark font-medium underline">
          Zaloguj się
        </Link>
      </p>
    </form>
  );
}
