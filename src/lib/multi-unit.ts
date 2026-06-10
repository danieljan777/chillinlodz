/**
 * Multi-Unit (Hostify) — konfiguracja grup identycznych apartamentów.
 *
 * Publicznie pokazujemy TYLKO leadera grupy (docelowo z licznikiem wolnych
 * jednostek); pozostałe jednostki są ukryte z listy / mapy / wyszukiwarki.
 *
 * Dostępność liczymy PO NASZEJ stronie (api-rms nie ma natywnego available_units
 * — zweryfikowane 2026-06-10): skan kalendarzy jednostek grupy przez
 * `isAvailable`, licznik = ile jednostek wolnych w danym zakresie dat.
 *
 * Moduł CZYSTY (stałe + funkcje, zero importów server-only) — importują go
 * server (hostify.ts) i klient (selektor ilości w BookingWidget).
 *
 * FLAGA: MULTI_UNIT_ENABLED — gdy `true`, ukrywamy nie-leaderowe jednostki +
 * listingi „offline". Gdy `false`, moduł nic nie zmienia.
 */

export const MULTI_UNIT_ENABLED = true;

export interface MultiUnitGroup {
  /** Wewnętrzny identyfikator grupy (nasz). */
  id: string;
  /** Nazwa grupy (z panelu Hostify). */
  name: string;
  /** ID grupy w panelu Hostify (referencyjnie; np. 70029049). */
  hostifyGroupId?: string;
  /** Hostify Listing ID leadera — JEDYNY widoczny publicznie. */
  leadingId: string;
  /** Hostify Listing IDs pozostałych jednostek grupy (bookowalne, ukryte). */
  unitIds: string[];
}

/**
 * Grupy multi-unit chillinlodz.pl (stan panelu Hostify 2026-06-10).
 *
 * Mapowanie nick→id: 205D3=700069029, 223D5=700069031, 214D4=700069034,
 * 157C4=700069025, 166C5=700069027, 156C4=700069036, 204D3=700069038,
 * P103A=700052613, P103B=700052615.
 */
export const MULTI_UNIT_GROUPS: MultiUnitGroup[] = [
  {
    id: "diasfera",
    name: "Diasfera",
    hostifyGroupId: "70029049",
    leadingId: "700069029", // Diasfera 205D3 (LEAD w Hostify)
    unitIds: ["700069031", "700069034"], // 223D5, 214D4
  },
  {
    id: "pietryna",
    name: "Pietryna",
    hostifyGroupId: "70029050",
    leadingId: "700052613", // Pietryna 103A (LEAD)
    unitIds: ["700052615"], // Pietryna 103B
  },
];

/**
 * Listingi do UKRYCIA, choć nie są (jeszcze) bookowalnymi członkami grupy.
 * Diasfera: 4 identyczne studia nie dodane jeszcze do grupy w Hostify —
 * zostają „offline" (ukryte) do czasu dodania (decyzja Daniela 2026-06-10).
 */
export const OFFLINE_HIDDEN_IDS: string[] = [
  "700069025", // Diasfera 157C4
  "700069027", // Diasfera 166C5
  "700069036", // Diasfera 156C4
  "700069038", // Diasfera 204D3
];

/** Wszystkie ID jednostek grupy WŁĄCZNIE z leaderem (do skanu kalendarzy). */
export function groupBookableIds(g: MultiUnitGroup): string[] {
  return [g.leadingId, ...g.unitIds];
}

/** Grupa, do której należy listing (jako leader lub jednostka) — albo undefined. */
export function findGroupByListingId(id: string): MultiUnitGroup | undefined {
  return MULTI_UNIT_GROUPS.find(
    (g) => g.leadingId === id || g.unitIds.includes(id),
  );
}

/** Grupa, której leaderem jest dany listing — albo undefined. */
export function findGroupByLeadingId(id: string): MultiUnitGroup | undefined {
  return MULTI_UNIT_GROUPS.find((g) => g.leadingId === id);
}

/**
 * Efektywna maksymalna liczba gości do WYSZUKIWARKI / FILTRÓW.
 * Dla leadera grupy = liczba jednostek × pojemność jednostki (gość może
 * zarezerwować kilka identycznych studiów — np. 7 osób = 2 studia po 4).
 * Dla zwykłego apartamentu = jego pojemność. Czyste (config), bez sieci.
 * Gdy flaga wyłączona — zawsze pojemność pojedyncza (zero zmian).
 */
export function effectiveMaxGuests(
  listingId: string,
  perUnitMaxGuests: number,
): number {
  if (!MULTI_UNIT_ENABLED) return perUnitMaxGuests;
  const g = findGroupByLeadingId(listingId);
  if (!g) return perUnitMaxGuests;
  return groupBookableIds(g).length * perUnitMaxGuests;
}

/**
 * Polska odmiana słowa „studio" wg liczby: 1 → studio, 2-4 → studia, 5+ → studii.
 * (preferencja Daniela 2026-06-10 — w UI używamy „studio/studia/studii",
 * nigdy „jednostka/jednostki/jednostek").
 */
export function studioLabel(n: number): string {
  return n === 1 ? "studio" : n < 5 ? "studia" : "studii";
}

/**
 * Zbiór ID do UKRYCIA z listy / mapy / wyszukiwarki:
 *   - unitIds wszystkich grup (nie-leaderowe jednostki),
 *   - listingi „offline".
 * Gdy flaga wyłączona → pusty zbiór (zero zmian na stronie).
 */
export function hiddenUnitIds(): Set<string> {
  if (!MULTI_UNIT_ENABLED) return new Set();
  const ids = new Set<string>(OFFLINE_HIDDEN_IDS);
  for (const g of MULTI_UNIT_GROUPS) {
    for (const u of g.unitIds) ids.add(u);
  }
  return ids;
}

// ─── Model „sterują goście" ────────────────────────────────────────
// Gość podaje liczbę osób; system dobiera tyle jednostek, by wszyscy
// zmieścili się przy ≤ `capacity` osób na jednostkę (decyzja Daniela
// 2026-06-10). Cena = liczba jednostek × (nocleg + sprzątanie).

/**
 * Ile jednostek potrzeba, by zmieścić `guests` osób przy pojemności
 * `capacity`/jednostkę. Min. 1. Przykład: 5 osób, cap 2 → 3 (2+2+1).
 */
export function unitsForGuests(guests: number, capacity: number): number {
  if (capacity <= 0) return 1;
  return Math.max(1, Math.ceil(guests / capacity));
}

/**
 * Rozdziel `guests` osób na `quantity` jednostek (wypełniaj do `capacity`,
 * ostatnia dostaje resztę). Każda jednostka ma ≥1 gościa. Zwraca tablicę
 * długości `quantity`. Przykład: guests=5, quantity=3, cap=2 → [2,2,1].
 */
export function distributeGuests(
  guests: number,
  quantity: number,
  capacity: number,
): number[] {
  // Precondycja: quantity = unitsForGuests(guests, capacity). Wtedy prosty
  // greedy „wypełniaj do capacity" zawsze daje sumę = guests i każdą jednostkę
  // ≥ 1 (matematycznie gwarantowane przy quantity = ceil(guests/cap)).
  const out: number[] = [];
  let remaining = guests;
  for (let i = 0; i < quantity; i++) {
    const take = Math.min(capacity, remaining);
    out.push(take);
    remaining -= take;
  }
  return out;
}
