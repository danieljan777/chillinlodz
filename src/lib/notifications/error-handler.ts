/**
 * =============================================================================
 * Error Handler z powiadomieniem Telegram — chillinlodz.pl
 * =============================================================================
 * Plik: lib/notifications/error-handler.ts
 *
 * Użycie w API Route:
 *   export async function POST(req: Request) {
 *     return withErrorNotification("api/bookings/create", async () => {
 *       // Twoja logika...
 *     });
 *   }
 *
 * Użycie w Server Action:
 *   export async function createBooking(data: BookingFormData) {
 *     return withErrorNotification("Server Action: createBooking", async () => {
 *       // Twoja logika...
 *     });
 *   }
 * =============================================================================
 */

import { notifyServerError } from "./telegram";

/**
 * Opakowuje dowolną funkcję async — w razie błędu wysyła powiadomienie Telegram,
 * a następnie re-throwuje wyjątek (nie tłumi błędu).
 */
export async function withErrorNotification<T>(
  location: string,
  fn: () => Promise<T>,
  extra?: Record<string, unknown>
): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error));

    // Wysyłamy powiadomienie, ale nie czekamy — nie blokujemy re-throwa
    notifyServerError({
      location,
      error: err.message,
      stack: err.stack,
      extra,
    }).catch(console.error);

    throw error;
  }
}
