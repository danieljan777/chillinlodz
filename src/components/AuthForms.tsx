"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2, AlertCircle, Mail, Lock, User as UserIcon, Phone } from "lucide-react";

const inputCls =
  "w-full rounded-lg border border-neutral-300 px-3 py-2.5 text-sm text-neutral-900 outline-none focus:border-brand-dark focus:ring-1 focus:ring-brand-dark transition";

const labelCls =
  "block text-[11px] font-bold uppercase tracking-wider text-neutral-700 mb-1";

const submitCls =
  "w-full rounded-lg py-3 text-sm font-semibold text-white transition-all flex items-center justify-center gap-2";

interface AuthErrorProps {
  message: string;
}

function AuthError({ message }: AuthErrorProps) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 mb-4">
      <AlertCircle size={16} className="text-red-500 mt-0.5 flex-shrink-0" />
      <div className="text-xs text-red-700">{message}</div>
    </div>
  );
}

// ── LOGIN FORM ────────────────────────────────────────────────────

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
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
      // Pełny refresh — żeby SSR Header zobaczył nową sesję.
      router.push("/konto");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {error && <AuthError message={error} />}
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
            autoComplete="email"
            className={`${inputCls} pl-9`}
          />
        </div>
      </label>
      <label className="block">
        <span className={labelCls}>Hasło</span>
        <div className="relative">
          <Lock
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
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
        {loading ? "Logowanie…" : "Zaloguj się"}
      </button>
      <p className="text-center text-sm text-neutral-500 pt-2">
        <Link
          href="/zapomnialem-hasla"
          className="text-neutral-500 hover:text-brand-dark"
        >
          Zapomniałem hasła
        </Link>
      </p>
      <p className="text-center text-sm text-neutral-500">
        Nie masz konta?{" "}
        <Link href="/rejestracja" className="text-brand-dark font-medium underline">
          Zarejestruj się
        </Link>
      </p>
    </form>
  );
}

// ── REGISTER FORM ─────────────────────────────────────────────────

export function RegisterForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [terms, setTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!terms) {
      setError("Zaakceptuj regulamin i politykę prywatności");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          firstName,
          lastName,
          phone,
        }),
      });
      const d = await res.json();
      if (!res.ok || !d.success) {
        throw new Error(d.error || `HTTP ${res.status}`);
      }
      router.push("/konto?welcome=1");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {error && <AuthError message={error} />}
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className={labelCls}>Imię</span>
          <div className="relative">
            <UserIcon
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
            />
            <input
              type="text"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              required
              autoComplete="given-name"
              className={`${inputCls} pl-9`}
            />
          </div>
        </label>
        <label className="block">
          <span className={labelCls}>Nazwisko</span>
          <input
            type="text"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            required
            autoComplete="family-name"
            className={inputCls}
          />
        </label>
      </div>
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
            autoComplete="email"
            className={`${inputCls} pl-9`}
          />
        </div>
      </label>
      <label className="block">
        <span className={labelCls}>Telefon (opcjonalnie)</span>
        <div className="relative">
          <Phone
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
          />
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            autoComplete="tel"
            className={`${inputCls} pl-9`}
          />
        </div>
      </label>
      <label className="block">
        <span className={labelCls}>Hasło (min. 8 znaków)</span>
        <div className="relative">
          <Lock
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={8}
            autoComplete="new-password"
            className={`${inputCls} pl-9`}
          />
        </div>
      </label>
      <label className="flex items-start gap-2 cursor-pointer pt-1">
        <input
          type="checkbox"
          checked={terms}
          onChange={(e) => setTerms(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-brand-dark focus:ring-brand-dark"
        />
        <span className="text-xs text-neutral-600 leading-relaxed">
          Akceptuję{" "}
          <Link href="/regulamin" target="_blank" className="underline hover:text-brand-dark">
            regulamin
          </Link>{" "}
          i{" "}
          <Link
            href="/polityka-prywatnosci"
            target="_blank"
            className="underline hover:text-brand-dark"
          >
            politykę prywatności
          </Link>
          .
        </span>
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
        {loading ? "Rejestrowanie…" : "Zarejestruj się i odbierz -5%"}
      </button>
      <p className="text-center text-sm text-neutral-500 pt-2">
        Masz już konto?{" "}
        <Link href="/login" className="text-brand-dark font-medium underline">
          Zaloguj się
        </Link>
      </p>
    </form>
  );
}
