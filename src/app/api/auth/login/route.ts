import { NextRequest, NextResponse } from "next/server";
import { getDb, type UserRow, toPublicUser } from "../../../../lib/db";
import { verifyPassword, setSessionCookie } from "../../../../lib/auth";

interface LoginBody {
  email?: string;
  password?: string;
}

export async function POST(req: NextRequest) {
  let body: LoginBody;
  try {
    body = (await req.json()) as LoginBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const email = (body.email || "").trim().toLowerCase();
  const password = body.password || "";

  if (!email || !password) {
    return NextResponse.json(
      { error: "Email i hasło są wymagane" },
      { status: 400 }
    );
  }

  const db = getDb();
  const row = db
    .prepare<[string], UserRow>(
      "SELECT * FROM users WHERE email = ? COLLATE NOCASE"
    )
    .get(email);

  // Constant-time-ish: zawsze odpalamy bcrypt nawet gdy user nie istnieje,
  // żeby nie wyciekać czasem czy email jest zarejestrowany.
  const ok = row
    ? await verifyPassword(password, row.password_hash)
    : await verifyPassword(password, "$2a$10$invalidhashinvalidhashinvalidha.");

  if (!row || !ok) {
    return NextResponse.json(
      { error: "Nieprawidłowy email lub hasło" },
      { status: 401 }
    );
  }

  await setSessionCookie(row);

  return NextResponse.json({
    success: true,
    user: toPublicUser(row),
  });
}
