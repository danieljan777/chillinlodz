import type { Reservation } from "@/lib/hostify";
import { normalizePolishPhone, isPolishMobile } from "@/lib/phone";

/**
 * Customer — gość zagregowany z wielu rezerwacji (dedupe po phone/email).
 *
 * Klucz dedupe: znormalizowany phone, fallback na email, fallback na
 * `name#firstReservationId` (gdy nie ma żadnego unikalnego ID).
 */
export interface Customer {
  /** Klucz unikalny gościa (do dedupe) */
  key: string;
  firstName: string;
  lastName: string;
  email: string | null;
  /** Wartość znormalizowana, np. "+48600123456". Null jeśli brak / błędny. */
  phoneNormalized: string | null;
  /** Surowa wartość z Hostify (oryginalna, dla weryfikacji ręcznej). */
  phoneRaw: string | null;
  /** Czy numer to polska komórka (kandydat do SMS). */
  isPolishMobile: boolean;
  /** Liczba rezerwacji tego gościa. */
  reservationCount: number;
  /** Suma wydanych pieniędzy (PLN). */
  totalSpent: number;
  /** Daty: pierwszej i ostatniej rezerwacji. */
  firstStay: string | null;
  lastStay: string | null;
  /** Źródła pochodzenia (dla tagowania): np. ["Direct booking", "Booking.com"]. */
  sources: string[];
}

export function aggregateCustomers(reservations: Reservation[]): Customer[] {
  const map = new Map<string, Customer>();

  for (const r of reservations) {
    const phoneNormalized = normalizePolishPhone(r.phone);
    const isMobile = isPolishMobile(phoneNormalized);

    // Klucz dedupe: phoneNormalized > email > name+id
    const key =
      phoneNormalized ||
      r.email?.toLowerCase() ||
      `${r.firstName}-${r.lastName}-${r.id}`.toLowerCase();

    const existing = map.get(key);
    if (existing) {
      // Aktualizujemy agregaty.
      existing.reservationCount += 1;
      existing.totalSpent += r.totalPrice;
      if (r.checkIn) {
        if (!existing.firstStay || r.checkIn < existing.firstStay) {
          existing.firstStay = r.checkIn;
        }
        if (!existing.lastStay || r.checkIn > existing.lastStay) {
          existing.lastStay = r.checkIn;
        }
      }
      if (r.source && !existing.sources.includes(r.source)) {
        existing.sources.push(r.source);
      }
      // Wzbogacamy danymi jeśli były puste.
      if (!existing.email && r.email) existing.email = r.email;
      if (!existing.phoneNormalized && phoneNormalized) {
        existing.phoneNormalized = phoneNormalized;
        existing.phoneRaw = r.phone;
        existing.isPolishMobile = isMobile;
      }
      if (!existing.firstName && r.firstName) existing.firstName = r.firstName;
      if (!existing.lastName && r.lastName) existing.lastName = r.lastName;
    } else {
      map.set(key, {
        key,
        firstName: r.firstName,
        lastName: r.lastName,
        email: r.email,
        phoneNormalized,
        phoneRaw: r.phone,
        isPolishMobile: isMobile,
        reservationCount: 1,
        totalSpent: r.totalPrice,
        firstStay: r.checkIn,
        lastStay: r.checkIn,
        sources: r.source ? [r.source] : [],
      });
    }
  }

  // Sort: najwięcej rezerwacji → najmniej (lojalni najwyżej).
  return Array.from(map.values()).sort(
    (a, b) => b.reservationCount - a.reservationCount
  );
}

export interface CustomerStats {
  /** Wszystkie rezerwacje surowe. */
  totalReservations: number;
  /** Unikalni goście po dedupe. */
  totalCustomers: number;
  /** Z dowolnym numerem telefonu (po normalizacji). */
  withPhone: number;
  /** Z polską komórką (kandydaci na SMS). */
  smsable: number;
  /** Z emailem. */
  withEmail: number;
  /** Z OBOMA — phone PL + email. */
  withBoth: number;
  /** Sumaryczny przychód od wszystkich klientów. */
  totalRevenue: number;
  /** Goście którzy zarezerwowali więcej niż raz (lojalni). */
  returning: number;
  /** Szacowany koszt SMS przy 0.10 PLN/SMS. */
  estimatedSmsCost: number;
}

export function computeStats(
  reservations: Reservation[],
  customers: Customer[]
): CustomerStats {
  const SMS_PRICE_PLN = 0.1;

  const withPhone = customers.filter((c) => c.phoneNormalized).length;
  const smsable = customers.filter((c) => c.isPolishMobile).length;
  const withEmail = customers.filter((c) => c.email).length;
  const withBoth = customers.filter(
    (c) => c.isPolishMobile && c.email
  ).length;
  const totalRevenue = customers.reduce((s, c) => s + c.totalSpent, 0);
  const returning = customers.filter((c) => c.reservationCount > 1).length;

  return {
    totalReservations: reservations.length,
    totalCustomers: customers.length,
    withPhone,
    smsable,
    withEmail,
    withBoth,
    totalRevenue,
    returning,
    estimatedSmsCost: Math.round(smsable * SMS_PRICE_PLN * 100) / 100,
  };
}
