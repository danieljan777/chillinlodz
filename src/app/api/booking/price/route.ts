import { NextRequest, NextResponse } from "next/server";

/**
 * GET /api/booking/price?listing_id=...&start_date=YYYY-MM-DD&end_date=YYYY-MM-DD&guests=N
 *
 * Server-side wrapper around Hostify's /listings/price endpoint. The Hostify
 * API key stays on the server (it's NOT NEXT_PUBLIC_), so this route is the
 * only way for the BookingWidget client component to get a live quote.
 *
 * Returns the Hostify response verbatim:
 *   { success: true,  price: { nights, price, cleaning_fee, totalAfterTax, ... } }
 *   { success: false, error: "The period is not available" }
 */
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const listingId = searchParams.get("listing_id");
  const startDate = searchParams.get("start_date");
  const endDate = searchParams.get("end_date");
  const guests = searchParams.get("guests") || "2";

  if (!listingId || !startDate || !endDate) {
    return NextResponse.json(
      {
        success: false,
        error: "Missing required params: listing_id, start_date, end_date",
      },
      { status: 400 }
    );
  }

  const apiKey = process.env.HOSTIFY_API_KEY;
  const apiUrl = process.env.HOSTIFY_API_URL || "https://api-rms.hostify.com";

  if (!apiKey) {
    return NextResponse.json(
      {
        success: false,
        error: "Server misconfiguration — missing HOSTIFY_API_KEY",
      },
      { status: 500 }
    );
  }

  const url = new URL(`${apiUrl}/listings/price`);
  url.searchParams.set("listing_id", listingId);
  url.searchParams.set("start_date", startDate);
  url.searchParams.set("end_date", endDate);
  url.searchParams.set("guests", guests);
  url.searchParams.set("include_fees", "1");

  try {
    const res = await fetch(url.toString(), {
      headers: {
        "x-api-key": apiKey,
        Accept: "application/json",
      },
      // Cache 60 s — fresh enough for booking flow, cheap on Hostify rate limit.
      next: { revalidate: 60 },
    });

    const data = await res.json();
    // Hostify sometimes returns 200 OK with success:false — pass through as-is.
    return NextResponse.json(data);
  } catch (e) {
    return NextResponse.json(
      {
        success: false,
        error: `Hostify API error: ${(e as Error).message}`,
      },
      { status: 502 }
    );
  }
}
