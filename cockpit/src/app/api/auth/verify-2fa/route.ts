import { NextRequest, NextResponse } from "next/server";
import {
  getPre2faEmail,
  verifyAdmin2faCode,
  setSessionCookie,
} from "@/lib/auth";

interface Body {
  code?: string;
}

export async function POST(req: NextRequest) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Sprawdzenie czy gość przeszedł krok 1 (cookie pre_2fa).
  const email = await getPre2faEmail();
  if (!email) {
    return NextResponse.json(
      { error: "Sesja wygasła. Zaloguj się ponownie." },
      { status: 401 }
    );
  }

  const code = (body.code || "").trim();
  if (!verifyAdmin2faCode(code)) {
    return NextResponse.json(
      { error: "Nieprawidłowy kod uwierzytelnienia" },
      { status: 401 }
    );
  }

  await setSessionCookie(email);

  return NextResponse.json({ success: true });
}
