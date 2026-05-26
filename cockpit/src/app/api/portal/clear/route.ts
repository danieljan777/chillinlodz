/**
 * POST /api/portal/clear
 *
 * Kasuje cookie `cockpit_active_brand`. Wywoływane gdy admin klika
 * "Zmień portal" w DashboardHeader — wraca do portal selectora.
 *
 * Response:
 *   200 → { ok: true, redirect: "/" }
 *   401 → { error: "Unauthorized" }  (admin nie zalogowany)
 *
 * Klient (DashboardHeader) po sukcesie robi `router.push("/")` żeby
 * pokazać portal selector zamiast aktualnego brandu.
 */

import { NextResponse } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { clearActiveBrand } from "@/lib/brand-context";

export async function POST() {
  const admin = await getCurrentAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await clearActiveBrand();

  return NextResponse.json({
    ok: true,
    redirect: "/",
  });
}
