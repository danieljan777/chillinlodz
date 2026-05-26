/**
 * POST /api/portal/select
 *
 * Ustawia cookie `cockpit_active_brand` po kliku w kafelek portal
 * selectora (`src/components/PortalSelector.tsx`).
 *
 * Body (JSON):
 *   { "brand": "pietryna" | "chillin" }
 *
 * Response:
 *   200 → { ok: true, redirect: "/pietryna/dashboard" }
 *   400 → { error: "Invalid brand" }
 *   401 → { error: "Unauthorized" }  (admin nie zalogowany)
 *
 * Klient (PortalSelector) po sukcesie robi `router.push(data.redirect) +
 * router.refresh()` żeby Server Component dashboard re-renderował z
 * aktywnym brand kontekstem.
 */

import { NextRequest, NextResponse } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { isValidBrandKey, setActiveBrand } from "@/lib/brand-context";

export async function POST(req: NextRequest) {
  // ── Auth: tylko zalogowany admin ────────────────────────────────
  const admin = await getCurrentAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // ── Parse body ──────────────────────────────────────────────────
  let body: { brand?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body" },
      { status: 400 }
    );
  }

  const brandKey = body.brand?.trim();
  if (!brandKey) {
    return NextResponse.json(
      { error: "Missing 'brand' field" },
      { status: 400 }
    );
  }

  // ── Walidacja brandu przeciwko konfiguracji ─────────────────────
  // Nawet jeśli admin manipuluje JS i wyśle 'fakebrand', odrzucamy.
  if (!isValidBrandKey(brandKey)) {
    return NextResponse.json(
      { error: `Brand '${brandKey}' not found in configuration` },
      { status: 400 }
    );
  }

  // ── Set cookie + return redirect path ───────────────────────────
  await setActiveBrand(brandKey);

  return NextResponse.json({
    ok: true,
    redirect: `/${brandKey}/dashboard`,
  });
}
