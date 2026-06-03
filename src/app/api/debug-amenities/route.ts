import { NextResponse } from "next/server";

const HOSTIFY_API_KEY = process.env.HOSTIFY_API_KEY!;
const HOSTIFY_BASE = "https://api-rms.hostify.com";

export async function GET() {
  // Pobierz listę listingów
  const listRes = await fetch(
    `${HOSTIFY_BASE}/listings?per_page=100`,
    {
      headers: { Authorization: `Bearer ${HOSTIFY_API_KEY}` },
      cache: "no-store",
    }
  );
  const listData = await listRes.json();
  const listings = (listData.listings || []).slice(0, 5);

  const results = await Promise.all(
    listings.map(async (l: { id: number; name?: string; nickname?: string }) => {
      const detailRes = await fetch(
        `${HOSTIFY_BASE}/listings/${l.id}?include_related_objects=1`,
        {
          headers: { Authorization: `Bearer ${HOSTIFY_API_KEY}` },
          cache: "no-store",
        }
      );
      const detail = await detailRes.json();

      // Sprawdź WSZYSTKIE możliwe lokalizacje amenities w odpowiedzi
      return {
        id: l.id,
        name: l.name || l.nickname,
        // top-level (jak w getListings)
        "detail.amenities": detail.amenities || null,
        "detail.listing.amenities": detail.listing?.amenities || null,
        // surowy klucze top-level żeby zobaczyć co Hostify w ogóle zwraca
        topLevelKeys: Object.keys(detail),
      };
    })
  );

  return NextResponse.json(results, { headers: { "Content-Type": "application/json" } });
}
