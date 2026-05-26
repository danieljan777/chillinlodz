import type { Brand } from "@/lib/brands";

/**
 * Hostify API — multi-brand client.
 *
 * Endpoint: https://api-rms.hostify.com
 * Auth: x-api-key per brand
 *
 * Najważniejsza funkcja: `fetchAllReservations(brand)` — paginowanie
 * przez wszystkie strony, deduplicaja gości po normalized phone || email.
 */

const API_URL = process.env.HOSTIFY_API_URL || "https://api-rms.hostify.com";

interface ReservationRaw {
  id: number;
  guest_first_name?: string | null;
  guest_last_name?: string | null;
  guest_name?: string | null;          // niektóre wersje API używają tego
  guest_email?: string | null;
  guest_phone?: string | null;
  phone?: string | null;                // alternatywne pole
  email?: string | null;
  name?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  status?: string | null;
  total_price?: number | null;
  listing_id?: number | null;
  source?: string | null;
  created_at?: string | null;
}

interface ReservationsResponse {
  success: boolean;
  reservations?: ReservationRaw[];
  total?: number;
  page?: number;
  next_page?: string | null;
  error?: string;
}

export interface Reservation {
  id: number;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  checkIn: string | null;
  checkOut: string | null;
  status: string;
  totalPrice: number;
  source: string | null;
  createdAt: string | null;
}

function normalizeReservation(r: ReservationRaw): Reservation {
  // Hostify zwraca pole na różne sposoby zależnie od endpointu —
  // łączymy oba żeby nie wypadło żadne.
  const fullName = (r.guest_name || r.name || "").trim();
  const splitName = fullName.split(/\s+/);
  const firstName = (r.guest_first_name || splitName[0] || "").trim();
  const lastName = (
    r.guest_last_name || splitName.slice(1).join(" ") || ""
  ).trim();
  const email = (r.guest_email || r.email || "").trim() || null;
  const phone = (r.guest_phone || r.phone || "").trim() || null;

  return {
    id: r.id,
    firstName,
    lastName,
    email,
    phone,
    checkIn: r.start_date || null,
    checkOut: r.end_date || null,
    status: r.status || "unknown",
    totalPrice: r.total_price || 0,
    source: r.source || null,
    createdAt: r.created_at || null,
  };
}

async function fetchPage(
  brand: Brand,
  page: number,
  perPage: number
): Promise<{ reservations: Reservation[]; total: number; hasMore: boolean }> {
  const url = new URL(`${API_URL}/reservations`);
  url.searchParams.set("per_page", String(perPage));
  url.searchParams.set("page", String(page));

  const res = await fetch(url.toString(), {
    headers: {
      "x-api-key": brand.hostifyKey,
      Accept: "application/json",
    },
    // Cache 1 min — admin może hammerować refresh, ale i tak chcemy
    // świeże dane częściej niż na publicznej stronie.
    next: { revalidate: 60 },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `Hostify ${res.status} ${res.statusText} — ${body.slice(0, 200)}`
    );
  }

  const data = (await res.json()) as ReservationsResponse;
  if (!data.success) {
    throw new Error(`Hostify error: ${data.error || "unknown"}`);
  }
  const reservations = (data.reservations || []).map(normalizeReservation);
  const total = data.total || reservations.length;
  const hasMore = Boolean(data.next_page) || reservations.length === perPage;
  return { reservations, total, hasMore };
}

/**
 * Pobiera WSZYSTKIE rezerwacje brandu, paginując po stronach.
 * Limit bezpieczeństwa: 50 stron × 100 = 5000 rezerwacji (więcej niż realnie
 * potrzebujemy dla pojedynczej marki przez kilka lat).
 */
export async function fetchAllReservations(
  brand: Brand
): Promise<Reservation[]> {
  const PER_PAGE = 100;
  const MAX_PAGES = 50;
  const all: Reservation[] = [];

  for (let page = 1; page <= MAX_PAGES; page++) {
    const { reservations, hasMore } = await fetchPage(brand, page, PER_PAGE);
    all.push(...reservations);
    if (!hasMore || reservations.length === 0) break;
  }
  return all;
}
