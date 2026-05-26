"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { User, LogOut, Calendar, Ticket, ChevronDown } from "lucide-react";
import type { PublicUser } from "../lib/db";

interface UserMenuProps {
  /** Aktualnie zalogowany użytkownik (null gdy gość). */
  user: PublicUser | null;
}

/**
 * Header dropdown.
 *
 * Niezalogowany gość: dwa linki "Zaloguj" / "Zarejestruj".
 * Zalogowany: avatar z inicjałem + dropdown z linkami do panelu i wyloguj.
 *
 * Komponent klienta — zachowuje stan otwarcia dropdownu i wywołuje
 * /api/auth/logout. UserData wstrzyknięte z Server Component (Header)
 * żeby uniknąć "flash of logged-out state" w SSR.
 */
export function UserMenu({ user }: UserMenuProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Click outside zamyka dropdown.
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setOpen(false);
    router.push("/");
    router.refresh();
  };

  if (!user) {
    return (
      <div className="hidden md:flex items-center gap-3">
        <Link
          href="/login"
          className="text-sm font-medium text-neutral-600 hover:text-brand-dark transition-colors"
        >
          Zaloguj
        </Link>
        <Link
          href="/rejestracja"
          className="rounded-sm border border-brand-dark px-4 py-2 text-sm font-medium text-brand-dark hover:bg-brand-dark hover:text-white transition-all"
        >
          Załóż konto -5%
        </Link>
      </div>
    );
  }

  const initial = (user.firstName[0] || user.email[0] || "?").toUpperCase();

  return (
    <div className="relative hidden md:block" ref={ref}>
      <button
        onClick={() => setOpen((s) => !s)}
        className="flex items-center gap-2 rounded-full border border-neutral-200 px-3 py-1.5 hover:border-neutral-400 transition-colors"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <div className="w-7 h-7 rounded-full bg-brand-warm text-white flex items-center justify-center text-xs font-semibold">
          {initial}
        </div>
        <span className="text-sm font-medium text-neutral-800 max-w-[120px] truncate">
          {user.firstName}
        </span>
        <ChevronDown size={14} className="text-neutral-500" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-2 w-56 rounded-xl bg-white shadow-xl border border-neutral-200 overflow-hidden z-50"
        >
          <div className="px-4 py-3 border-b border-neutral-100 bg-neutral-50">
            <p className="text-sm font-medium text-neutral-900 truncate">
              {user.firstName} {user.lastName}
            </p>
            <p className="text-xs text-neutral-500 truncate">{user.email}</p>
          </div>
          <MenuLink href="/konto" icon={<User size={15} />} onClick={() => setOpen(false)}>
            Moje konto
          </MenuLink>
          <MenuLink
            href="/konto/rezerwacje"
            icon={<Calendar size={15} />}
            onClick={() => setOpen(false)}
          >
            Moje rezerwacje
          </MenuLink>
          <MenuLink
            href="/konto/vouchers"
            icon={<Ticket size={15} />}
            onClick={() => setOpen(false)}
          >
            Moje vouchery
          </MenuLink>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-neutral-700 hover:bg-neutral-50 border-t border-neutral-100"
          >
            <LogOut size={15} className="text-neutral-400" />
            Wyloguj się
          </button>
        </div>
      )}
    </div>
  );
}

function MenuLink({
  href,
  icon,
  children,
  onClick,
}: {
  href: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className="flex items-center gap-2 px-4 py-2.5 text-sm text-neutral-700 hover:bg-neutral-50 transition-colors"
    >
      <span className="text-neutral-400">{icon}</span>
      {children}
    </Link>
  );
}
