"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu, X, Phone, User as UserIcon, LogOut, Calendar, Ticket } from "lucide-react";
import { useRouter } from "next/navigation";
import { UserMenu } from "../components/UserMenu";
import { Logo } from "../components/Logo";
import type { PublicUser } from "../lib/db";

const navigation = [
  { name: "Apartamenty", href: "/apartamenty" },
  { name: "O nas", href: "/o-nas" },
  { name: "Kontakt", href: "/kontakt" },
];

interface HeaderProps {
  user: PublicUser | null;
}

export function Header({ user }: HeaderProps) {
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setMobileMenuOpen(false);
    router.push("/");
    router.refresh();
  };

  return (
    <header className="fixed top-0 z-50 w-full bg-white/95 backdrop-blur-sm border-b border-neutral-200">
      <nav className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4 lg:px-8">
        {/* Logo */}
        <Link
          href="/"
          className="flex items-center gap-3 text-brand-dark"
          aria-label="Chill In Łódź — strona główna"
        >
          <Logo className="h-14 md:h-16 w-auto" />
        </Link>

        {/* Desktop Navigation */}
        <div className="hidden md:flex md:items-center md:gap-8">
          {navigation.map((item) => (
            <Link
              key={item.name}
              href={item.href}
              className="text-sm font-medium tracking-wide text-neutral-600 transition-colors hover:text-brand-dark"
            >
              {item.name}
            </Link>
          ))}
          <Link
            href="/apartamenty"
            className="rounded-sm bg-brand-dark px-5 py-2 text-sm font-medium text-white transition-all hover:bg-neutral-700"
          >
            Rezerwuj
          </Link>
          <UserMenu user={user} />
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          className="md:hidden rounded-sm p-2 text-neutral-600"
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          aria-label="Menu"
        >
          {mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
        </button>
      </nav>

      {/* Mobile menu */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-neutral-100 bg-white">
          <div className="px-6 py-6 space-y-4">
            {navigation.map((item) => (
              <Link
                key={item.name}
                href={item.href}
                className="block text-base font-medium text-neutral-700 hover:text-brand-dark"
                onClick={() => setMobileMenuOpen(false)}
              >
                {item.name}
              </Link>
            ))}
            <Link
              href="/apartamenty"
              className="mt-4 block rounded-sm bg-brand-dark px-6 py-3 text-center text-sm font-medium text-white"
              onClick={() => setMobileMenuOpen(false)}
            >
              Rezerwuj teraz
            </Link>

            {/* User section — separator + login lub user info */}
            <div className="border-t border-neutral-100 pt-4 mt-4 space-y-3">
              {user ? (
                <>
                  <p className="text-xs uppercase font-bold tracking-wider text-neutral-400">
                    {user.firstName} {user.lastName}
                  </p>
                  <Link
                    href="/konto"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center gap-2 text-base text-neutral-700"
                  >
                    <UserIcon size={18} className="text-neutral-400" />
                    Moje konto
                  </Link>
                  <Link
                    href="/konto/rezerwacje"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center gap-2 text-base text-neutral-700"
                  >
                    <Calendar size={18} className="text-neutral-400" />
                    Moje rezerwacje
                  </Link>
                  <Link
                    href="/konto/vouchers"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center gap-2 text-base text-neutral-700"
                  >
                    <Ticket size={18} className="text-neutral-400" />
                    Moje vouchery
                  </Link>
                  <button
                    onClick={handleLogout}
                    className="flex items-center gap-2 text-base text-neutral-700"
                  >
                    <LogOut size={18} className="text-neutral-400" />
                    Wyloguj się
                  </button>
                </>
              ) : (
                <>
                  <Link
                    href="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className="block text-base font-medium text-neutral-700"
                  >
                    Zaloguj się
                  </Link>
                  <Link
                    href="/rejestracja"
                    onClick={() => setMobileMenuOpen(false)}
                    className="block rounded-sm border border-brand-dark px-4 py-2.5 text-center text-sm font-medium text-brand-dark"
                  >
                    Załóż konto -5%
                  </Link>
                </>
              )}
            </div>

            <a
              href="tel:+48539997995"
              className="flex items-center gap-2 text-sm text-neutral-500 pt-3 border-t border-neutral-100"
            >
              <Phone size={16} />
              +48 539 997 995
            </a>
          </div>
        </div>
      )}
    </header>
  );
}
