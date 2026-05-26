import { NextRequest, NextResponse } from "next/server";

interface HostifyCalendarDay {
  id: number;
  date: string;
  status: "available" | "unavailable" | "booked";
  price?: number | null;
  currency?: string;
  reservation_id?: number | null;
  min_stay?: number;
  cta?: number;
  ctd?: number;
  note?: string | null;
}

interface HostifyCalendarResponse {
  success: boolean;
  listing_id?: number;
  calendar?: HostifyCalendarDay[];
  error?: string;
}

export interface SimpleCalendarDay {
  date: string;
  available: boolean;
  price: number | null;
  minStay?: number;
  /** Check-to-arrive: 1 if guest can start their stay on this day, 0 otherwise. */
  cta?: number;
  /** Check-to-depart: 1 if guest can end their stay on this day. */
  ctd?: number;
}

/**
 * GET /api/booking/calendar?listing_id=...&start_date=YYYY-MM-DD&end_date=YYYY-MM-DD
 *
 * Server-side wrapper around Hostify's /calendar endpoint. Used by the
 * AvailabilityCalendar to mark booked/blocked days in the date picker.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const listingId = searchParams.get("listing_id");
  const startDate = searchParams.get("start_date");
  const endDate = searchParams.get("end_date");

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
      { success: false, error: "Server misconfiguration — missing HOSTIFY_API_KEY" },
      { status: 500 }
    );
  }

  const url = new URL(`${apiUrl}/calendar`);
  url.searchParams.set("listing_id", listingId);
  url.searchParams.set("start_date", startDate);
  url.searchParams.set("end_date", endDate);
  // Hostify domyślnie zwraca per_page=20 — co dla rocznego okna jest absurdalnie
  // małe. Ustawiamy 500, co pokrywa dużo ponad rok dni dziennych.
  url.searchParams.set("per_page", "500");

  try {
    const res = await fetch(url.toString(), {
      headers: {
        "x-api-key": apiKey,
        Accept: "application/json",
      },
      // 5 min cache — fresh enough for booking UX, friendly to Hostify rate limit.
      next: { revalidate: 300 },
    });

    const data: HostifyCalendarResponse = await res.json();

    if (!data.success) {
      return NextResponse.json(
        { success: false, error: data.error || "Hostify returned no data" },
        { status: 502 }
      );
    }

    const days: SimpleCalendarDay[] = (data.calendar || []).map((d) => ({
      date: d.date,
      // "available" is the only status that means the guest can book it.
      available: d.status === "available",
      price: typeof d.price === "number" ? d.price : null,
      minStay: d.min_stay,
      cta: d.cta,
      ctd: d.ctd,
    }));

    return NextResponse.json({ success: true, days });
  } catch (e) {
    return NextResponse.json(
      { success: false, error: `Hostify API error: ${(e as Error).message}` },
      { status: 502 }
    );
  }
}
