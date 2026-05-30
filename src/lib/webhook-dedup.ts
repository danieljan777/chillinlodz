/**
 * Webhook idempotency / deduplication.
 *
 * Stripe gwarantuje at-least-once delivery — ten sam event może przyjść
 * 2-3 razy (retry sieciowy, restart procesu Passenger, ręczny replay
 * z Dashboardu Stripe). Ten moduł zapewnia że event z danym `event.id`
 * zostanie przetworzony tylko raz na status terminalny ('ok' lub 'skipped').
 *
 * Logika:
 *   1. Pierwsze przyjęcie → INSERT z status='received', zwraca 'first'.
 *   2. Retry po naszym 500 (status='received' lub 'error') → zwraca 'retry'.
 *   3. True duplikat (status='ok' lub 'skipped') → zwraca 'completed' (POMIŃ).
 *
 * Schemat tabeli `webhook_events` jest w `scripts/init-db.mjs`. Aplikuj go
 * przez `node scripts/init-db.mjs` przed pierwszym deploy zmian.
 *
 * Powiązane dokumenty:
 *   - 06_Webhook_Specification.md §4 (Płatności Stripe)
 *   - 07_Bezpieczenstwo_i_PCI.md §5 (weryfikacja sygnatury, kontekst)
 */

import { getDb } from "./db";

/** Rezultat funkcji markEventReceived — decyduje czy procesować dalej. */
export type DedupResult = "first" | "retry" | "completed";

/** Statusy w kolumnie `webhook_events.status`. */
export type EventStatus = "received" | "ok" | "error" | "skipped";

interface StatusRow {
  status: EventStatus;
}

/**
 * Atomowo zapisz event w bazie i zwróć status deduplikacji.
 *
 * @param eventId    Stripe event.id (`evt_xxxxx`)
 * @param eventType  Stripe event.type (np. `payment_intent.succeeded`)
 * @param payload    Opcjonalne event.data — zostanie zserializowane do JSON
 *                   i zapisane w kolumnie `payload` (max ~100KB).
 *
 * @returns
 *   - `'first'`     — pierwsze przyjęcie eventu, PROCESUJ
 *   - `'retry'`     — był wcześniej (status `received` lub `error`), PROCESUJ ponownie
 *                     (typowo Stripe retry po naszym 5xx)
 *   - `'completed'` — już zakończony pomyślnie (`ok` lub `skipped`), POMIŃ
 */
export function markEventReceived(
  eventId: string,
  eventType: string,
  payload?: unknown
): DedupResult {
  const db = getDb();
  const now = Date.now();

  // Atomowy INSERT OR IGNORE — przy równoległym wywołaniu wygra tylko jeden wątek.
  // Pozostałe widzą `changes === 0` i przechodzą do gałęzi sprawdzenia statusu.
  const payloadJson = payload
    ? JSON.stringify(payload).slice(0, 100_000) // hard cap, ochrona przed gigantycznymi eventami
    : null;

  const inserted = db
    .prepare(
      `INSERT OR IGNORE INTO webhook_events
         (event_id, event_type, received_at, status, payload)
       VALUES (?, ?, ?, 'received', ?)`
    )
    .run(eventId, eventType, now, payloadJson);

  if (inserted.changes > 0) {
    return "first";
  }

  // Wiersz już istniał — sprawdzamy obecny status, by zdecydować retry vs completed.
  const row = db
    .prepare(`SELECT status FROM webhook_events WHERE event_id = ?`)
    .get(eventId) as StatusRow | undefined;

  if (!row) {
    // Bardzo nieprawdopodobny race (DELETE między INSERT a SELECT — np. ręczny
    // cleanup) — defensywnie traktujemy jak 'first', co najwyżej ponownie zrobimy
    // tę samą pracę (idempotentne handler'y to obsłużą).
    console.warn(
      `[webhook-dedup] event ${eventId} INSERT failed (changes=0) but row not found — treating as 'first'`
    );
    return "first";
  }

  if (row.status === "ok" || row.status === "skipped") {
    return "completed";
  }

  // 'received' (poprzednie wywołanie crashnęło przed UPDATE) lub 'error'
  // (poprzednie wywołanie zwróciło 500 i Stripe ponawia) → procesuj ponownie.
  return "retry";
}

/**
 * Zaktualizuj status eventu po zakończeniu business logic.
 *
 * @param eventId   Stripe event.id
 * @param status    `'ok'` — sukces; `'error'` — porażka (caller wraca 5xx → Stripe retry);
 *                  `'skipped'` — pominięte celowo (test event, inny brand, brak metadata)
 * @param errorMsg  Opcjonalny komunikat błędu (zapisywany w `error_msg`)
 */
export function markEventProcessed(
  eventId: string,
  status: "ok" | "error" | "skipped",
  errorMsg?: string
): void {
  const db = getDb();
  db.prepare(
    `UPDATE webhook_events
        SET processed_at = ?, status = ?, error_msg = ?
      WHERE event_id = ?`
  ).run(Date.now(), status, errorMsg ?? null, eventId);
}

