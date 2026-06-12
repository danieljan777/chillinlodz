import { NextRequest, NextResponse } from "next/server";
import { findVoucherByCode, formatVoucherValue } from "../../../../lib/voucher";

/**
 * GET /api/voucher/info?code=CHILL-XXX
 *
 * Publiczny (bez auth) endpoint do podglądu vouchera.
 * Używany przez stronę /voucher/[code].
 *
 * Celowo nie ujawnia user_id ani danych klienta — tylko
 * informacje potrzebne do wyświetlenia vouchera.
 */
export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code")?.trim();
  if (!code) {
    return NextResponse.json({ error: "Brak kodu" }, { status: 400 });
  }

  const v = findVoucherByCode(code);
  if (!v) {
    return NextResponse.json({ found: false }, { status: 404 });
  }

  return NextResponse.json({
    found: true,
    code: v.code,
    type: v.type,
    value: formatVoucherValue(v),
    status: v.status,
    expiresAt: v.expires_at,
    recipientName: v.recipient_name,
    // V-2026-NNN format
    sequentialLabel: `V-${new Date(v.created_at).getFullYear()}-${String(v.sequential_number).padStart(3, "0")}`,
    createdAt: v.created_at,
  });
}
