"use client";

import { useState } from "react";
import { Share2, Check, Copy } from "lucide-react";

interface Props {
  title: string;
  text?: string;
}

/**
 * Przycisk udostępniania strony apartamentu.
 *
 * Priorytet:
 *   1. navigator.share()  — natywny arkusz (działa na mobile + Safari desktop)
 *   2. navigator.clipboard — kopiuje URL (desktop Chrome/Firefox)
 *   3. Fallback prompt     — otwiera window.prompt z URL-em do skopiowania
 */
export function ShareButton({ title, text }: Props) {
  const [state, setState] = useState<"idle" | "shared" | "copied" | "error">("idle");

  async function handleShare() {
    const url = window.location.href;
    const shareText = text ?? title;

    // 1. Web Share API (mobile, Safari)
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title, text: shareText, url });
        setState("shared");
        setTimeout(() => setState("idle"), 2000);
        return;
      } catch (e) {
        // Użytkownik anulował — nie pokazuj błędu
        if ((e as Error)?.name === "AbortError") return;
        // Inne błędy → spróbuj clipboard
      }
    }

    // 2. Clipboard API
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(url);
        setState("copied");
        setTimeout(() => setState("idle"), 2500);
        return;
      } catch {
        // Clipboard zablokowany (np. brak focus, HTTP) → prompt
      }
    }

    // 3. Ostateczny fallback — systemowy prompt
    window.prompt("Skopiuj link:", url);
  }

  const isConfirmed = state === "shared" || state === "copied";
  const label =
    state === "shared"
      ? "Udostępniono!"
      : state === "copied"
        ? "Skopiowano!"
        : "Udostępnij";

  return (
    <button
      type="button"
      onClick={handleShare}
      aria-label={label}
      title={label}
      className={`relative rounded-full border p-2.5 transition-colors duration-200 ${
        isConfirmed
          ? "border-green-300 text-green-600 bg-green-50"
          : "border-neutral-200 text-neutral-500 hover:text-brand-dark hover:border-brand-dark"
      }`}
    >
      {isConfirmed ? (
        <Check size={18} />
      ) : state === "error" ? (
        <Copy size={18} />
      ) : (
        <Share2 size={18} />
      )}
      {isConfirmed && (
        <span className="absolute -bottom-8 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md bg-neutral-800 px-2 py-1 text-[11px] text-white shadow-md">
          {label}
        </span>
      )}
    </button>
  );
}
