/**
 * Brand context — pamięta wybrany przez admina portal w cookie.
 *
 * Wzorzec "context-first navigation" (analogicznie do Stripe Dashboard
 * account picker, GitHub organization switcher). Po wybraniu brandu w
 * portal selectorze (`src/app/page.tsx`), cookie `cockpit_active_brand`
 * trzyma referencję 30 dni — kolejne logowania od razu lądują w
 * `/[brand]/dashboard` zamiast pytać o portal.
 *
 * Cookie jest HTTPOnly + Secure + SameSite=Lax — taki sam profil jak
 * sesja admina (`admin_token`), spójność policy ciastek.
 *
 * Cookie NIE jest sekretem (zawiera tylko brand key typu "chillin" /
 * "pietryna" — nie credentials), ale i tak HTTPOnly żeby Cookie nie
 * można manipulować z JS i symulować przełączania bez serwera.
 */

import { cookies } from "next/headers";
import { getBrandByKey, getBrands, type Brand } from "@/lib/brands";

const ACTIVE_BRAND_COOKIE = "cockpit_active_brand";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 dni

/**
 * Zwraca aktywny brand (z cookie) lub null jeśli admin nie wybrał jeszcze
 * żadnego (świeży login lub explicit "Zmień portal").
 *
 * NIE rzuca błędu gdy brand z cookie nie istnieje już w configu — zwraca
 * null. Wywołujący odpowiada za redirect na portal selector.
 */
export async function getActiveBrand(): Promise<Brand | null> {
  const c = await cookies();
  const key = c.get(ACTIVE_BRAND_COOKIE)?.value;
  if (!key) return null;
  return getBrandByKey(key);
}

/**
 * Ustawia aktywny brand. Wywoływane przez `/api/portal/select` po kliku
 * w kafelek portal selectora. Walidacja przeciwko getBrands() po stronie
 * caller'a — tu zakładamy że key jest zaufany.
 */
export async function setActiveBrand(key: string): Promise<void> {
  const c = await cookies();
  c.set(ACTIVE_BRAND_COOKIE, key, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: COOKIE_MAX_AGE,
  });
}

/**
 * Kasuje cookie aktywnego brandu. Wywoływane przez `/api/portal/clear`
 * gdy admin kliknie "Zmień portal" w headerze — wraca do portal selectora.
 */
export async function clearActiveBrand(): Promise<void> {
  const c = await cookies();
  c.set(ACTIVE_BRAND_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

/**
 * Sprawdza czy podany brand key istnieje w aktualnej konfiguracji.
 * Używane w `[brand]/layout.tsx` do walidacji URL params — jeśli admin
 * wpisze `/jakis-niesistniejacy-brand/klienci`, layout robi redirect na `/`.
 */
export function isValidBrandKey(key: string): boolean {
  return getBrands().some((b) => b.key === key);
}
