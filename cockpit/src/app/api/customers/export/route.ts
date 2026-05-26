import { NextRequest, NextResponse } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { getBrandByKey } from "@/lib/brands";
import { fetchAllReservations } from "@/lib/hostify";
import { aggregateCustomers } from "@/lib/customers";
import { prettyPhone } from "@/lib/phone";

/**
 * GET /api/customers/export?brand=chillin&filter=smsable
 *
 * Zwraca CSV z zaagregowaną listą klientów. Filtry:
 *   filter=all       — wszyscy
 *   filter=smsable   — tylko z polską komórką (do SMS)
 *   filter=email     — tylko z emailem
 *   filter=both      — phone PL + email
 */

function csvEscape(v: string | number | null): string {
  if (v === null || v === undefined) return "";
  const s = String(v);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function GET(req: NextRequest) {
  const admin = await getCurrentAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const brandKey = req.nextUrl.searchParams.get("brand") || "";
  const filter = req.nextUrl.searchParams.get("filter") || "all";

  const brand = getBrandByKey(brandKey);
  if (!brand) {
    return NextResponse.json({ error: "Brand not found" }, { status: 400 });
  }

  let reservations;
  try {
    reservations = await fetchAllReservations(brand);
  } catch (e) {
    return NextResponse.json(
      { error: `Hostify API failed: ${(e as Error).message}` },
      { status: 502 }
    );
  }

  const all = aggregateCustomers(reservations);

  const filtered = all.filter((c) => {
    if (filter === "smsable") return c.isPolishMobile;
    if (filter === "email") return Boolean(c.email);
    if (filter === "both") return c.isPolishMobile && Boolean(c.email);
    return true;
  });

  const headers = [
    "Imię",
    "Nazwisko",
    "Email",
    "Telefon (znormalizowany)",
    "Telefon (oryginalny)",
    "PL komórka",
    "Liczba rezerwacji",
    "Wydane łącznie (PLN)",
    "Pierwszy pobyt",
    "Ostatni pobyt",
    "Źródła",
  ];

  const rows = filtered.map((c) =>
    [
      c.firstName,
      c.lastName,
      c.email,
      c.phoneNormalized,
      c.phoneRaw,
      c.isPolishMobile ? "TAK" : "NIE",
      c.reservationCount,
      Math.round(c.totalSpent),
      c.firstStay,
      c.lastStay,
      c.sources.join(" | "),
    ]
      .map(csvEscape)
      .join(",")
  );

  const csv = [headers.join(","), ...rows].join("\n");
  // BOM dla Excela żeby polskie znaki wyglądały dobrze.
  const body = "﻿" + csv;

  const filename = `klienci-${brand.key}-${filter}-${new Date()
    .toISOString()
    .slice(0, 10)}.csv`;

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
