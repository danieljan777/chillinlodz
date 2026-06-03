import { NextResponse } from "next/server";

const HOSTIFY_API_KEY = process.env.HOSTIFY_API_KEY!;
const HOSTIFY_BASE = "https://api-rms.hostify.com";

export async function GET() {
  // Pobierz listę wszystkich listingów
  const listRes = await fetch(
    `${HOSTIFY_BASE}/listings?per_page=100`,
    {
      headers: { Authorization: `Bearer ${HOSTIFY_API_KEY}` },
      cache: "no-store",
    }
  );
  const listData = await listRes.json();
  const listings = listData.listings || [];

  // Dla każdego pobierz amenities ze szczegółowego endpointu
  const results = await Promise.all(
    listings.slice(0, 5).map(async (l: { id: number; name?: string; nickname?: string }) => {
      const detailRes = await fetch(
        `${HOSTIFY_BASE}/listings/${l.id}?include_related_objects=1`,
        {
          headers: { Authorization: `Bearer ${HOSTIFY_API_KEY}` },
          cache: "no-store",
        }
      );
      const detail = await detailRes.json();
      const amenities =
        detail.amenities ||
        detail.listing?.amenities ||
        [];
      return {
        id: l.id,
        name: l.name || l.nickname,
        amenities: amenities.map((a: { id: number; name?: string; title?: string }) => ({
          id: a.id,
          name: a.name,
          title: a.title,
        })),
      };
    })
  );

  return NextResponse.json(results, {
    headers: { "Content-Type": "application/json" },
  });
}
