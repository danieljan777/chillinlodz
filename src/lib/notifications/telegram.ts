/**
 * =============================================================================
 * Telegram Notification Service — chillinlodz.pl
 * =============================================================================
 * Plik: lib/notifications/telegram.ts
 *
 * Wymagane zmienne środowiskowe (.env.local):
 *   TELEGRAM_BOT_TOKEN=7xxxxxxxxx:AAxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
 *   TELEGRAM_CHAT_ID=xxxxxxxxxx
 *
 * Jak uzyskać TOKEN i CHAT_ID:
 *   1. Telegram → @BotFather → /newbot → skopiuj TOKEN
 *   2. Napisz do bota /start
 *   3. Otwórz: https://api.telegram.org/bot{TOKEN}/getUpdates
 *   4. Skopiuj wartość message.chat.id → to Twój CHAT_ID
 * =============================================================================
 */

// ─── Typy ────────────────────────────────────────────────────────────────────

type NotificationType =
  | "new_booking"
  | "stripe_payment"
  | "server_error"
  | "early_late_checkout"
  | "new_customer";

interface TelegramPayload {
  chat_id: string | undefined;
  text: string;
  parse_mode: "HTML" | "Markdown";
  disable_notification: boolean;
}

interface SendOptions {
  type: NotificationType;
  message: string;
  silent?: boolean;
}

// ─── Dane rezerwacji ──────────────────────────────────────────────────────────

export interface NewBookingData {
  guestName: string;
  apartmentName: string;
  checkIn: string;       // format: DD.MM.YYYY
  checkOut: string;      // format: DD.MM.YYYY
  nights: number;
  totalPrice: number;    // w PLN
  bookingSource: string; // np. "chillinlodz.pl", "Booking.com", "Airbnb"
  bookingId?: string;
}

export interface StripePaymentData {
  guestName: string;
  amount: number;        // w groszach (Stripe format)
  currency: string;      // np. "pln"
  description: string;
  paymentIntentId: string;
  receiptUrl?: string;
}

export interface ServerErrorData {
  location: string;      // np. "api/bookings/create", "Server Action: createBooking"
  error: string;
  stack?: string;
  userId?: string;
  extra?: Record<string, unknown>;
}

export interface EarlyLateData {
  guestName: string;
  apartmentName: string;
  type: "early_checkin" | "late_checkout";
  requestedTime: string; // np. "10:00"
  hours: number;
  price: number;         // w PLN
  bookingId?: string;
}

export interface NewCustomerData {
  name: string;
  email: string;
  phone?: string;
  registeredAt: string;  // format: DD.MM.YYYY HH:MM
  source?: string;       // np. "formularz rezerwacji", "rejestracja bezpośrednia"
}

// ─── Rdzeń — wysyłanie wiadomości ────────────────────────────────────────────

async function sendMessage(options: SendOptions): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (!token || !chatId) {
    console.warn(
      "[Telegram] Brak TELEGRAM_BOT_TOKEN lub TELEGRAM_CHAT_ID w zmiennych środowiskowych."
    );
    return;
  }

  const payload: TelegramPayload = {
    chat_id: chatId,
    text: options.message,
    parse_mode: "HTML",
    disable_notification: options.silent ?? false,
  };

  try {
    const response = await fetch(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        // Timeout 5s — powiadomienie nigdy nie blokuje głównej logiki
        signal: AbortSignal.timeout(5000),
      }
    );

    if (!response.ok) {
      const body = await response.text();
      console.error(
        `[Telegram] HTTP ${response.status} dla typu "${options.type}":`,
        body
      );
    }
  } catch (err) {
    // Celowo tylko logujemy — błąd Telegrama nie może przerwać flow aplikacji
    console.error(`[Telegram] Wyjątek przy wysyłaniu "${options.type}":`, err);
  }
}

// ─── Separator pomocniczy ────────────────────────────────────────────────────

function line(): string {
  return "─────────────────────────";
}

// ─── 1. Nowa rezerwacja ───────────────────────────────────────────────────────

export async function notifyNewBooking(data: NewBookingData): Promise<void> {
  const bookingIdLine = data.bookingId
    ? `\n🆔 ID rezerwacji: <code>${data.bookingId}</code>`
    : "";

  const message =
    `🏠 <b>NOWA REZERWACJA</b>\n` +
    `${line()}\n` +
    `👤 Gość: <b>${data.guestName}</b>\n` +
    `🛏 Apartament: <b>${data.apartmentName}</b>\n` +
    `📅 Check-in: <b>${data.checkIn}</b>\n` +
    `📅 Check-out: <b>${data.checkOut}</b>\n` +
    `🌙 Liczba nocy: <b>${data.nights}</b>\n` +
    `💰 Kwota: <b>${data.totalPrice.toFixed(2)} PLN</b>\n` +
    `🔗 Źródło: <b>${data.bookingSource}</b>` +
    bookingIdLine;

  await sendMessage({ type: "new_booking", message });
}

