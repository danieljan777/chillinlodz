"use client";

import { useState } from "react";
import { CookiePreferencesModal } from "../components/CookiePreferencesModal";

interface Props {
  className?: string;
  children?: React.ReactNode;
}

/**
 * Klikalny link "Ustawienia cookies" — używany w footerze.
 *
 * RODO requirement: gość musi mieć możliwość zmiany decyzji cookie
 * w każdym momencie, nie tylko przy pierwszym wejściu. Stąd link
 * w footerze stale dostępny.
 *
 * Komponent client-side bo otwiera modal przez useState. Można go
 * importować z server-component'ów (Next.js obsługuje boundary).
 */
export function CookieSettingsLink({ className, children }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={className}
      >
        {children || "Ustawienia cookies"}
      </button>
      {open && (
        <CookiePreferencesModal
          onClose={() => setOpen(false)}
          onSaved={() => setOpen(false)}
        />
      )}
    </>
  );
}
