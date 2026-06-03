import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, updateUserProfile } from "../../../../lib/auth";

/**
 * POST /api/auth/update-profile
 *
 * Aktualizuje dane osobowe zalogowanego użytkownika.
 *
 * Body JSON:
 *   { firstName: string, lastName: string, phone?: string }
 *
 * Response:
 *   200: { success: true, user: PublicUser }
 *   400: { error: string }
 *   401: { error: string }
 */

interface UpdateProfileBody {
  firstName?: string;
  lastName?: string;
  phone?: string;
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Nie jesteś zalogowany." }, { status: 401 });
  }

  let body: UpdateProfileBody;
  try {
    body = (await req.json()) as UpdateProfileBody;
  } catch {
    return NextResponse.json({ error: "Nieprawidłowe żądanie." }, { status: 400 });
  }

  const firstName = (body.firstName ?? "").trim();
  const lastName  = (body.lastName  ?? "").trim();
  const phone     = (body.phone     ?? "").trim() || null;

  if (firstName.length < 2 || firstName.length > 60) {
    return NextResponse.json({ error: "Imię: od 2 do 60 znaków." }, { status: 400 });
  }
  if (lastName.length < 2 || lastName.length > 60) {
    return NextResponse.json({ error: "Nazwisko: od 2 do 60 znaków." }, { status: 400 });
  }
  if (phone && !/^\+?[\d\s\-()]{7,20}$/.test(phone)) {
    return NextResponse.json({ error: "Nieprawidłowy numer telefonu." }, { status: 400 });
  }

  const updated = updateUserProfile(user.id, { firstName, lastName, phone });
  if (!updated) {
    return NextResponse.json({ error: "Nie znaleziono użytkownika." }, { status: 404 });
  }

  return NextResponse.json({ success: true, user: updated });
}
