"use client";

import { useState } from "react";
import { Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { CONTACT_SUBJECTS, type ContactSubject } from "../lib/email";

/**
 * Client-side formularz kontaktowy strony /kontakt.
 *
 * Komunikuje się z POST /api/contact:
 *   - Honeypot pole `company` (ukryte CSS-em) — boty wypełniają, ludzie nie.
 *   - Stan loading/success/error z aria-live region.
 *   - Anty-double-submit przez disabled na przycisku.
 *   - Po sukcesie pola się czyszczą, a użytkownik widzi green banner.
 *
 * Lista tematów jest zsynchronizowana z whitelistą po stronie serwera
 * (`CONTACT_SUBJECTS` w `src/lib/email.ts`).
 */
export default function ContactForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState<ContactSubject>(CONTACT_SUBJECTS[0]);
  const [message, setMessage] = useState("");
  /** Honeypot — musi pozostać pusty. Ukryte w CSS. */
  const [company, setCompany] = useState("");

  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<
    { kind: "idle" } | { kind: "success" } | { kind: "error"; message: string }
  >({ kind: "idle" });

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    setLoading(true);
    setStatus({ kind: "idle" });

    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          subject,
          message,
          company, // honeypot
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.success) {
        throw new Error(
          data.error ||
            "Nie udało się wysłać wiadomości. Spróbuj ponownie za chwilę."
        );
      }

      setStatus({ kind: "success" });
      setName("");
      setEmail("");
      setSubject(CONTACT_SUBJECTS[0]);
      setMessage("");
      setCompany("");
    } catch (err) {
      setStatus({
        kind: "error",
        message:
          err instanceof Error
            ? err.message
            : "Nieoczekiwany błąd. Spróbuj ponownie za chwilę.",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="rounded-xl border border-neutral-200 bg-white p-8"
    >
      <h2 className="text-2xl text-brand-dark mb-6">Napisz do nas</h2>

      {/* Region statusu — aria-live polite, żeby czytniki ekranu ogłaszały zmianę */}
      <div
        aria-live="polite"
        aria-atomic="true"
        className={status.kind === "idle" ? "" : "mb-5"}
      >
        {status.kind === "success" && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-lg border border-green-200 bg-green-50 p-3"
          >
            <CheckCircle2
              size={16}
              className="text-green-600 mt-0.5 flex-shrink-0"
              aria-hidden="true"
            />
            <div className="text-xs text-green-800 leading-relaxed">
              Dziękujemy — Twoja wiadomość została wysłana. Skontaktujemy się
              z Tobą najszybciej, jak to możliwe.
            </div>
          </div>
        )}
        {status.kind === "error" && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3"
          >
            <AlertCircle
              size={16}
              className="text-red-500 mt-0.5 flex-shrink-0"
              aria-hidden="true"
            />
            <div className="text-xs text-red-700 leading-relaxed">
              {status.message}
            </div>
          </div>
        )}
      </div>

      <div className="space-y-5">
        <div>
          <label
            htmlFor="contact-name"
            className="block text-xs font-semibold uppercase tracking-wider text-neutral-400 mb-1.5"
          >
            Imię i nazwisko
          </label>
          <input
            type="text"
            id="contact-name"
            name="name"
            required
            minLength={2}
            maxLength={120}
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-lg border border-neutral-200 px-4 py-3 text-sm text-neutral-700 outline-none transition-colors focus:border-brand-warm"
          />
        </div>

        <div>
          <label
            htmlFor="contact-email"
            className="block text-xs font-semibold uppercase tracking-wider text-neutral-400 mb-1.5"
          >
            Email
          </label>
          <input
            type="email"
            id="contact-email"
            name="email"
            required
            maxLength={200}
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-lg border border-neutral-200 px-4 py-3 text-sm text-neutral-700 outline-none transition-colors focus:border-brand-warm"
          />
        </div>

        <div>
          <label
            htmlFor="contact-subject"
            className="block text-xs font-semibold uppercase tracking-wider text-neutral-400 mb-1.5"
          >
            Temat
          </label>
          <select
            id="contact-subject"
            name="subject"
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value as ContactSubject)}
            className="w-full rounded-lg border border-neutral-200 px-4 py-3 text-sm text-neutral-700 outline-none transition-colors focus:border-brand-warm"
          >
            {CONTACT_SUBJECTS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="contact-message"
            className="block text-xs font-semibold uppercase tracking-wider text-neutral-400 mb-1.5"
          >
            Wiadomość
          </label>
          <textarea
            id="contact-message"
            name="message"
            rows={5}
            required
            minLength={10}
            maxLength={5000}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full rounded-lg border border-neutral-200 px-4 py-3 text-sm text-neutral-700 outline-none transition-colors focus:border-brand-warm resize-none"
          />
          <p className="mt-1 text-[11px] text-neutral-400">
            {message.length}/5000 znaków
          </p>
        </div>

        {/* Honeypot — ukryte przed ludźmi, widoczne dla botów które
            wypełniają wszystkie inputy podane w HTML. NIE dodawaj
            `type="hidden"` — boty pomijają takie pola. Zamiast tego
            chowamy CSS-em + aria-hidden + tabIndex=-1. */}
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            left: "-10000px",
            top: "auto",
            width: "1px",
            height: "1px",
            overflow: "hidden",
          }}
        >
          <label htmlFor="contact-company">
            Nazwa firmy (pozostaw puste)
          </label>
          <input
            type="text"
            id="contact-company"
            name="company"
            tabIndex={-1}
            autoComplete="off"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className={`w-full rounded-lg py-3.5 text-sm font-medium text-white transition-all flex items-center justify-center gap-2 ${
            loading
              ? "bg-neutral-400 cursor-not-allowed"
              : "bg-brand-dark hover:bg-neutral-700"
          }`}
        >
          {loading && (
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
          )}
          {loading ? "Wysyłanie…" : "Wyślij wiadomość"}
        </button>
      </div>
    </form>
  );
}
