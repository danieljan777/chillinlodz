import { NextResponse } from "next/server";
import { getListings } from "../../../../lib/hostify";

/**
 * TYMCZASOWY endpoint diagnostyczny — listuje WSZYSTKIE unikalne amenities
 * z całej puli apartamentów + count ile apartamentów każde ma.
 *
 * Użycie: https://chillinlodz.pl/api/debug/all-amenities
 *
 * Po naprawieniu filtru rodzinnego można usunąć.
 *
 * Bezpieczeństwo: zwraca tylko nazwy amenities + countsy (nie ujawnia
 * szczegółów konkretnych apartamentów).
 */
export async function GET() {
  try {
    const apartments = await getListings();

    // Zbuduj mapę: amenity → liczba apartamentów które mają ten amenity
    const counts = new Map<string, number>();
    for (const apt of apartments) {
      // Set żeby nie liczyć duplikatów w obrębie jednego apartamentu
      const unique = new Set(apt.amenities);
      for (const a of unique) {
        counts.set(a, (counts.get(a) ?? 0) + 1);
      }
    }

    // Posortuj malejąco po count, potem alfabetycznie
    const sorted = Array.from(counts.entries())
      .sort((a, b) => {
        if (b[1] !== a[1]) return b[1] - a[1];
        return a[0].localeCompare(b[0], "pl");
      })
      .map(([amenity, count]) => ({ amenity, count }));

    // Filtr "Dla rodzin" testowy — które amenity by je łapały
    const familyKeywords = [
      "rodzin",
      "dziec",
      "łóżeczk",
      "krzesełk",
      "kid",
      "child",
      "family",
      "crib",
      "playground",
      "zabaw",
    ];
    const matchingFamily = sorted.filter(({ amenity }) => {
      const lower = amenity.toLowerCase();
      return familyKeywords.some((k) => lower.includes(k));
    });

    return NextResponse.json({
      totalApartments: apartments.length,
      uniqueAmenities: sorted.length,
      allAmenities: sorted,
      familyFilterMatches: matchingFamily,
      familyFilterMatchCount: matchingFamily.length,
    });
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message },
      { status: 500 }
    );
  }
}
