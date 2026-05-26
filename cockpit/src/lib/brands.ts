/**
 * Multi-brand configuration.
 *
 * Każda marka jest deklarowana w .env.local jako trzy zmienne:
 *   BRAND_<KEY>_NAME          — nazwa wyświetlana
 *   BRAND_<KEY>_HOSTIFY_KEY   — API key dla Hostify (per brand)
 *   BRAND_<KEY>_SITE_URL      — URL public strony (do linków SMS)
 *
 * Jeśli `HOSTIFY_KEY` jest pusty lub brakuje, marka NIE pojawia się w
 * panelu — bezpieczne, bo unikniemy próby fetcha z pustym kluczem.
 */

export interface Brand {
  key: string;        // np. "chillin"
  name: string;       // np. "Chill In Łódź"
  hostifyKey: string;
  siteUrl: string;
}

export function getBrands(): Brand[] {
  // Kandydaci — dodaj tu kolejne marki gdy będziesz mieć więcej.
  const candidates: Array<Pick<Brand, "key">> = [
    { key: "chillin" },
    { key: "pietryna" },
  ];

  return candidates
    .map((c) => {
      const upperKey = c.key.toUpperCase();
      const name = process.env[`BRAND_${upperKey}_NAME`];
      const hostifyKey = process.env[`BRAND_${upperKey}_HOSTIFY_KEY`];
      const siteUrl = process.env[`BRAND_${upperKey}_SITE_URL`];
      if (!name || !hostifyKey) return null;
      return {
        key: c.key,
        name,
        hostifyKey,
        siteUrl: siteUrl || "",
      } satisfies Brand;
    })
    .filter((b): b is Brand => b !== null);
}

export function getBrandByKey(key: string): Brand | null {
  return getBrands().find((b) => b.key === key) ?? null;
}

export function getDefaultBrand(): Brand | null {
  const brands = getBrands();
  return brands[0] ?? null;
}
