import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/auth";
import { getActiveBrand } from "@/lib/brand-context";
import { getBrands } from "@/lib/brands";
import { PortalSelector } from "@/components/PortalSelector";

/**
 * Root strona cockpit'a — bramka portal selectora.
 *
 * Logika decyzyjna:
 *   1. Brak admin session → redirect /login
 *   2. Admin zalogowany + ma cookie `cockpit_active_brand` (wskazujące
 *      istniejący w configu brand) → redirect /[brand]/dashboard
 *   3. Admin zalogowany + brak cookie (świeży login lub "Zmień portal")
 *      → render PortalSelector z dostępnymi brandami
 *
 * Cookie odpowiada za "remember last choice" przez 30 dni (UX). Jeśli
 * brand z cookie został w międzyczasie usunięty z `.env.local` (rzadkie),
 * `getActiveBrand()` zwraca null → padamy na portal selector.
 *
 * Strona jest Server Component — wszystkie sprawdzenia (auth + cookie +
 * brand config) wykonują się przed renderowaniem, klient nigdy nie widzi
 * "flash of unstyled content" ani "loading shrugs".
 */
export default async function RootPage() {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/login");

  // Jeśli admin ma zapamiętany brand i wciąż istnieje — od razu dashboard.
  const activeBrand = await getActiveBrand();
  if (activeBrand) {
    redirect(`/${activeBrand.key}/dashboard`);
  }

  // Świeży login (lub "Zmień portal") — pokaż portal selector.
  const brands = getBrands();
  return <PortalSelector brands={brands} adminEmail={admin} />;
}
