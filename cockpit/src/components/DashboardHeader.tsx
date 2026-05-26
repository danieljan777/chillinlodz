"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  LogOut,
  Building2,
  Hotel,
  ChevronDown,
  ArrowRightLeft,
} from "lucide-react";
import type { Brand } from "@/lib/brands";

interface Props {
  email: string;
  activeBrand: Brand;
}

/**
 * Header dla stron pod `/[brand]/*` — pokazuje aktywny brand jako badge
 * oraz dropdown z opcjami: "Zmień portal" + "Wyloguj".
 *
 * Zmiana vs przed 47A.5:
 *   - PRZEDTEM: dropdown ze wszystkimi brandami obok logo (`brand switcher`).
 *     Brand jako wtórny koncept w nawigacji.
 *   - TERAZ: tylko aktywny brand jako badge z accent kolorem. "Zmień portal"
 *     pod dropdown w prawym górnym rogu (clear separation: edycja brandu
 *     to ŚWIADOMA akcja, nie przypadkowy click).
 *
 * Wzorzec UI: badge z ikoną brandu + nazwa + chevron dropdown. Inspiracja:
 * Stripe Dashboard account switcher (góra prawego rogu).
 */

const BRAND_ICONS: Record<string, React.ComponentType<{ size?: number }>> = {
  pietryna: Hotel,
  chillin: Building2,
};

function getBrandIcon(key: string) {
  return BRAND_ICONS[key] ?? Building2;
}

export function DashboardHeader({ email, activeBrand }: Props) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const BrandIcon = getBrandIcon(activeBrand.key);

  const handleSwitchPortal = async () => {
    setBusy(true);
    try {
      await fetch("/api/portal/clear", { method: "POST" });
      router.push("/");
      router.refresh();
    } finally {
      setBusy(false);
      setMenuOpen(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setBusy(false);
      setMenuOpen(false);
    }
  };

  return (
    <header className="border-b border-cockpit-200 bg-white">
      <div className="mx-auto max-w-7xl px-6 py-3 flex items-center justify-between">
        {/* Lewa strona — logo + aktywny brand badge */}
        <div className="flex items-center gap-4">
          <Link
            href={`/${activeBrand.key}/dashboard`}
            className="flex items-center gap-2 text-cockpit-900 hover:opacity-80 transition"
          >
            <div className="w-7 h-7 rounded-lg bg-accent text-white flex items-center justify-center text-xs font-bold">
              C
            </div>
            <span className="font-semibold tracking-tight">Cockpit</span>
          </Link>

          <span className="text-cockpit-300">/</span>

          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-accent/8 border border-accent/20">
            <BrandIcon size={14} />
            <span className="text-sm font-medium text-cockpit-900">
              {activeBrand.name}
            </span>
          </div>
        </div>

        {/* Prawa strona — user menu dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            disabled={busy}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm text-cockpit-700 hover:bg-cockpit-100 transition"
            aria-expanded={menuOpen}
            aria-haspopup="true"
          >
            <span className="hidden sm:inline text-xs text-cockpit-500">
              {email}
            </span>
            <ChevronDown
              size={14}
              className={`transition ${menuOpen ? "rotate-180" : ""}`}
            />
          </button>

          {menuOpen && (
            <>
              {/* Backdrop — kliknij poza menu żeby zamknąć */}
              <div
                className="fixed inset-0 z-10"
                onClick={() => setMenuOpen(false)}
                aria-hidden="true"
              />
              {/* Menu */}
              <div
                className="absolute right-0 top-full mt-1 w-56 rounded-xl border border-cockpit-200 bg-white shadow-lg z-20 overflow-hidden"
                role="menu"
              >
                <div className="px-3 py-2 border-b border-cockpit-100 sm:hidden">
                  <p className="text-xs text-cockpit-500 truncate">{email}</p>
                </div>
                <button
                  type="button"
                  onClick={handleSwitchPortal}
                  disabled={busy}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-cockpit-700 hover:bg-cockpit-50 transition text-left disabled:opacity-50"
                  role="menuitem"
                >
                  <ArrowRightLeft size={14} className="text-cockpit-400" />
                  Zmień portal
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={busy}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-cockpit-700 hover:bg-cockpit-50 transition text-left disabled:opacity-50 border-t border-cockpit-100"
                  role="menuitem"
                >
                  <LogOut size={14} className="text-cockpit-400" />
                  Wyloguj
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
