"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { X, Tag, Loader2, CheckCircle2, AlertCircle } from "lucide-react";

interface Props {
  apartmentName: string;
  apartmentSlug: string;
  isOpen: boolean;
  onClose: () => void;
}

interface FormData {
  checkin: string;
  checkout: string;
  guests: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  proposedPrice: string;
  message: string;
  privacyAccepted: boolean;
}

const EMPTY_FORM: FormData = {
  checkin: "",
  checkout: "",
  guests: "2",
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  proposedPrice: "",
  message: "",
  privacyAccepted: false,
};

type Status = "idle" | "sending" | "success" | "error";

export function OfferRequestModal({
  apartmentName,
  apartmentSlug,
  isOpen,
  onClose,
}: Props) {
  const [form, setForm] = useState<FormData>(EMPTY_FORM);
  const [status, setStatus] = useState<Status>("idle");
  const [errorMsg, setErrorMsg] = useState<string>("");
  const firstInputRef = useRef<HTMLInputElement>(null);

  // Focus trap — pierwszy input po otwarciu
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => firstInputRef.current?.focus(), 50);
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  // Zamknięcie Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  function set<K extends keyof FormData>(key: K, value: FormData[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus("sending");
    setErrorMsg("");

    try {
      const res = await fetch("/api/offer-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apartmentName,
          apartmentSlug,
          ...form,
          guests: Number(form.guests) || 2,
          proposedPrice: form.proposedPrice.trim() || null,
        }),
      });

      const data = (await res.json()) as { error?: string };

      if (!res.ok) {
        setErrorMsg(data.error || "Wystąpił błąd. Spróbuj ponownie.");
        setStatus("error");
        return;
      }

      setStatus("success");
    } catch {
      setErrorMsg("Błąd połączenia. Sprawdź internet i spróbuj ponownie.");
      setStatus("error");
    }
  }

  function handleClose() {
    if (status === "sending") return;
    onClose();
    // Reset po animacji zamknięcia
    setTimeout(() => {
      setForm(EMPTY_FORM);
      setStatus("idle");
      setErrorMsg("");
    }, 300);
  }

  if (!isOpen) return null;

  // Minimalna data check-in = dzisiaj
  const today = new Date().toISOString().split("T")[0]!;
  // Minimalna data checkout = dzień po check-in
  const minCheckout = form.checkin
    ? (() => {
        const d = new Date(form.checkin);
        d.setDate(d.getDate() + 1);
        return d.toISOString().split("T")[0]!;
      })()
    : today;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="offer-modal-title"
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={handleClose}
        aria-hidden="true"
      />

      {/* Panel */}
      <div className="relative z-10 w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-neutral-100 bg-white px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Tag size={18} className="text-brand-warm" />
            <div>
              <h2
                id="offer-modal-title"
                className="text-base font-semibold text-brand-dark leading-tight"
              >
                Zapytaj o ofertę indywidualną
              </h2>
              <p className="text-xs text-neutral-400 mt-0.5">{apartmentName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={status === "sending"}
            aria-label="Zamknij"
            className="rounded-full p-1.5 text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div className="px-6 py-5">
          {status === "success" ? (
            <div className="flex flex-col items-center text-center py-8 gap-4">
              <CheckCircle2 size={48} className="text-green-500" />
              <div>
                <p className="text-lg font-semibold text-brand-dark">
                  Zapytanie wysłane!
                </p>
                <p className="text-sm text-neutral-500 mt-1">
                  Odpowiemy na adres <strong>{form.email}</strong> najszybciej jak
                  to możliwe — zazwyczaj w ciągu kilku godzin.
                </p>
              </div>
              <button
                type="button"
                onClick={handleClose}
                className="mt-2 rounded-full border border-neutral-200 px-6 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50 transition-colors"
              >
                Zamknij
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              <p className="text-sm text-neutral-500">
                Wypełnij formularz, a my przygotujemy dla Ciebie spersonalizowaną
                ofertę z indywidualną ceną. Nie zobowiązujesz się do niczego.
              </p>

              {/* Daty */}
              <fieldset>
                <legend className="text-xs font-semibold text-neutral-500 uppercase tracking-wide mb-2">
                  Termin
                </legend>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="block text-xs text-neutral-500 mb-1">
                      Przyjazd <span className="text-red-400">*</span>
                    </span>
                    <input
                      ref={firstInputRef}
                      type="date"
                      required
                      min={today}
                      value={form.checkin}
                      onChange={(e) => {
                        set("checkin", e.target.value);
                        // Reset checkout jeśli wcześniejszy niż nowy checkin
                        if (form.checkout && e.target.value >= form.checkout) {
                          set("checkout", "");
                        }
                      }}
                      className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-brand-dark focus:border-brand-warm focus:outline-none focus:ring-2 focus:ring-brand-warm/20"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-xs text-neutral-500 mb-1">
                      Wyjazd <span className="text-red-400">*</span>
                    </span>
                    <input
                      type="date"
                      required
                      min={minCheckout}
                      value={form.checkout}
                      onChange={(e) => set("checkout", e.target.value)}
                      className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-brand-dark focus:border-brand-warm focus:outline-none focus:ring-2 focus:ring-brand-warm/20"
                    />
                  </label>
                </div>
              </fieldset>

              {/* Liczba gości */}
              <label className="block">
                <span className="block text-xs font-semibold text-neutral-500 uppercase tracking-wide mb-1">
                  Liczba gości <span className="text-red-400">*</span>
                </span>
                <select
                  required
                  value={form.guests}
                  onChange={(e) => set("guests", e.target.value)}
                  className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-brand-dark focus:border-brand-warm focus:outline-none focus:ring-2 focus:ring-brand-warm/20"
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? "gość" : n < 5 ? "gości" : "gości"}
                    </option>
                  ))}
                </select>
              </label>

              {/* Dane kontaktowe */}
              <fieldset>
                <legend className="text-xs font-semibold text-neutral-500 uppercase tracking-wide mb-2">
                  Twoje dane
                </legend>
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className="block text-xs text-neutral-500 mb-1">
                        Imię <span className="text-red-400">*</span>
                      </span>
                      <input
                        type="text"
                        required
                        autoComplete="given-name"
                        value={form.firstName}
                        onChange={(e) => set("firstName", e.target.value)}
                        placeholder="Anna"
                        className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-brand-dark placeholder:text-neutral-300 focus:border-brand-warm focus:outline-none focus:ring-2 focus:ring-brand-warm/20"
                      />
                    </label>
                    <label className="block">
                      <span className="block text-xs text-neutral-500 mb-1">
                        Nazwisko <span className="text-red-400">*</span>
                      </span>
                      <input
                        type="text"
                        required
                        autoComplete="family-name"
                        value={form.lastName}
                        onChange={(e) => set("lastName", e.target.value)}
                        placeholder="Kowalska"
                        className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-brand-dark placeholder:text-neutral-300 focus:border-brand-warm focus:outline-none focus:ring-2 focus:ring-brand-warm/20"
                      />
                    </label>
                  </div>
                  <label className="block">
                    <span className="block text-xs text-neutral-500 mb-1">
                      Adres e-mail <span className="text-red-400">*</span>
                    </span>
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={form.email}
                      onChange={(e) => set("email", e.target.value)}
                      placeholder="anna@example.com"
                      className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-brand-dark placeholder:text-neutral-300 focus:border-brand-warm focus:outline-none focus:ring-2 focus:ring-brand-warm/20"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-xs text-neutral-500 mb-1">
                      Telefon <span className="text-neutral-300">(opcjonalnie)</span>
                    </span>
                    <input
                      type="tel"
                      autoComplete="tel"
                      value={form.phone}
                      onChange={(e) => set("phone", e.target.value)}
                      placeholder="+48 600 000 000"
                      className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-brand-dark placeholder:text-neutral-300 focus:border-brand-warm focus:outline-none focus:ring-2 focus:ring-brand-warm/20"
                    />
                  </label>
                </div>
              </fieldset>

              {/* Proponowana cena */}
              <label className="block">
                <span className="block text-xs font-semibold text-neutral-500 uppercase tracking-wide mb-1">
                  Proponowana cena{" "}
                  <span className="text-neutral-300 normal-case font-normal">
                    (opcjonalnie)
                  </span>
                </span>
                <p className="text-xs text-neutral-400 mb-1.5">
                  Możesz zaproponować swoją cenę — rozpatrzymy każdą ofertę.
                </p>
                <div className="relative">
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={form.proposedPrice}
                    onChange={(e) => set("proposedPrice", e.target.value)}
                    placeholder="np. 250"
                    className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 pr-16 text-sm text-brand-dark placeholder:text-neutral-300 focus:border-brand-warm focus:outline-none focus:ring-2 focus:ring-brand-warm/20"
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-neutral-400">
                    PLN / noc
                  </span>
                </div>
              </label>

              {/* Wiadomość */}
              <label className="block">
                <span className="block text-xs font-semibold text-neutral-500 uppercase tracking-wide mb-1">
                  Dodatkowe informacje{" "}
                  <span className="text-neutral-300 normal-case font-normal">
                    (opcjonalnie)
                  </span>
                </span>
                <textarea
                  rows={3}
                  value={form.message}
                  onChange={(e) => set("message", e.target.value)}
                  placeholder="Okazja specjalna, życzenia, pytania…"
                  className="w-full resize-none rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-brand-dark placeholder:text-neutral-300 focus:border-brand-warm focus:outline-none focus:ring-2 focus:ring-brand-warm/20"
                />
              </label>

              {/* Zgoda RODO */}
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  required
                  checked={form.privacyAccepted}
                  onChange={(e) => set("privacyAccepted", e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-neutral-300 accent-brand-warm"
                />
                <span className="text-xs text-neutral-500 leading-relaxed">
                  Wyrażam zgodę na przetwarzanie podanych danych osobowych przez
                  Chill In Łódź w celu przygotowania indywidualnej oferty
                  wynajmu apartamentu.{" "}
                  <a
                    href="/polityka-prywatnosci"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-brand-warm underline hover:text-brand-dark"
                  >
                    Polityka prywatności
                  </a>
                  .{" "}
                  <span className="text-red-400">*</span>
                </span>
              </label>

              {/* Error */}
              {status === "error" && (
                <div className="flex items-center gap-2 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                  <AlertCircle size={16} className="shrink-0 text-red-500" />
                  {errorMsg}
                </div>
              )}

              {/* Submit */}
              <button
                type="submit"
                disabled={status === "sending"}
                className="w-full rounded-full bg-brand-dark py-3 text-sm font-semibold text-white hover:bg-brand-warm transition-colors disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {status === "sending" ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    Wysyłanie…
                  </>
                ) : (
                  "Wyślij zapytanie"
                )}
              </button>

              <p className="text-center text-xs text-neutral-400">
                Odpowiadamy zazwyczaj w ciągu kilku godzin.
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Samodzielny przycisk z własnym stanem otwierania modala ──────

interface ButtonProps {
  apartmentName: string;
  apartmentSlug: string;
}

/**
 * Gotowy do użycia w Server Component — zawiera przycisk trigger
 * i modal w jednym kliencie. Nie wymaga zarządzania stanem z zewnątrz.
 */
export function OfferRequestModalButton({ apartmentName, apartmentSlug }: ButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const handleClose = useCallback(() => setIsOpen(false), []);

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label="Zapytaj o ofertę indywidualną"
        title="Zapytaj o ofertę indywidualną"
        className="rounded-full border border-neutral-200 p-2.5 text-neutral-500 hover:text-brand-warm hover:border-brand-warm transition-colors"
      >
        <Tag size={18} />
      </button>

      <OfferRequestModal
        apartmentName={apartmentName}
        apartmentSlug={apartmentSlug}
        isOpen={isOpen}
        onClose={handleClose}
      />
    </>
  );
}
