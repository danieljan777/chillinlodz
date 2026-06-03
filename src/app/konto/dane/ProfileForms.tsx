"use client";

import { useState } from "react";
import { User, Mail, Phone, Lock, CheckCircle, AlertCircle, Loader2 } from "lucide-react";

// ── Typy ─────────────────────────────────────────────────────────────────────

interface ProfileFormsProps {
  initialFirstName: string;
  initialLastName: string;
  initialPhone: string;
  email: string;
}

type Status = "idle" | "loading" | "success" | "error";

// ── Komponenty pomocnicze ─────────────────────────────────────────────────────

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-1.5">
      {children}
    </label>
  );
}

function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={
        "w-full rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-sm text-neutral-900 " +
        "placeholder:text-neutral-400 focus:border-brand-dark focus:outline-none focus:ring-2 " +
        "focus:ring-brand-dark/10 disabled:bg-neutral-50 disabled:text-neutral-400 transition " +
        (props.className ?? "")
      }
    />
  );
}

function StatusBanner({ status, message }: { status: "success" | "error"; message: string }) {
  const isSuccess = status === "success";
  return (
    <div
      className={`flex items-center gap-2 rounded-xl px-4 py-3 text-sm ${
        isSuccess
          ? "bg-emerald-50 border border-emerald-200 text-emerald-800"
          : "bg-red-50 border border-red-200 text-red-800"
      }`}
    >
      {isSuccess ? <CheckCircle size={16} className="shrink-0" /> : <AlertCircle size={16} className="shrink-0" />}
      {message}
    </div>
  );
}

function SectionCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-neutral-200 bg-white p-6 space-y-5">
      {children}
    </div>
  );
}

// ── Sekcja: Dane osobowe ──────────────────────────────────────────────────────

function ProfileSection({
  initialFirstName,
  initialLastName,
  initialPhone,
  email,
}: ProfileFormsProps) {
  const [firstName, setFirstName] = useState(initialFirstName);
  const [lastName,  setLastName]  = useState(initialLastName);
  const [phone,     setPhone]     = useState(initialPhone);
  const [status,    setStatus]    = useState<Status>("idle");
  const [message,   setMessage]   = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus("loading");
    setMessage("");

    try {
      const res = await fetch("/api/auth/update-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ firstName, lastName, phone }),
      });
      const data = await res.json();

      if (!res.ok) {
        setStatus("error");
        setMessage(data.error ?? "Wystąpił błąd. Spróbuj ponownie.");
      } else {
        setStatus("success");
        setMessage("Dane zostały zapisane.");
      }
    } catch {
      setStatus("error");
      setMessage("Błąd połączenia. Spróbuj ponownie.");
    }
  }

  const isLoading = status === "loading";

  return (
    <SectionCard>
      <div className="flex items-center gap-2 mb-1">
        <User size={18} className="text-brand-warm" />
        <h2 className="text-base font-semibold text-brand-dark">Dane osobowe</h2>
      </div>

      {/* Email — tylko do odczytu */}
      <div>
        <FieldLabel>
          <span className="inline-flex items-center gap-1.5">
            <Mail size={11} />
            Adres email
          </span>
        </FieldLabel>
        <Input
          type="email"
          value={email}
          readOnly
          disabled
          title="Adres email nie może być zmieniony"
        />
        <p className="mt-1 text-xs text-neutral-400">Email jest stały i nie może być zmieniony.</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <FieldLabel>Imię</FieldLabel>
            <Input
              type="text"
              value={firstName}
              onChange={(e) => { setFirstName(e.target.value); setStatus("idle"); }}
              placeholder="Jan"
              minLength={2}
              maxLength={60}
              required
              disabled={isLoading}
            />
          </div>
          <div>
            <FieldLabel>Nazwisko</FieldLabel>
            <Input
              type="text"
              value={lastName}
              onChange={(e) => { setLastName(e.target.value); setStatus("idle"); }}
              placeholder="Kowalski"
              minLength={2}
              maxLength={60}
              required
              disabled={isLoading}
            />
          </div>
        </div>

        <div>
          <FieldLabel>
            <span className="inline-flex items-center gap-1.5">
              <Phone size={11} />
              Telefon (opcjonalnie)
            </span>
          </FieldLabel>
          <Input
            type="tel"
            value={phone}
            onChange={(e) => { setPhone(e.target.value); setStatus("idle"); }}
            placeholder="+48 600 000 000"
            disabled={isLoading}
          />
        </div>

        {(status === "success" || status === "error") && (
          <StatusBanner status={status as "success" | "error"} message={message} />
        )}

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={isLoading}
            className="inline-flex items-center gap-2 rounded-full bg-brand-dark px-6 py-2.5 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-50 transition-colors"
          >
            {isLoading && <Loader2 size={14} className="animate-spin" />}
            Zapisz zmiany
          </button>
        </div>
      </form>
    </SectionCard>
  );
}