/**
 * Cross-event dedup po `bookingId` (migracja 2026-05-28 Embedded Checkout).
 *
 * Po migracji na Checkout Sessions, Stripe wysyła DWA eventy dla każdej
 * udanej rezerwacji:
 *   1. `checkout.session.completed` (PRIMARY — webhook tworzy rezerwację + email)
 *   2. `payment_intent.succeeded` (LEGACY safety net)
 *
 * `markEventReceived` deduplikuje TYLKO po `event.id` — więc oba eventy
 * (różne event.id) przeszłyby do handlerów = DUPLIKATY emaili + DUPLIKAT
 * Hostify reservation create.
 *
 * Ten helper rozwiązuje problem cross-event:
 *   - W handler `payment_intent.succeeded` PRZED business logic wywołaj
 *     `hasProcessedSessionEventForBooking(bookingId)`
 *   - Jeśli `true` → mark current event as 'skipped' + return 200 (no duplicate work)
 *   - Jeśli `false` → procesuj normalnie (safety net path — gdy session.completed
 *     nie dotarł z jakiegoś powodu)
 *
 * Implementacja: SQL LIKE na kolumnie `payload` (JSON event.data zawiera
 * session.metadata.bookingId jako sub-string `"bookingId":"CHIL-..."`).
 * Payload jest cięty do 100KB w markEventReceived — typowy event Stripe
 * ma ~5-15KB więc bookingId zawsze się mieści.
 */
export function hasProcessedSessionEventForBooking(bookingId: string): boolean {
  if (!bookingId || !bookingId.trim()) return false;

  const db = getDb();
  // Eskapujemy znaki specjalne LIKE (% i _) na wszelki wypadek — bookingId
  // ma format CHIL-YYYY-NNNNN więc realnie ich nie ma, ale defensive.
  const safeBookingId = bookingId.replace(/[%_\\]/g, "\\$&");
  const pattern = `%"bookingId":"${safeBookingId}"%`;

  const row = db
    .prepare(
      `SELECT 1 as found
         FROM webhook_events
        WHERE event_type = 'checkout.session.completed'
          AND status = 'ok'
          AND payload LIKE ? ESCAPE '\\'
        LIMIT 1`
    )
    .get(pattern) as { found: number } | undefined;

  return !!row;
}

/**
 * Atomowo zarezerwuj prawo do stworzenia rezerwacji Hostify dla danego bookingId.
 *
 * Rozwiązuje race condition: Stripe wysyła checkout.session.completed i
 * payment_intent.succeeded jednocześnie. Oba mają różne event.id, więc
 * markEventReceived() ich nie deduplikuje. Jeśli oba dotrą zanim handler
 * skończy pracę (okno = czas Hostify API call ~1-3s), oba workery Passenger
 * mogą wywołać createHostifyReservation → dwie rezerwacje dla jednego klienta.
 *
 * SQLite serializuje zapisy — INSERT OR IGNORE na PRIMARY KEY booking_id
 * gwarantuje że tylko jeden INSERT wygra niezależnie od liczby workerów.
 *
 * @returns true  — ten wątek wygrał INSERT → może wywołać Hostify
 * @returns false — bookingId już zajęty przez inny event → pomiń Hostify
 */
export function claimBookingProcessing(
  bookingId: string,
  eventId: string,
  eventType: string
): boolean {
  const db = getDb();
  const result = db
    .prepare(
      `INSERT OR IGNORE INTO processed_bookings
         (booking_id, event_id, event_type, processed_at)
       VALUES (?, ?, ?, ?)`
    )
    .run(bookingId, eventId, eventType, Date.now());
  return result.changes > 0;
}

/**
 * Zapisz hostify_res_id po pomyślnym stworzeniu rezerwacji w Hostify.
 * Uzupełnia rekord utworzony przez claimBookingProcessing().
 *
 * @param bookingId    Nasze bookingId (CHIL-YYYY-NNNNN)
 * @param hostifyResId ID rezerwacji zwrócone przez Hostify API (może być null przy błędzie)
 */
export function setBookingHostifyId(
  bookingId: string,
  hostifyResId: string | number | null
): void {
  const db = getDb();
  db.prepare(
    `UPDATE processed_bookings SET hostify_res_id = ? WHERE booking_id = ?`
  ).run(hostifyResId != null ? String(hostifyResId) : null, bookingId);
}

/**
 * Diagnostyka — agregat eventów z ostatnich N dni.
 * Przydatne do panelu admin oraz CLI sanity check po deploy.
 */
export function getRecentWebhookStats(days: number = 7): Array<{
  event_type: string;
  status: EventStatus;
  count: number;
}> {
  const since = Date.now() - days * 24 * 60 * 60 * 1000;
  const db = getDb();
  return db
    .prepare(
      `SELECT event_type, status, COUNT(*) as count
         FROM webhook_events
        WHERE received_at >= ?
        GROUP BY event_type, status
        ORDER BY count DESC`
    )
    .all(since) as Array<{
    event_type: string;
    status: EventStatus;
    count: number;
  }>;
}
