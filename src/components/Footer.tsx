import Link from "next/link";
import { Logo } from "../components/Logo";
import { CookieSettingsLink } from "../components/CookieSettingsLink";

export function Footer() {
  return (
    <footer className="border-t border-neutral-200 bg-neutral-50">
      <div className="mx-auto max-w-7xl px-6 py-16 lg:px-8">
        <div className="grid grid-cols-1 gap-12 md:grid-cols-4">
          {/* Brand */}
          <div className="md:col-span-1 text-brand-dark">
            <Logo className="h-14 w-auto mb-4" />
            <p className="text-sm text-neutral-500 leading-relaxed">
              Luksusowe apartamenty na wynajem krótkoterminowy w najlepszych
              lokalizacjach Łodzi.
            </p>
          </div>

          {/* Navigation */}
          <div>
            <h4 className="text-sm font-semibold uppercase tracking-wider text-neutral-800 mb-4 font-[var(--font-body)]">
              Nawigacja
            </h4>
            <ul className="space-y-3">
              <li>
                <Link
                  href="/apartamenty"
                  className="text-sm text-neutral-500 hover:text-brand-dark transition-colors"
                >
                  Apartamenty
                </Link>
              </li>
              <li>
                <Link
                  href="/o-nas"
                  className="text-sm text-neutral-500 hover:text-brand-dark transition-colors"
                >
                  O nas
                </Link>
              </li>
              <li>
                <Link
                  href="/kontakt"
                  className="text-sm text-neutral-500 hover:text-brand-dark transition-colors"
                >
                  Kontakt
                </Link>
              </li>
            </ul>
          </div>

          {/* Contact */}
          <div>
            <h4 className="text-sm font-semibold uppercase tracking-wider text-neutral-800 mb-4 font-[var(--font-body)]">
              Kontakt
            </h4>
            <ul className="space-y-3 text-sm text-neutral-500">
              <li>Chill In Łódź sp. z o.o.</li>
              <li>NIP: 727-289-52-10</li>
              <li>
                ul. Zygmunta Lorentza 4 lok. 19
                <br />
                91-083 Łódź
              </li>
              <li>
                <a href="tel:+48539997995" className="hover:text-brand-dark transition-colors">
                  +48 539 997 995
                </a>
              </li>
              <li>
                <a href="mailto:kontakt@chillinlodz.pl" className="hover:text-brand-dark transition-colors">
                  kontakt@chillinlodz.pl
                </a>
              </li>
            </ul>
          </div>

          {/* Legal */}
          <div>
            <h4 className="text-sm font-semibold uppercase tracking-wider text-neutral-800 mb-4 font-[var(--font-body)]">
              Informacje
            </h4>
            <ul className="space-y-3 text-sm text-neutral-500">
              <li>
                <Link href="/faq" className="hover:text-brand-dark transition-colors">
                  FAQ — Najczęstsze pytania
                </Link>
              </li>
              <li>
                <Link href="/polityka-prywatnosci" className="hover:text-brand-dark transition-colors">
                  Polityka prywatności
                </Link>
              </li>
              <li>
                <Link href="/regulamin" className="hover:text-brand-dark transition-colors">
                  Regulamin
                </Link>
              </li>
              <li>
                <CookieSettingsLink className="hover:text-brand-dark transition-colors text-left">
                  Ustawienia cookies
                </CookieSettingsLink>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="mt-12 border-t border-neutral-200 pt-8 flex flex-col md:flex-row justify-between items-center gap-4">
          <p className="text-xs text-neutral-400">
            &copy; {new Date().getFullYear()} Chill In Łódź sp. z o.o. Wszelkie
            prawa zastrzeżone.
          </p>
          <div className="flex gap-6">
            <a
              href="https://www.instagram.com/pietryna.apartments/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-neutral-400 hover:text-brand-warm transition-colors text-xs"
            >
              Instagram
            </a>
            <a
              href="https://www.facebook.com/pietryna.apartments"
              target="_blank"
              rel="noopener noreferrer"
              className="text-neutral-400 hover:text-brand-warm transition-colors text-xs"
            >
              Facebook
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
