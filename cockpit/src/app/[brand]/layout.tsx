import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/auth";
import { getBrandByKey } from "@/lib/brands";
import { setActiveBrand } from "@/lib/brand-context";

/**
 * Layout dla wszystkich stron pod `/[brand]/*` — single source of truth dla:
 *
 *   1. **Auth gate** — bez admin session redirect /login (działa dla
 *      wszystkich podstron danego brandu naraz, nie trzeba powtarzać
 *      w każdym page.tsx).
 *
 *   2. **Walidacja brandu** — jeśli `params.brand` nie istnieje w
 *      konfiguracji (`.env.local` BRAND_*_NAME), redirect / (portal selector).
 *      Zabezpiecza przed wpisaniem `/jakis-fake-brand/klienci`.
 *
 *   3. **Synchronizacja cookie** — gdy admin nawiguje bezpośrednio do
 *      `/chillin/klienci` (z bookmarka albo linka), aktualizujemy cookie
 *      `cockpit_active_brand` żeby "remember last choice" zgadzało się
 *      z aktualnym kontekstem URL. Niewielki side-effect ale spójność UX.
 *
 * Konwencja Next.js 15: `params` to `Promise` w App Router (async).
 *
 * NIE renderujemy tu nic — opakowujemy children w `<>` żeby zachować
 * elastyczność per-page layoutów (header w klienci, header w faktury itp.).
 * Jeśli pojawi się shared UI (np. sidebar) — dodać tu.
 */

interface BrandLayoutProps {
  children: React.ReactNode;
  params: Promise<{ brand: string }>;
}

export default async function BrandLayout({
  children,
  params,
}: BrandLayoutProps) {
  // ── 1. Auth gate ────────────────────────────────────────────────
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/login");

  // ── 2. Walidacja brandu z URL ──────────────────────────────────
  const { brand: brandKey } = await params;
  const brand = getBrandByKey(brandKey);
  if (!brand) {
    // Brand z URL nie istnieje w configu — wracamy do portal selectora.
    // Może być: literówka w URL, usunięty brand z `.env.local`,
    // albo próba enumeracji brand'ów przez attakera.
    redirect("/");
  }

  // ── 3. Sync cookie z URL ────────────────────────────────────────
  // Admin nawigował bezpośrednio do /chillin/klienci — odśwież cookie,
  // żeby kolejne logowanie wróciło na chillin nie pietryna.
  await setActiveBrand(brandKey);

  return <>{children}</>;
}
