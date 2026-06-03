import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, changeUserPassword } from "../../../../lib/auth";

/**
 * POST /api/auth/change-password
 *
 * Zmienia hasło zalogowanego użytkownika po weryfikacji obecnego.
 *
 * Body JSON:
 *   { currentPassword: string, newPassword: string }
 *
 * Response:
 *   200: { success: true }
 *   400: { error: string }  — walidacja lub złe obecne hasło
 *   401: { error: string }  — brak sesji
 */

interface ChangePasswordBody {
  currentPassword?: string;
  newPassword?: string;
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Nie jesteś zalogowany." }, { status: 401 });
  }

  let body: ChangePasswordBody;
  try {
    body = (await req.json()) as ChangePasswordBody;
  } catch {
    return NextResponse.json({ error: "Nieprawidłowe żądanie." }, { status: 400 });
  }

  const currentPassword = (body.currentPassword ?? "").trim();
  const newPassword     = (body.newPassword     ?? "").trim();

  if (!currentPassword) {
    return NextResponse.json({ error: "Podaj obecne hasło." }, { status: 400 });
  }
  if (newPassword.length < 8) {
    return NextResponse.json({ error: "Nowe hasło musi mieć co najmniej 8 znaków." }, { status: 400 });
  }
  if (newPassword === currentPassword) {
    return NextResponse.json({ error: "Nowe hasło musi być inne niż obecne." }, { status: 400 });
  }

  const result = await changeUserPassword(user.id, currentPassword, newPassword);

  if (result === "wrong_password") {
    return NextResponse.json({ error: "Obecne hasło jest nieprawidłowe." }, { status: 400 });
  }
  if (result === "not_found") {
    return NextResponse.json({ error: "Użytkownik nie istnieje." }, { status: 404 });
  }

  return NextResponse.json({ success: true });
}
