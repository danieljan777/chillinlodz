import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "../../../../lib/auth";
import { validateVoucher } from "../../../../lib/voucher";

interface ValidateBody {
  code?: string;
  amount?: number;
}

/**
 * POST /api/voucher/validate
 *
 * Waliduje kod vouchera dla aktualnie zalogowanego użytkownika.
 *
 * Obsługuje oba typy (percentage + fixed) i oba tryby przypisania:
 *   - voucher.user_id != null → tylko ten user
 *   - voucher.user_id == null → każdy zalogowany user (admin-created)
 *
 * Odpowiedź sukcesu:
 *   { valid: true, code, type, percentage?, discountAmount, finalAmount }
 *
 * Błąd:
 *   { valid: false, reason, error }
 */
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { valid: false, error: "Musisz być zalogowany, żeby skorzystać z vouchera" },
      { status: 401 }
    );
  }

  let body: ValidateBody;
  try {
    body = (await req.json()) as ValidateBody;
  } catch {
    return NextResponse.json(
      { valid: false, error: "Invalid JSON body" },
      { status: 400 }
    );
  }

  const code = (body.code || "").trim();
  const amount = Number(body.amount);

  if (!code) {
    return NextResponse.json(
      { valid: false, error: "Brak kodu vouchera" },
      { status: 400 }
    );
  }

  const result = validateVoucher(code, user.id, amount);

  if (!result.valid) {
    return NextResponse.json({
      valid: false,
      reason: result.reason,
      error: friendlyReason(result.reason),
    });
  }

  return NextResponse.json({
    valid: true,
    code: result.voucher!.code,
    type: result.type,
    percentage: result.percentage ?? null,
    discountAmount: result.discountAmount,
    finalAmount: result.finalAmount,
  });
}

/** GET /api/voucher/validate?code=CHILL-XXX — publiczny podgląd vouchera (bez auth) */
export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code")?.trim();
  if (!code) {
    return NextResponse.json({ error: "Brak kodu" }, { status: 400 });
  }

  const { findVoucherByCode, formatVoucherValue } = await import("../../../../lib/voucher");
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
    sequentialNumber: v.sequential_number,
    createdAt: v.created_at,
  });
}

function friendlyReason(reason?: string): string {
  switch (reason) {
    case "not_found":
      return "Nie znaleziono takiego kodu";
    case "wrong_user":
      return "Ten voucher nie należy do Twojego konta";
    case "already_used":
      return "Ten voucher został już wykorzystany";
    case "cancelled":
      return "Ten voucher został anulowany";
    case "expired":
      return "Ten voucher wygasł";
    case "amount_too_low":
      return "Kwota rezerwacji jest zbyt niska";
    default:
      return "Voucher jest nieprawidłowy";
  }
}
