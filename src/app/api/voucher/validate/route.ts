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
 * Przyjmuje kod vouchera + kwotę przed rabatem. Zwraca, czy voucher
 * jest ważny i ile wyniesie zniżka.
 *
 * UWAGA bezpieczeństwa: walidacja sprawdza, że voucher należy do
 * AKTUALNIE ZALOGOWANEGO użytkownika. To oznacza:
 *   - niezalogowany → 401
 *   - zalogowany ale wpisał cudzy kod → "wrong_user"
 *
 * Dzięki temu nawet jeśli ktoś podsłucha cudzy kod (np. w mailu)
 * nie może go użyć na własne konto.
 */
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { valid: false, error: "Musisz być zalogowany żeby skorzystać z vouchera" },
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
    const message = friendlyReason(result.reason);
    return NextResponse.json({ valid: false, reason: result.reason, error: message });
  }

  return NextResponse.json({
    valid: true,
    code: result.voucher!.code,
    percentage: result.percentage,
    discountAmount: result.discountAmount,
    finalAmount: result.finalAmount,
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
    case "expired":
      return "Ten voucher wygasł";
    case "amount_too_low":
      return "Kwota rezerwacji jest zbyt niska";
    default:
      return "Voucher jest nieprawidłowy";
  }
}
