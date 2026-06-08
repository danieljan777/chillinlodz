/**
 * SMS przez SMSAPI.pl
 *
 * Wymagane zmienne środowiskowe:
 *   SMSAPI_TOKEN  — Bearer token z panelu SMSAPI (dashboard → API)
 *   SMS_FROM      — nazwa nadawcy (np. "ChillInLodz", musi być zatwierdzona
 *                   w SMSAPI; do tego czasu można użyć "Info" — generic
 *                   sender free dostępny od ręki)
 *
 * Setup w SMSAPI:
 *   1. smsapi.pl → załóż konto, doładuj saldem (np. 50 zł = ~700 SMS)
 *   2. API → wygeneruj token typu "OAuth"
 *   3. Pole nadawcy → dodaj "ChillInLodz" → zatwierdzenie 1-3 dni robocze
 *      Do czasu aż zatwierdzą, używaj SMS_FROM=Info (numeryczny sender — działa od razu)
 *
 * Cennik:
 *   - SMS standardowy: ~0.075-0.10 zł netto (zależy od taryfy)
 *   - Sender alfanumeryczny (np. ChillInLodz) wymaga zatwierdzenia
 *   - Sender generic ("Info") działa od razu ale wygląda mniej profesjonalnie
 *
 * Fallback bezpieczny: bez SMSAPI_TOKEN funkcja loguje do konsoli
 * i zwraca true — pozwala testować flow bez konfiguracji.
 */

const SMSAPI_TOKEN = process.env.SMSAPI_TOKEN;
const SMS_FROM = process.env.SMS_FROM || "Info";
const SMSAPI_URL = "https://api.smsapi.pl/sms.do";

interface SmsResult {
  ok: boolean;
  error?: string;
  /** ID wiadomości w SMSAPI (do tracking deliverability) */
  messageId?: string;
}

export async function sendSms(
  to: string,
  message: string
): Promise<SmsResult> {
  if (!SMSAPI_TOKEN) {
    console.warn(
      `[sms] SMSAPI_TOKEN missing — would send to ${to}:\n  ${message}`
    );
    return { ok: true };
  }

  // SMSAPI oczekuje PEŁNEGO numeru międzynarodowego bez znaków specjalnych:
  // "48600123456" (kod kraju 48 + 9 cyfr). W bazie numery są zapisywane
  // dokładnie tak, jak użytkownik je wpisał przy rejestracji (zob.
  // register/route.ts: `(body.phone || "").trim() || null` — bez normalizacji),
  // czyli zwykle w formacie krajowym bez prefiksu, np. "602663248" albo
  // "602 663 248". Normalizujemy do formatu SMSAPI PRZED walidacją długości
  // i wysyłką — inaczej każdy polski numer bez "+48" odpada tu jako
  // "Nieprawidłowy numer telefonu", NIGDY nie trafiając do SMSAPI.
  let phone = to.replace(/[^\d]/g, "");
  if (phone.length === 9) {
    // Polski numer komórkowy bez kodu kraju → dopisz "48".
    phone = `48${phone}`;
  } else if (phone.startsWith("0048")) {
    // Ktoś wpisał "0048..." zamiast "+48..." → usuń nadmiarowe zero.
    phone = phone.slice(2);
  }
  if (phone.length < 11) {
    return { ok: false, error: "Nieprawidłowy numer telefonu" };
  }

  try {
    const params = new URLSearchParams({
      to: phone,
      from: SMS_FROM,
      message,
      format: "json",
      encoding: "utf-8",
    });

    const res = await fetch(SMSAPI_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${SMSAPI_TOKEN}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params.toString(),
    });

    const data = (await res.json()) as {
      error?: number;
      message?: string;
      list?: Array<{ id: string; status: string }>;
    };

    if (!res.ok || data.error) {
      console.error(`[sms] SMSAPI error ${data.error}: ${data.message}`);
      return {
        ok: false,
        error: data.message || `HTTP ${res.status}`,
      };
    }

    return {
      ok: true,
      messageId: data.list?.[0]?.id,
    };
  } catch (e) {
    console.error("[sms] exception:", e);
    return { ok: false, error: (e as Error).message };
  }
}

// ── Konkretne wiadomości ─────────────────────────────────────────

interface PasswordResetSmsParams {
  to: string;
  code: string;
  firstName?: string;
}

export async function sendPasswordResetSms(
  p: PasswordResetSmsParams
): Promise<SmsResult> {
  // Krótka treść — limit 160 znaków dla pojedynczego SMSa.
  const greet = p.firstName ? `${p.firstName}, ` : "";
  const message = `Chill In Lodz: ${greet}Twoj kod resetu hasla to ${p.code}. Wazny 15 min. Jesli to nie Ty, zignoruj wiadomosc.`;
  // Bez polskich znaków, żeby SMS pozostał 1-segmentowy (160 znaków ASCII
  // vs 70 znaków UTF-8). Oszczędność = 30-40% kosztu.
  return sendSms(p.to, message);
}
