import { NextRequest, NextResponse } from "next/server";
import { getCalendar } from "../../../../lib/hostify";
import { findGroupByLeadingId, groupBookableIds } from "../../../../lib/multi-unit";

/**
 * GET /api/booking/group-availability?leading_id=...&start_date=YYYY-MM-DD&end_date=YYYY-MM-DD
 *
 * Multi-Unit — dostępność grupy dla widgetu rezerwacji.
 *
 * Zwraca:
 *   - `days`           — SCALONY kalendarz okna: dzień dostępny, jeśli WOLNA jest
 *                        ≥1 jednostka grupy (cena = z kalendarza leadera). Drop-in
 *                        dla AvailabilityCalendar (ten sam kształt co /calendar).
 *   - `availableCount` — ile jednostek jest wolnych dla CAŁEGO zakresu [start,end)
 *                        (każda noc wolna). Do limitu gości w widgecie.
 *   - `totalUnits`     — rozmiar grupy (leader + jednostki).
 *
 * Uwaga: jeden fetch kalendarza na jednostkę (równolegle), z którego liczymy
 * zarówno scalony kalendarz, jak i licznik wolnych jednostek — bez podwójnych
 * wywołań Hostify. NIE zwracamy ID jednostek (alokacja jest server-side przy
 * checkout/webhook).
 */
function fmtKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function nightsBetween(start: string, end: string): string[] {
  const out: string[] = [];
  const cur = new Date(start + "T00:00:00");
  const e = new Date(end + "T00:00:00");
  while (cur < e) {
    out.push(fmtKey(cur));
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const leadingId = searchParams.get("leading_id");
  const startDate = searchParams.get("start_date");
  const endDate = searchParams.get("end_date");

  if (!leadingId || !startDate || !endDate) {
    return NextResponse.json(
      { success: false, error: "Missing leading_id/start_date/end_date" },
      { status: 400 },
    );
  }

  const group = findGroupByLeadingId(leadingId);
  if (!group) {
    return NextResponse.json(
      { success: false, error: "Not a multi-unit leader" },
      { status: 404 },
    );
  }

  try {
    const ids = groupBookableIds(group); // leader-first
    const cals = await Promise.all(
      ids.map((id) => getCalendar(id, startDate, endDate)),
    );

    // Mapy per jednostka: data → czy wolna.
    const maps = cals.map(
      (days) =>
        new Map(days.map((d) => [d.date, d.status === "available"] as const)),
    );
    // Cena per data — z kalendarza leadera (jednostki identyczne).
    const leaderPriceByDate = new Map(cals[0].map((d) => [d.date, d.price]));

    // Scalony kalendarz okna: data wolna, jeśli WOLNA ≥1 jednostka.
    const dateSet = new Set<string>();
    for (const days of cals) for (const d of days) dateSet.add(d.date);
    const allDates = [...dateSet].sort();
    const days = allDates.map((date) => ({
      date,
      available: maps.some((m) => m.get(date) === true),
      price: leaderPriceByDate.get(date) ?? null,
    }));

    // Licznik wolnych jednostek dla CAŁEGO zakresu (każda noc wolna).
    const nights = nightsBetween(startDate, endDate);
    let availableCount = 0;
    if (nights.length > 0) {
      for (const m of maps) {
        if (nights.every((n) => m.get(n) === true)) availableCount += 1;
      }
    }

    return NextResponse.json({
      success: true,
      days,
      availableCount,
      totalUnits: ids.length,
    });
  } catch (e) {
    return NextResponse.json(
      { success: false, error: `Hostify error: ${(e as Error).message}` },
      { status: 502 },
    );
  }
}