// ─── 2. Płatność Stripe ───────────────────────────────────────────────────────

export async function notifyStripePayment(data: StripePaymentData): Promise<void> {
  const amountFormatted = (data.amount / 100).toFixed(2);
  const receiptLine = data.receiptUrl
    ? `\n🧾 Paragon: <a href="${data.receiptUrl}">otwórz</a>`
    : "";

  const message =
    `💳 <b>PŁATNOŚĆ STRIPE</b>\n` +
    `${line()}\n` +
    `👤 Klient: <b>${data.guestName}</b>\n` +
    `💰 Kwota: <b>${amountFormatted} ${data.currency.toUpperCase()}</b>\n` +
    `📝 Opis: <b>${data.description}</b>\n` +
    `🆔 PaymentIntent: <code>${data.paymentIntentId}</code>` +
    receiptLine;

  await sendMessage({ type: "stripe_payment", message });
}

// ─── 3. Błąd serwera ─────────────────────────────────────────────────────────

export async function notifyServerError(data: ServerErrorData): Promise<void> {
  const stackPreview = data.stack
    ? `\n\n📋 Stack (fragment):\n<pre>${escapeHtml(data.stack.slice(0, 400))}</pre>`
    : "";

  const userLine = data.userId
    ? `\n👤 User ID: <code>${data.userId}</code>`
    : "";

  const extraLine =
    data.extra && Object.keys(data.extra).length > 0
      ? `\n📦 Dane: <pre>${escapeHtml(JSON.stringify(data.extra, null, 2).slice(0, 300))}</pre>`
      : "";

  const now = new Date().toLocaleString("pl-PL", { timeZone: "Europe/Warsaw" });

  const message =
    `🚨 <b>BŁĄD APLIKACJI</b>\n` +
    `${line()}\n` +
    `📍 Miejsce: <code>${data.location}</code>\n` +
    `❌ Błąd: <b>${escapeHtml(data.error)}</b>\n` +
    `🕐 Czas: <b>${now}</b>` +
    userLine +
    extraLine +
    stackPreview;

  // Błędy zawsze z dźwiękiem (silent: false)
  await sendMessage({ type: "server_error", message, silent: false });
}

// ─── 4. Early check-in / Late check-out ──────────────────────────────────────

export async function notifyEarlyLateCheckout(data: EarlyLateData): Promise<void> {
  const isEarly = data.type === "early_checkin";
  const icon = isEarly ? "🌅" : "🌙";
  const label = isEarly ? "EARLY CHECK-IN" : "LATE CHECK-OUT";
  const bookingLine = data.bookingId
    ? `\n🆔 Rezerwacja: <code>${data.bookingId}</code>`
    : "";

  const message =
    `${icon} <b>${label} ZAKUPIONY</b>\n` +
    `${line()}\n` +
    `👤 Gość: <b>${data.guestName}</b>\n` +
    `🛏 Apartament: <b>${data.apartmentName}</b>\n` +
    `🕐 Godzina: <b>${data.requestedTime}</b>\n` +
    `⏱ Liczba godzin: <b>${data.hours}h</b>\n` +
    `💰 Kwota: <b>${data.price.toFixed(2)} PLN</b>` +
    bookingLine;

  await sendMessage({ type: "early_late_checkout", message });
}

// ─── 5. Nowy klient ───────────────────────────────────────────────────────────

export async function notifyNewCustomer(data: NewCustomerData): Promise<void> {
  const phoneLine = data.phone
    ? `\n📞 Telefon: <b>${data.phone}</b>`
    : "";
  const sourceLine = data.source
    ? `\n🔗 Źródło: <b>${data.source}</b>`
    : "";

  const message =
    `🆕 <b>NOWY KLIENT</b>\n` +
    `${line()}\n` +
    `👤 Imię i nazwisko: <b>${data.name}</b>\n` +
    `📧 Email: <b>${data.email}</b>` +
    phoneLine +
    sourceLine +
    `\n🕐 Rejestracja: <b>${data.registeredAt}</b>`;

  await sendMessage({ type: "new_customer", message });
}

// ─── Helper: escapowanie HTML ─────────────────────────────────────────────────

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
