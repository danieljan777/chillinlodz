import { NextRequest, NextResponse } from "next/server";
import { verifyAdminPassword, setPre2faCookie } from "@/lib/auth";

interface Body {
  email?: string;
  password?: string;
}

export async function POST(req: NextRequest) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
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

  const ok = await verifyAdminPassword(email, password);
  if (!ok) {
    return NextResponse.json(
      { error: "Nieprawidłowy email lub hasło" },
      { status: 401 }
    );
  }

  // Krok 1 OK — ustawiamy tymczasowy pre_2fa cookie i prosimy o kod.
  await setPre2faCookie(email);

  return NextResponse.json({
    success: true,
    next: "2fa",
  });
}