// ── Sekcja: Zmiana hasła ──────────────────────────────────────────────────────

function PasswordSection() {
  const [current,  setCurrent]  = useState("");
  const [newPass,  setNewPass]  = useState("");
  const [confirm,  setConfirm]  = useState("");
  const [status,   setStatus]   = useState<Status>("idle");
  const [message,  setMessage]  = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage("");

    if (newPass.length < 8) {
      setStatus("error");
      setMessage("Nowe hasło musi mieć co najmniej 8 znaków.");
      return;
    }
    if (newPass !== confirm) {
      setStatus("error");
      setMessage("Nowe hasło i potwierdzenie nie są identyczne.");
      return;
    }

    setStatus("loading");

    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: current, newPassword: newPass }),
      });
      const data = await res.json();

      if (!res.ok) {
        setStatus("error");
        setMessage(data.error ?? "Wystąpił błąd. Spróbuj ponownie.");
      } else {
        setStatus("success");
        setMessage("Hasło zostało zmienione.");
        setCurrent("");
        setNewPass("");
        setConfirm("");
      }
    } catch {
      setStatus("error");
      setMessage("Błąd połączenia. Spróbuj ponownie.");
    }
  }

  const isLoading = status === "loading";

  return (
    <SectionCard>
      <div className="flex items-center gap-2 mb-1">
        <Lock size={18} className="text-brand-warm" />
        <h2 className="text-base font-semibold text-brand-dark">Zmiana hasła</h2>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <FieldLabel>Obecne hasło</FieldLabel>
          <Input
            type="password"
            value={current}
            onChange={(e) => { setCurrent(e.target.value); setStatus("idle"); }}
            placeholder="••••••••"
            autoComplete="current-password"
            required
            disabled={isLoading}
          />
        </div>

        <div>
          <FieldLabel>Nowe hasło</FieldLabel>
          <Input
            type="password"
            value={newPass}
            onChange={(e) => { setNewPass(e.target.value); setStatus("idle"); }}
            placeholder="••••••••"
            autoComplete="new-password"
            minLength={8}
            required
            disabled={isLoading}
          />
          <p className="mt-1 text-xs text-neutral-400">Minimum 8 znaków.</p>
        </div>

        <div>
          <FieldLabel>Potwierdź nowe hasło</FieldLabel>
          <Input
            type="password"
            value={confirm}
            onChange={(e) => { setConfirm(e.target.value); setStatus("idle"); }}
            placeholder="••••••••"
            autoComplete="new-password"
            required
            disabled={isLoading}
          />
        </div>

        {(status === "success" || status === "error") && (
          <StatusBanner status={status as "success" | "error"} message={message} />
        )}

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={isLoading}
            className="inline-flex items-center gap-2 rounded-full bg-brand-dark px-6 py-2.5 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-50 transition-colors"
          >
            {isLoading && <Loader2 size={14} className="animate-spin" />}
            Zmień hasło
          </button>
        </div>
      </form>
    </SectionCard>
  );
}

// ── Eksport główny ────────────────────────────────────────────────────────────

export default function ProfileForms(props: ProfileFormsProps) {
  return (
    <div className="space-y-6">
      <ProfileSection {...props} />
      <PasswordSection />
    </div>
  );
}
