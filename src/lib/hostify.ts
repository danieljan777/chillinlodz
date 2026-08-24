import { unstable_cache } from "next/cache";
import {
  hiddenUnitIds,
  groupBookableIds,
  type MultiUnitGroup,
} from "./multi-unit";

/**
 * Hostify API Integration Layer
 *
 * Endpoint: https://api-rms.hostify.com
 * Auth header: x-api-key: <KEY>
 *
 * Generate the API key in your Hostify panel:
 *   go.hostify.pl → Settings → API → Generate API Key
 * IMPORTANT: copy ONLY the token (the random alphanumeric part),
 * NOT the longer base64-encoded string with `-account_id-user_id` suffix.
 *
 * Docs: https://us.hostify.com/docs
 */

const HOSTIFY_API_URL =
  process.env.HOSTIFY_API_URL || "https://api-rms.hostify.com";
const HOSTIFY_API_KEY = process.env.HOSTIFY_API_KEY || "";

// ─── Mappingi lokalne — declarative whitelist apartamentów ────────

/**
 * Mapowanie slug → Hostify Listing ID dla apartamentów chillinlodz.pl.
 *
 * Wcześniej slugi były generowane dynamicznie przez `slugify(name)` z nazwy
 * Hostify — to powodowało że strona pokazywała WSZYSTKIE listings z konta
 * Hostify (w tym 2 pietryny, ghost listings, duplikaty channels). Dodanie
 * mappingu daje declarative whitelist: pokazujemy TYLKO te apartamenty
 * które są tutaj wpisane.
 *
 * Korzyści:
 *   1. Stabilne URL — slug nie zmienia się gdy edytujesz nazwę w Hostify
 *   2. Filter pietryny + duplikatów + nieaktywnych — automatyczny
 *   3. Możesz świadomie skracać długie slugi dla SEO (z 301 redirect)
 *   4. Łatwo dodać kolejne mappingi (SLUG_TO_EVIDENCJA_NUMBER, etc.)
 *
 * Dodanie nowego apartamentu:
 *   1. Wpisz w Hostify, otrzymaj Listing ID (np. 700099999)
 *   2. Dodaj wpis tutaj: "twoj-slug": "700099999"
 *   3. Deploy
 *
 * Slugi wygenerowane na bazie obecnych nazw Hostify (zachowana zgodność
 * z URL-ami pre-mapping dla SEO continuity). Wyjątek: `piotrkowska-77`
 * skrócony z 89-znakowego oryginału + 301 redirect w `next.config.ts`.
 *
 * Konflikt: dwa Targowa 53B w Hostify (700039121 + 700039126) — drugiemu
 * dajemy slug `targowa-53b-2` żeby były dostępne osobno.
 */
const SLUG_TO_HOSTIFY_ID: Record<string, string> = {
  "apartament-serce-lodzi":                              "700038923",
  "obywatelska-lotnisko-airport-parking-balkon-z-widokiem-klima": "700039014",
  "ksiezy-mlyn-retreat-centrum-parking":                 "700039015",
  "manufaktura-orientarium-quiet-app":                   "700039020",
  "manufaktura-old-jewish-district2":                    "700039023",
  "million-lights-park-residence-central-lodz-parking":  "700039024",
  "off-piotrkowska-spot":                                "700039025",
  // Skrócony slug — oryginalny 89 znaków, 301 redirect w next.config.ts
  "piotrkowska-77":                                      "700039026",
  "photo-and-video-old-factory-view":                    "700039028",
  "piotrkowska-50-narutowicza-five-room-elite-enclave-new-listing": "700039029",
  "piotrkowska-green-quiet-spot":                        "700039032",
  "piotrkowska-mainstreet-secure":                       "700039034",
  "historic-residence-pomorska-ii-7":                    "700039036",
  "targowa-53-green-central":                            "700039038",
  "targowa-53b":                                         "700039121",
  // Drugi Targowa 53B w Hostify — żeby uniknąć konfliktu slug, daję suffix `-2`
  "targowa-53b-2":                                       "700039126",
  "space-age-residence":                                 "700039301",
  "targowa-luxury-3-bedroom-apartment-free-parking":     "700052399",
  "monopolis-active-studio-gym-parking":                 "700064276",
  "wolczanska-222-3-bedroom-apartment-parking":          "700064287",

  // ── Pietryna Apartments (cross-promoted z pietrynaapartments.pl) ──
  // Daniel jest właścicielem obu portali — chillinlodz.pl pełni rolę
  // agregatora WSZYSTKICH apartamentów, w tym pietryny które mają
  // osobny portal. Krótkie stabilne slugi (decyzja 2026-05-21) zamiast
  // dynamicznych 90+ znakowych z slugify("Pietryna Apartments -
  // Private Sauna & Jacuzzi - Centrum, Piotrkowska 103A").
  "pietryna-103a":                                       "700052613",
  "pietryna-103b":                                       "700052615",
};

/** Reverse map: Hostify ID (string) → slug (do szybkiego lookup w toListing). */
const HOSTIFY_ID_TO_SLUG: Record<string, string> = Object.fromEntries(
  Object.entries(SLUG_TO_HOSTIFY_ID).map(([slug, id]) => [id, slug])
);

/**
 * Mapowanie slug → numer ewidencyjny apartamentu (wpis do polskiej ewidencji
 * obiektów świadczących usługi hotelarskie m. Łodzi — od V/2026).
 *
 * Każdy obiekt krótkoterminowego najmu MUSI być wpisany w ewidencji UM Łodzi
 * i mieć unikatowy numer. Wpis na stronie apartamentu jest wymagany prawnie
 * (jawne wyświetlanie). UI: dyskretna linijka pod adresem w sekcji "Lokalizacja".
 *
 * Pusta wartość ("" lub brak klucza) → numer NIE wyświetla się (klient nic
 * nie widzi, kod gracefully degraduje).
 *
 * Wypełnianie: gdy dostaniesz numery z urzędu, wpisz tutaj per slug.
 * Format zwykle: "EOH/2026/XXX" lub podobny — sprawdź na decyzji urzędu.
 */
const SLUG_TO_EVIDENCJA_NUMBER: Record<string, string> = {
  // "apartament-serce-lodzi": "EOH/2026/XXX",
  // (uzupełnij gdy dostaniesz numery z UM Łodzi)
};

// ─── Types (what the rest of the app expects) ─────────────────────

/**
 * Pojedyncza recenzja z BCom (Booking.com) — zagregowana per parent_listing_id
 * w `fetchAllBcomRatings`. Pole `text` może być pustym stringiem (recenzja
 * sama z gwiazdkami bez komentarza); te są filtrowane przed zapisaniem.
 */
export interface BcomReview {
  id: number;
  /** 1-10 BCom scale (Booking.com native). UI dzieli na 10 jeśli chce procenta. */
  rating: number;
  text: string;
  guestName: string;
  /** YYYY-MM-DD lub pusty string gdy data niedostępna. */
  date: string;
}

export interface Listing {
  id: string;
  name: string;
  slug: string;
  description: string;
  shortDescription: string;
  address: {
    street: string;
    city: string;
    zip: string;
    lat: number;
    lng: number;
  };
  images: { url: string; caption?: string }[];
  amenities: string[];
  maxGuests: number;
  guestsIncluded: number;
  bedrooms: number;
  bathrooms: number;
  /** Powierzchnia lokalu (z Hostify pole `area`). Undefined gdy nie ustawiona. */
  area?: number;
  /** Jednostka powierzchni — "meter" (m²) lub "feet" (ft²). Default: meter. */
  areaUnit?: "meter" | "feet";
  /** Per-night price already including markup/season — value Hostify shows to guests. */
  basePrice: number;
  cleaningFee: number;
  /** Price per extra guest beyond `guestsIncluded`, per night. */
  extraPersonFee: number;
  currency: string;
  /** Average guest rating (e.g. 4.92). Undefined if no reviews yet. */
  rating?: number;
  /** Number of reviews backing the rating. */
  reviewsCount?: number;
  /** Pełne recenzje BCom z tekstem, imieniem, datą.
   *  Wypełniane TYLKO przez `getListingBySlug` (na detail page).
   *  Pominięte w `getListings` żeby nie ładować ~600 recenzji w liście. */
  reviews?: BcomReview[];
  /**
   * Czy apartament przyjmuje dzieci — pole `children_allowed` z Hostify API
   * (1 = tak, 0 = nie). Używane przez filtr "Dla rodzin" w ApartmentsBrowser.
   * Uzupełnia detekcję po słowach kluczowych w amenities (np. łóżeczko,
   * krzesełko) — jest bardziej wiarygodne bo pochodzi bezpośrednio od operatora.
   */
  childrenAllowed?: boolean;
  /**
   * Czy apartament ma self check-in (lockbox, keypad, smartlock).
   * Pochodzi z pola `check_in_option_category` w Hostify API.
   * Automatycznie aktualizuje się gdy operator zmieni typ check-in w Hostify.
   */
  selfCheckin?: boolean;
  /**
   * Numer wpisu do polskiej ewidencji obiektów świadczących usługi hotelarskie
   * (UM Łodzi, od V/2026). Pobierany z `SLUG_TO_EVIDENCJA_NUMBER` per apartament.
   *
   * Wymagany prawnie do jawnego wyświetlania na stronie obiektu.
   * UI: dyskretna linijka pod adresem (sekcja "Lokalizacja").
   *
   * Undefined gdy mapping pusty (apartament jeszcze nie zgłoszony do urzędu
   * lub Daniel jeszcze nie wpisał numeru) — wtedy UI sekcji nie wyświetla.
   */
  evidencjaNumber?: string;
}

export interface CalendarDay {
  date: string;
  status: "available" | "booked" | "blocked";
  price: number | null;
}

// ─── Raw shapes from Hostify (only fields we use) ─────────────────

interface HostifyListingRaw {
  id: number;
  channel_listing_id?: number;
  name: string;
  nickname?: string;
  default_daily_price?: number;
  /** Hostify's "current" per-night price — includes markup, seasonal rates, promotions. Prefer this over default_daily_price. */
  price?: number;
  cleaning_fee?: number;
  extra_person?: number;
  currency?: string;
  person_capacity?: number;
  guests_included?: number;
  bedrooms?: number;
  bathrooms?: number;
  beds?: number;
  area?: number;
  area_unit?: string; // "meter" | "feet"
  street?: string;
  city?: string;
  state?: string;
  country?: string;
  zipcode?: string;
  lat?: number;
  lng?: number;
  thumbnail_file?: string;
  is_listed?: number;
  service_pms?: number;
  min_nights?: number;
  max_nights?: number;
  /** 1 = children allowed, 0 = not allowed. Hostify integer flag. */
  children_allowed?: number;
  /** Hostify check-in type: "lockbox" | "keypad" | "smartlock" | "doorman" | "host" | null */
  check_in_option_category?: string | null;
  // populated only when include_related_objects=1 (single listing endpoint):
  photos?: {
    id: number;
    photo?: string;
    thumbnail?: string;
    thumbnail_file?: string;
    caption?: string;
  }[];
  amenities?: { id: number; name?: string; title?: string }[];
  description?: {
    name?: string;
    summary?: string;
    space?: string;
    notes?: string;
    house_rules?: string;
    neighborhood_overview?: string;
  };
  /** Hostify nests this object next to `listing` in single-listing endpoint;
   *  we copy it into the raw object during enrich so toListing() can read it. */
  rating_data?: {
    rating?: number;
    reviews?: number;
  };
}

interface HostifyListingsResponse {
  success: boolean;
  listings: HostifyListingRaw[];
  total: number;
  next_page?: string | null;
  page?: number;
}

/**
 * Hostify's GET /listings/<id> returns related objects (amenities, photos,
 * description, rooms, reviews, calendar, ...) as TOP-LEVEL siblings of
 * `listing` — NOT nested inside it. We pull the bits we need at this layer
 * and merge them into the listing object before mapping to our `Listing` type.
 */
interface HostifyListingResponse {
  success: boolean;
  listing: HostifyListingRaw;
  amenities?: { id: number; name?: string; title?: string }[];
  photos?: {
    id: number;
    photo?: string;
    thumbnail?: string;
    /** Some endpoints return `thumbnail_file` instead of `thumbnail`. */
    thumbnail_file?: string;
    caption?: string;
  }[];
  description?: {
    name?: string;
    summary?: string;
    space?: string;
    notes?: string;
    house_rules?: string;
    neighborhood_overview?: string;
  };
  /** Aggregated guest rating returned as a sibling of `listing`. */
  rating?: {
    rating?: number;
    reviews?: number;
    accuracy?: number;
    cleanliness?: number;
    communication?: number;
    location?: number;
    value?: number;
  };
}

interface HostifyCalendarResponse {
  success: boolean;
  listing_id: number;
  calendar: {
    id: number;
    date: string;
    status: "available" | "unavailable" | "booked";
    price?: number | null;
    currency?: string;
    note?: string | null;
  }[];
}

// ─── Generic request helper ───────────────────────────────────────

// ─── Ochrona przed przeciazeniem Hostify API ──────────────────────
//
// PROBLEM (zdiagnozowany 2026-08-24):
// /apartamenty?checkin=...&checkout=... odpalalo `Promise.all` po WSZYSTKICH
// apartamentach — przy zimnym cache to ~30 rownoleglych GET /calendar, a razem
// z getListings() (2 zadania na apartament) nawet ~85 polaczen naraz z jednego
// procesu Node na wspoldzielonym hostingu. Hostify czesc z nich odrzucal,
// `getCalendar` lapal wyjatek i zwracal [], a `getStayInfo`/`isAvailable`
// tlumaczyly "brak danych" na "termin zajety" → strona pokazywala
// "Brak dostepnych apartamentow dla wybranych terminow".
// Drugie wyszukanie dzialalo, bo udane odpowiedzi lezaly juz w Data Cache
// Next.js (revalidate: 300) i do Hostify szlo znacznie mniej zapytan.
//
// ROZWIAZANIE: twardy limit rownoleglosci + ponowienia z backoffem + timeout.
// Wszystkie trzy wartosci mozna nadpisac zmiennymi srodowiskowymi bez deployu.

/** Maks. liczba rownoleglych polaczen do api-rms.hostify.com. */
const HOSTIFY_MAX_CONCURRENCY = Math.max(
  1,
  Number(process.env.HOSTIFY_MAX_CONCURRENCY) || 6
);

/** Twardy timeout pojedynczego zadania w ms. 0 = wylacz AbortSignal. */
const HOSTIFY_TIMEOUT_MS = (() => {
  const raw = Number(process.env.HOSTIFY_TIMEOUT_MS ?? 10000);
  return Number.isFinite(raw) && raw >= 0 ? raw : 10000;
})();

/** Ile RAZY ponowic zadanie, ktore padlo z powodu 429/5xx/timeoutu/sieci. */
const HOSTIFY_MAX_RETRIES = (() => {
  const raw = Number(process.env.HOSTIFY_MAX_RETRIES ?? 3);
  return Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : 3;
})();

/** Statusy HTTP, przy ktorych ponowienie ma sens. */
const HOSTIFY_RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);

/** Blad Hostify z informacja, czy warto probowac ponownie. */
export class HostifyError extends Error {
  readonly status?: number;
  readonly retryable: boolean;
  constructor(message: string, status?: number, retryable = false) {
    super(message);
    this.name = "HostifyError";
    this.status = status;
    this.retryable = retryable;
  }
}

let hostifyInFlight = 0;
const hostifyQueue: Array<() => void> = [];

/** Zajmij slot w puli polaczen (czeka, gdy pula pelna). */
function acquireHostifySlot(): Promise<void> {
  if (hostifyInFlight < HOSTIFY_MAX_CONCURRENCY) {
    hostifyInFlight += 1;
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    hostifyQueue.push(() => {
      hostifyInFlight += 1;
      resolve();
    });
  });
}

/** Zwolnij slot i obudz pierwszego oczekujacego. */
function releaseHostifySlot(): void {
  hostifyInFlight -= 1;
  const next = hostifyQueue.shift();
  if (next) next();
}

const hostifySleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

async function hostifyGet<T>(
  endpoint: string,
  params?: Record<string, string | number>
): Promise<T> {
  if (!HOSTIFY_API_KEY) {
    throw new HostifyError(
      "HOSTIFY_API_KEY is empty. Set it in .env.local before calling the API."
    );
  }

  const url = new URL(
    endpoint.startsWith("http") ? endpoint : `${HOSTIFY_API_URL}${endpoint}`
  );
  if (params) {
    Object.entries(params).forEach(([k, v]) =>
      url.searchParams.set(k, String(v))
    );
  }
  const target = url.toString();

  let lastError: unknown;

  for (let attempt = 0; attempt <= HOSTIFY_MAX_RETRIES; attempt += 1) {
    if (attempt > 0) {
      // Backoff wykladniczy z jitterem: 300, 600, 1200 ms (max 2 s) + 0-250 ms.
      const backoff = Math.min(2000, 300 * 2 ** (attempt - 1));
      await hostifySleep(backoff + Math.floor(Math.random() * 250));
    }

    await acquireHostifySlot();
    try {
      const res = await fetch(target, {
        method: "GET",
        headers: {
          "x-api-key": HOSTIFY_API_KEY,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        ...(HOSTIFY_TIMEOUT_MS > 0
          ? { signal: AbortSignal.timeout(HOSTIFY_TIMEOUT_MS) }
          : {}),
        next: { revalidate: 300 }, // ISR: re-fetch at most every 5 min
      });

      if (res.ok) return (await res.json()) as T;

      const body = await res.text().catch(() => "");
      const httpError = new HostifyError(
        `Hostify API ${res.status} ${res.statusText} on ${endpoint} — ${body.slice(0, 200)}`,
        res.status,
        HOSTIFY_RETRYABLE_STATUS.has(res.status)
      );
      if (!httpError.retryable) throw httpError;
      lastError = httpError;
      console.warn(
        `[hostify] ${endpoint} → HTTP ${res.status}; proba ${attempt + 1}/${HOSTIFY_MAX_RETRIES + 1}`
      );
    } catch (err) {
      // 401/403/404 i inne trwale bledy — nie ma sensu ponawiac.
      if (err instanceof HostifyError && !err.retryable) throw err;
      lastError = err;
      const e = err as Error;
      console.warn(
        `[hostify] ${endpoint} → ${e.name}: ${e.message}; proba ${attempt + 1}/${HOSTIFY_MAX_RETRIES + 1}`
      );
    } finally {
      releaseHostifySlot();
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new HostifyError(`Hostify API failed on ${endpoint}`);
}

// ─── Helpers ───────────────────────────────────────────────────────

/** Generate a URL-safe slug from a (possibly Polish) listing name. */
function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // strip accents
    .replace(/ł/g, "l")
    .replace(/Ł/g, "l")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * EN→PL dictionary for the most common Hostify amenity names.
 * Keys are case-insensitive (we lowercase on lookup). Values are the polished
 * Polish labels we want to show on the site. If a name isn't in the map, we
 * fall back to capitalising the first letter of the original.
 */
const AMENITY_TRANSLATIONS: Record<string, string> = {
  // Internet & TV
  "wifi": "Wi-Fi",
  "wi-fi": "Wi-Fi",
  "wireless internet": "Wi-Fi",
  "free wireless internet": "Wi-Fi",
  "high speed internet access": "Szybki internet",
  "internet connection": "Internet",
  "ethernet connection": "Połączenie Ethernet",
  "tv": "Telewizor",
  "cable tv": "TV kablowa",
  "satellite tv": "TV satelitarna",
  "smart tv": "Smart TV",
  "3d smart tv": "Smart TV 3D",
  "tv 3d": "Telewizor 3D",
  "stereo": "Wieża stereo",
  "sound system": "System audio",

  // Climate
  "air conditioning": "Klimatyzacja",
  "air condition window": "Klimatyzacja okienna",
  "heating": "Ogrzewanie",
  "central heating": "Ogrzewanie centralne",
  "indoor fireplace": "Kominek",
  "wood burning fireplace": "Kominek opalany drewnem",
  "fan": "Wentylator",
  "ceiling fan": "Wentylator sufitowy",

  // Kitchen
  "kitchen": "Kuchnia",
  "kitchenette": "Aneks kuchenny",
  "full kitchen": "Pełna kuchnia",
  "shared kitchen": "Wspólna kuchnia",
  "coffee maker": "Ekspres do kawy",
  "espresso-machine": "Ekspres do kawy",
  "coffee": "Kawa",
  "kettle": "Czajnik",
  "electric kettle": "Czajnik elektryczny",
  "toaster": "Toster",
  "microwave": "Mikrofalówka",
  "oven": "Piekarnik",
  "stove": "Kuchenka",
  "cooking hob": "Płyta kuchenna",
  "cooker": "Kuchenka",
  "gas/electric hob": "Płyta gaz/elektryka",
  "refrigerator": "Lodówka",
  "fridge": "Lodówka",
  "fridge / freezer": "Lodówka z zamrażarką",
  "freezer": "Zamrażarka",
  "dishwasher": "Zmywarka",
  "dishes and silverware": "Naczynia i sztućce",
  "cooking basics": "Podstawowe akcesoria kuchenne",
  "wine glasses": "Kieliszki do wina",
  "plates": "Talerze",
  "pans": "Garnki",
  "dish rack": "Suszarka do naczyń",
  "dining area": "Część jadalna",
  "dining table": "Stół jadalny",
  "dining room": "Jadalnia",
  "blender": "Blender",
  "rice maker": "Garnek do ryżu",
  "bread maker": "Wypiekacz do chleba",
  "barbecue utensils": "Akcesoria do grilla",
  "bbq grill": "Grill",
  "outdoor kitchen": "Kuchnia plenerowa",

  // Bathroom
  "bathroom": "Łazienka",
  "en suite bathroom": "Łazienka prywatna",
  "shower": "Prysznic",
  "outdoor shower": "Prysznic zewnętrzny",
  "bathtub": "Wanna",
  "bath with shower": "Wanna z prysznicem",
  "whirlpool bath": "Wanna z hydromasażem",
  "hair dryer": "Suszarka do włosów",
  "shampoo": "Szampon",
  "body soap": "Mydło",
  "conditioner": "Odżywka",
  "shower gel": "Żel pod prysznic",
  "towels": "Ręczniki",
  "bed linen & towels": "Pościel i ręczniki",
  "toiletries": "Kosmetyki",
  "toilet": "WC",
  "bidet": "Bidet",
  "washbasin": "Umywalka",
  "bathrobes": "Szlafroki",

  // Bed
  "bed linens": "Pościel",
  "extra pillows and blankets": "Dodatkowe poduszki i koce",
  "double bed": "Łóżko dwuosobowe",
  "small double bed": "Łóżko małe dwuosobowe",
  "single bed": "Łóżko pojedyncze",
  "king size bed": "Łóżko king-size",
  "queen size bed": "Łóżko queen-size",
  "bunk bed": "Łóżko piętrowe",
  "sofa bed": "Rozkładana sofa",
  "sofabed": "Rozkładana sofa",
  "double sofa bed": "Rozkładana sofa dwuosobowa",
  "crib": "Łóżeczko dziecięce",
  "pull-out bed": "Łóżko rozkładane",
  "extra bed": "Dodatkowe łóżko",

  // Cleaning & laundry
  "iron": "Żelazko",
  "ironing board": "Deska do prasowania",
  "iron/ironing board on request": "Żelazko na życzenie",
  "washer": "Pralka",
  "washing machine": "Pralka",
  "dryer": "Suszarka do prania",
  "washer dryer": "Pralko-suszarka",
  "drying rack": "Suszarka do prania",
  "vacuum cleaner": "Odkurzacz",
  "cleaning before checkout": "Sprzątanie przed wymeldowaniem",
  "cleaning products": "Środki czystości",
  "house cleaning included": "Sprzątanie w cenie",

  // Parking
  "parking": "Parking",
  "free parking on premises": "Bezpłatny parking na terenie",
  "free parking on the street": "Bezpłatny parking na ulicy",
  "paid parking on premises": "Płatny parking na terenie",
  "paid parking on the street": "Płatny parking na ulicy",
  "paid parking off premises": "Płatny parking poza terenem",
  "free parking with garage": "Bezpłatny parking w garażu",
  "paid parking with garage": "Płatny parking w garażu",
  "underground parking": "Parking podziemny",
  "outdoor parking": "Parking zewnętrzny",
  "guarded parking": "Parking strzeżony",
  "private parking": "Parking prywatny",
  "valet parking": "Parking z obsługą",
  "on street parking": "Parking na ulicy",
  "garage": "Garaż",
  "ev charger": "Ładowarka EV",

  // Outdoor
  "balcony": "Balkon",
  "small balcony": "Mały balkon",
  "patio or balcony": "Taras lub balkon",
  "terrace": "Taras",
  "garden or backyard": "Ogród",
  "garden (private)": "Ogród prywatny",
  "patio": "Patio",
  "loggia": "Loggia",
  "veranda": "Weranda",
  "courtyard": "Dziedziniec",
  "rooftop access": "Dostęp do dachu",

  // Family & accessibility
  "family/kids friendly": "Przyjazne rodzinom",
  "high chair": "Krzesełko dziecięce",
  "children's books and toys": "Książki i zabawki dla dzieci",
  "outdoor playground": "Plac zabaw",
  "step-free access": "Bez schodów",
  "elevator in building": "Winda w budynku",
  "elevator": "Winda",
  "wheelchair access possible": "Dostęp dla wózków",

  // Safety
  "smoke detector": "Czujnik dymu",
  "smoke alarm": "Alarm dymowy",
  "carbon monoxide detector": "Czujnik czadu",
  "fire extinguisher": "Gaśnica",
  "first aid kit": "Apteczka",
  "deadbolt lock": "Zamek antywłamaniowy",
  "safe": "Sejf",
  "lockbox": "Skrytka na klucze",
  "smartlock": "Inteligentny zamek",
  "self check-in": "Samodzielne zameldowanie",
  "self check in/check out": "Samodzielne zameldowanie i wymeldowanie",
  "host checkin": "Powitanie przez gospodarza",
  "24 hour check-in": "Zameldowanie 24/7",
  "buzzer/wireless intercom": "Domofon",
  "keypad": "Klawiatura kodowa",
  "safety card": "Karta bezpieczeństwa",
  "security camera at entrance": "Kamera przy wejściu",
  "security system": "System alarmowy",

  // Furniture
  "desk": "Biurko",
  "chair": "Krzesło",
  "chairs": "Krzesła",
  "table": "Stół",
  "table and chairs": "Stół z krzesłami",
  "wardrobe": "Szafa",
  "built-in wardrobes": "Szafy wbudowane",
  "sofa": "Sofa",
  "armchair": "Fotel",
  "armchairs": "Fotele",
  "coffee table": "Stolik kawowy",
  "lamp": "Lampa",
  "reading lamps": "Lampki do czytania",
  "night table": "Szafka nocna",
  "night tables": "Szafki nocne",
  "chest of drawers": "Komoda",
  "shelves": "Półki",
  "mirror": "Lustro",

  // Workspace
  "laptop friendly workspace": "Miejsce do pracy",
  "dedicated workspace": "Wydzielone miejsce do pracy",
  "office": "Biuro",

  // Pool / Spa / Wellness
  "pool": "Basen",
  "swimming pool": "Basen",
  "indoor pool": "Basen wewnętrzny",
  "outdoor pool": "Basen zewnętrzny",
  "heated pool": "Basen podgrzewany",
  "private pool": "Basen prywatny",
  "communal pool": "Basen wspólny",
  "shared swimming pool": "Wspólny basen",
  "infinity pool": "Basen infinity",
  "rooftop pool": "Basen na dachu",
  "hot tub": "Jacuzzi",
  "jacuzzi": "Jacuzzi",
  "sauna": "Sauna",
  "private sauna": "Sauna prywatna",
  "spa": "SPA",
  "steam room": "Łaźnia parowa",
  "steam bath": "Łaźnia parowa",
  "gym": "Siłownia",
  "fitness room": "Siłownia",
  "fitness equipment": "Sprzęt fitness",
  "exercise equipment": "Sprzęt do ćwiczeń",

  // Smoking & pets
  "smoking allowed": "Można palić",
  "no smoking rooms/facilities": "Strefa bez palenia",
  "pets allowed": "Zwierzęta dozwolone",
  "pets are welcome": "Zwierzęta mile widziane",
  "no pets allowed": "Bez zwierząt",
  "pets live on this property": "Zwierzęta na terenie",
  "ask for pets": "Zwierzęta po uzgodnieniu",

  // Misc / general
  "essentials": "Podstawowe wyposażenie",
  "hangers": "Wieszaki",
  "long term stays allowed": "Pobyty długoterminowe",
  "luggage dropoff allowed": "Można zostawić bagaż",
  "luggage storage facilities": "Przechowalnia bagażu",
  "private entrance": "Osobne wejście",
  "private living room": "Prywatny salon",
  "lounge": "Salon",
  "lock on bedroom door": "Zamek w drzwiach sypialni",
  "single level home": "Jednopoziomowy",
  "hot water": "Ciepła woda",
  "trashcan": "Kosz na śmieci",
  "free cot in the apartment": "Łóżeczko dziecięce w apartamencie",
  "free cot on request": "Łóżeczko na życzenie",
  "concierge": "Konsjerż",
  "doorman": "Portier",
  "reception": "Recepcja",
  "24 hour front desk": "Recepcja 24/7",
  "luxury": "Luksus",
  "romantic": "Romantyczny",
  "historic": "Zabytkowy",
  "city view": "Widok na miasto",
  "garden view": "Widok na ogród",
  "park view": "Widok na park",
  "beach view": "Widok na plażę",
  "sea view": "Widok na morze",
  "mountain view": "Widok na góry",
  "river view": "Widok na rzekę",
  "landmark view": "Widok na zabytki",
  "downtown": "Centrum",
  "city center": "Centrum miasta",
};

/** Translate a single Hostify amenity to Polish (with capitalised fallback). */
function translateAmenity(name: string): string {
  if (!name) return name;
  const key = name.trim().toLowerCase();
  const hit = AMENITY_TRANSLATIONS[key];
  if (hit) return hit;
  // Fallback: capitalise the first letter, keep the rest lowercased.
  return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
}

/** Strip HTML tags Hostify often includes in description fields. */
function stripHtml(s?: string | null): string {
  if (!s) return "";
  return s
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Convert a Hostify raw listing to our app's Listing shape. */
function toListing(raw: HostifyListingRaw): Listing {
  // Pick best images source (photos[] when available, else thumbnail_file).
  /**
   * Hostify CDN trzyma 2 wersje obrazu:
   *   - "...HASH-md.jpg"   = thumbnail (~600px)  ← zwracany przez listing endpoint
   *   - "...HASH-full.jpg" = oryginał (1920+ px) ← potrzebny w lightboxie
   * Zamiana sufiksu daje pełnowymiarowy URL bez dodatkowego API call.
   */
  const toFullSize = (url: string): string =>
    url.replace(/-md\.(jpg|jpeg|png|webp)(\?.*)?$/i, "-full.$1$2");

  const images: { url: string; caption?: string }[] =
    raw.photos && raw.photos.length > 0
      ? raw.photos
          .map((p) => ({
            // Prefer high-res `photo`, fall back to either thumbnail variant
            // promoted to its full-size sibling.
            url: p.photo || toFullSize(p.thumbnail || p.thumbnail_file || ""),
            caption: p.caption,
          }))
          .filter((p) => p.url)
      : raw.thumbnail_file
        ? [{ url: toFullSize(raw.thumbnail_file) }]
        : [];

  // Description preferences: summary > space > nothing.
  const longDesc = stripHtml(
    raw.description?.summary || raw.description?.space || ""
  );
  // Short description: first ~140 chars, ended at a sentence/word boundary.
  const flat = longDesc.replace(/\s+/g, " ").trim();
  let short = flat.slice(0, 140);
  if (flat.length > 140) {
    const lastSpace = short.lastIndexOf(" ");
    if (lastSpace > 60) short = short.slice(0, lastSpace) + "…";
  }

  // Keep original English amenity names from Hostify (no translation).
  // Filters in ApartmentsBrowser.tsx match against original names directly.
  const amenities: string[] = Array.from(
    new Set(
      (raw.amenities || [])
        .map((a) => a.name || a.title || "")
        .filter(Boolean)
    )
  );

  return {
    id: String(raw.id),
    name: raw.name || raw.nickname || `Apartament ${raw.id}`,
    // Slug z deklaratywnego mappingu (stabilny, niezależny od nazwy w Hostify),
    // fallback do slugify(nickname || name) + "-" + id dla nowych apartamentów
    // spoza mappingu. Suffix ID gwarantuje unikalność nawet gdy dwa listingi
    // mają identyczną nazwę (np. dwa "Targowa 53B") — nickname jest unikalny
    // w Hostify, ale może być brzydki, więc bierzemy go jako bazę a ID jako
    // disambiguator. Zero ręcznej konfiguracji przy nowych apartamentach.
    slug:
      HOSTIFY_ID_TO_SLUG[String(raw.id)] ||
      `${slugify(raw.nickname || raw.name || "apartament")}-${raw.id}`,
    // Numer ewidencyjny per apartament (Sub-faza #9 — compliance UM Łodzi V/2026).
    // Lookup po slug (tylko dla apartamentów w mappingu — nowe dostaną undefined
    // dopóki Daniel nie wpisze numeru w SLUG_TO_EVIDENCJA_NUMBER).
    evidencjaNumber:
      SLUG_TO_EVIDENCJA_NUMBER[HOSTIFY_ID_TO_SLUG[String(raw.id)]] || undefined,
    description: longDesc || raw.name || "",
    shortDescription: short || raw.nickname || "",
    address: {
      street: raw.street || "",
      city: raw.city || "Łódź",
      zip: raw.zipcode || "",
      lat: typeof raw.lat === "number" ? raw.lat : 0,
      lng: typeof raw.lng === "number" ? raw.lng : 0,
    },
    images,
    amenities,
    maxGuests: raw.person_capacity || raw.guests_included || 2,
    guestsIncluded: raw.guests_included || 1,
    bedrooms: raw.bedrooms || 1,
    bathrooms: raw.bathrooms || 1,
    area: typeof raw.area === "number" && raw.area > 0 ? raw.area : undefined,
    areaUnit: raw.area_unit === "feet" ? "feet" : "meter",
    // Use Hostify's `default_daily_price` — Twoja cena bazowa z panelu,
    // bez markupów/promocji/sezonów. Strona pokazuje dokładnie tę kwotę.
    // Fallback na `price` tylko jeśli default_daily_price jest puste.
    basePrice: raw.default_daily_price ?? raw.price ?? 0,
    cleaningFee: raw.cleaning_fee ?? 0,
    extraPersonFee: raw.extra_person ?? 0,
    currency: raw.currency || "PLN",
    // children_allowed: 1 = dzieci dozwolone, 0 = niedozwolone.
    // Używane przez filtr "Dla rodzin" — bardziej wiarygodne niż detekcja
    // po słowach kluczowych w amenities (operatorzy często nie dodają
    // udogodnień "family/kids friendly" mimo że przyjmują dzieci).
    childrenAllowed: raw.children_allowed === 1,
    // selfCheckin: pochodzi z pola check_in_option_category w Hostify API.
    // Wartości oznaczające self check-in: "lockbox", "keypad", "smartlock".
    // Pole jest dostępne w /listings/{id}/guest_guide (pobierane przez enrich).
    selfCheckin: ["lockbox", "keypad", "smartlock"].includes(
      (raw.check_in_option_category || "").toLowerCase()
    ),
    // Rating: pochodzi z fetchAllBcomRatings() w getListings/getListingBySlug,
    // który agreguje recenzje z Booking.com (skala 1-10 → znormalizowana do 1-5).
    // Jeśli brak BCom reviews dla tego listingu → undefined → karta ukrywa gwiazdkę.
    rating:
      typeof raw.rating_data?.rating === "number" && raw.rating_data.rating > 0
        ? raw.rating_data.rating
        : undefined,
    reviewsCount:
      typeof raw.rating_data?.reviews === "number" && raw.rating_data.reviews > 0
        ? raw.rating_data.reviews
        : undefined,
  };
}

interface HostifyReviewsResponse {
  success?: boolean;
  reviews?: {
    id: number;
    listing_id: number;
    /** Set when the review belongs to a child unit of a multi-unit property.
     *  Aggregating per parent_listing_id makes reviews attach to the parent
     *  apartment that's actually visible on the public site. */
    parent_listing_id?: number | null;
    integration_id: number;
    /** Reservation ID, used to filter out reviews from CANCELLED reservations
     *  — Booking doesn't show them publicly but Hostify keeps them in API
     *  as administrative records. Without this filter the aggregated rating
     *  diverges from what guests see on Booking.com (potwierdzone 2026-05-29
     *  na przykładzie Wólczańska 222: 3 reviews u nas → 2 na Booking,
     *  trzecia była z anulowanej rezerwacji 701557886 rating=1). */
    reservation_id?: number | null;
    rating: number; // BCom: 1-10 scale, Airbnb: 1-5 scale
    // Faktyczne nazwy pól w Hostify API (zweryfikowane przez debug endpoint).
    /** Główny tekst recenzji (BCom: pozytywny komentarz). */
    comments?: string | null;
    /** Dodatkowy feedback (BCom: rzeczy do poprawy). Często null. */
    feedback?: string | null;
    improve_comments?: string | null;
    /** Per-category comments — wszystkie opcjonalne. */
    accuracy_comments?: string | null;
    clean_comments?: string | null;
    checkin_comments?: string | null;
    communication_comments?: string | null;
    location_comments?: string | null;
    value_comments?: string | null;
    love_comments?: string | null;
    /** ID gościa — łączymy z /guests endpoint po pobraniu nazwy. */
    guest_id?: number | null;
    /** Daty — używamy review_published_at (najbardziej miarodajne) z fallbackiem
     *  na `created`. Format ISO string ~19 znaków. */
    created?: string | null;
    review_published_at?: string | null;
  }[];
  total?: number;
}

// HostifyGuestsResponse interface usunięty (2026-05-30) — fetchGuestNames
// teraz czyta z lokalnej SQLite, bez direct API call. Logika fetch + parse
// (z defensive handling object/string dla pola `name`) jest w
// scripts/sync-hostify-cache.mjs.

/**
 * Fetch all Booking.com reviews and aggregate into a per-listing average.
 *
 * Auto-detects BCom integrations: Booking uses a 1-10 scale, Airbnb uses 1-5.
 * Any integration with `max(rating) > 5` is therefore a BCom-like channel.
 * This handles the case where the host has multiple BCom accounts (different
 * host emails) and avoids hardcoding integration IDs that change per account.
 *
 * Returned Map keeps native BCom 1-10 scale — the UI displays "9.40 (12)"
 * which is the format guests recognise from Booking.com.
 *
 * Paginates up to 10 pages × 200 = 2000 reviews; current dataset is ~516.
 */
type BcomRatingEntry = [
  number,
  { rating: number; reviewsCount: number; reviews: BcomReview[] }
];

/**
 * Internal — actually fetches Hostify and aggregates ratings.
 * Wrapped below by unstable_cache for cross-process deduplication.
 * Returns serializable Array (unstable_cache cannot persist Map directly).
 *
 * Każda entry zawiera teraz też pełną listę recenzji z tekstem (do
 * użycia na stronie apartamentu w `ReviewsSection`). Wszystkie review
 * obiekty są filtrowane przez:
 *   - rating > 0 (żeby nie zliczać uszkodzonych entries)
 *   - integration jest BCom (max rating > 5 w danej integracji)
 *   - dodatkowo dla `reviews[]`: text musi być niepusty (skip ratings
 *     bez komentarza, te są bezwartościowe wizualnie)
 */
/**
 * Pobiera Set<reservationId> z lokalnej SQLite cache (tabela `cancelled_reservations`).
 *
 * Tło: Hostify API jest "dumb" — żaden filter, field selector, ani date filter
 * nie działa (zweryfikowane 2026-05-30). /reservations zwraca pełne 100 × 88 pól
 * (~225 KB) per page. Konto chillinlodz ma 3030 rezerwacji = 31 pages × ~1.8s
 * = ~56s SAMEGO downloadu na każdy cache miss. Bez tej optymalizacji strona
 * apartamentu ładowała się 125 sekund (potwierdzone przez Daniela).
 *
 * Zamiast 31 API calls do Hostify, czytamy IDs z lokalnej SQLite tabeli
 * `cancelled_reservations` (1 SQL query, < 1ms). Tabela synchronizowana raz
 * dziennie przez vh.pl cron (3:00 noc, scripts/sync-hostify-cache.mjs).
 *
 * Daily lag akceptowalny — recenzje anulowanych rezerwacji pojawiają się
 * w Hostify z opóźnieniem, 24h sync interval nie ma wpływu na UX.
 *
 * Graceful degradation:
 *   - Pusta tabela (cron jeszcze nie wykonany lub brak DB) → pusty Set →
 *     agregacja uwzględni wszystkie reviews jak poprzednio (jak przed fix-em).
 *   - Błąd SQLite → log warning + pusty Set.
 */
function fetchCancelledReservationIds(): Set<number> {
  try {
    // Import dynamiczny — `./db` ciągnie better-sqlite3 (Node-only), nie chcemy
    // top-level import bo ten plik jest również używany w client code (Listing
    // type itp.). dynamic require działa tylko w server runtime.
    const { getDb } = require("./db") as typeof import("./db");
    const db = getDb();
    const rows = db
      .prepare("SELECT id FROM cancelled_reservations")
      .all() as Array<{ id: number }>;
    const set = new Set<number>(rows.map((r) => r.id));
    console.log(
      `[hostify] Loaded ${set.size} cancelled reservation IDs from local SQLite (< 1ms vs ~56s API)`
    );
    return set;
  } catch (e) {
    console.warn(
      "[hostify] Cannot load cancelled_reservations from SQLite — using empty set:",
      e
    );
    return new Set();
  }
}

async function _fetchAllBcomRatingsUncached(): Promise<BcomRatingEntry[]> {
  const result = new Map<
    number,
    { rating: number; reviewsCount: number; reviews: BcomReview[] }
  >();

  try {
    // Step 1 — fetch all reviews paginated.
    // We track BOTH listing_id and parent_listing_id because Hostify attaches
    // reviews to child units of multi-unit properties; we want them to roll
    // up to the parent listing that's actually shown on the public site.
    const allReviews: {
      id: number;
      listing_id: number;
      parent_listing_id: number | null;
      integration_id: number;
      rating: number;
      text: string;
      guestId: number | null;
      reservationId: number | null;
      date: string;
    }[] = [];
    let page = 1;
    const PER_PAGE = 200;
    const MAX_PAGES = 10;

    while (page <= MAX_PAGES) {
      const data = await hostifyGet<HostifyReviewsResponse>(
        `/reviews?per_page=${PER_PAGE}&page=${page}`
      );
      const reviews = data.reviews || [];
      for (const r of reviews) {
        if (typeof r.rating !== "number" || r.rating <= 0) continue;
        if (typeof r.listing_id !== "number") continue;
        // Główny tekst — `comments` (BCom positive comment), z fallbackami.
        // Niektóre recenzje mają tylko `feedback` lub `improve_comments`.
        const text = (
          r.comments ||
          r.feedback ||
          r.improve_comments ||
          r.love_comments ||
          ""
        ).trim();
        // Data — `review_published_at` jest najbardziej miarodajna,
        // fallback na `created`. Bierzemy pierwsze 10 znaków (YYYY-MM-DD).
        const dateRaw = (r.review_published_at || r.created || "").slice(0, 10);
        allReviews.push({
          id: r.id,
          listing_id: r.listing_id,
          parent_listing_id:
            typeof r.parent_listing_id === "number"
              ? r.parent_listing_id
              : null,
          integration_id: r.integration_id,
          rating: r.rating,
          text,
          guestId:
            typeof r.guest_id === "number" && r.guest_id > 0
              ? r.guest_id
              : null,
          reservationId:
            typeof r.reservation_id === "number" && r.reservation_id > 0
              ? r.reservation_id
              : null,
          date: dateRaw,
        });
      }
      if (reviews.length < PER_PAGE) break;
      page += 1;
    }

    // Step 1.5 — load guest_id → first_name z lokalnej SQLite cache.
    // Tabela `guest_names` synchronizowana przez vh.pl cron (scripts/sync-hostify-cache.mjs).
    // Bez tego cache strony ładowały się ~50s przez 27 API calls do Hostify /guests.
    const guestNames = fetchGuestNames();

    // Step 1.7 — load cancelled reservation IDs z lokalnej SQLite cache
    // (FIX 2026-05-29, optimized 2026-05-30).
    //
    // Booking.com NIE pokazuje publicznie reviews z anulowanych rezerwacji,
    // ale Hostify API zwraca je jako rekord administracyjny. Bez tego filtra
    // nasza średnia rozjeżdża się z publiczną na Booking (potwierdzone na
    // przykładzie Wólczańska 222).
    //
    // Tabela `cancelled_reservations` synchronizowana raz dziennie przez vh.pl
    // cron (scripts/sync-hostify-cache.mjs). Bez tego cache strony
    // ładowały się ~125s przez 31 API calls do Hostify. Teraz < 1ms.
    const cancelledReservationIds = fetchCancelledReservationIds();
    if (cancelledReservationIds.size > 0) {
      const cancelledCount = allReviews.filter(
        (r) =>
          r.reservationId !== null &&
          cancelledReservationIds.has(r.reservationId)
      ).length;
      if (cancelledCount > 0) {
        console.log(
          `[hostify] Filtering out ${cancelledCount} BCom reviews from cancelled reservations`
        );
      }
    } else {
      console.warn(
        "[hostify] ⚠ cancelled_reservations DB pusta — uruchom scripts/sync-hostify-cache.mjs " +
          "lub poczekaj na vh.pl cron 3:00 noc."
      );
    }

    // Step 2 — auto-detect BCom integrations: max rating > 5 ⇒ BCom (1-10 scale).
    const maxByIntegration = new Map<number, number>();
    for (const r of allReviews) {
      const cur = maxByIntegration.get(r.integration_id) || 0;
      if (r.rating > cur) maxByIntegration.set(r.integration_id, r.rating);
    }
    const bcomIntegrations = new Set<number>();
    for (const [iid, max] of maxByIntegration.entries()) {
      if (max > 5) bcomIntegrations.add(iid);
    }
    console.log(
      `[hostify] Detected ${bcomIntegrations.size} BCom integration(s):`,
      Array.from(bcomIntegrations)
    );

    // Step 3 — sum BCom reviews per listing.
    // KEY: roll up to parent_listing_id when present, because Hostify stores
    // BCom reviews against child units (e.g. 700038900) but our public site
    // shows only parents (e.g. 700039034 "Piotrkowska Mainstreet & Secure").
    // If parent_listing_id is missing, fall back to listing_id.
    // FIX 2026-05-29: pomijamy reviews z cancelled reservations żeby zgadzać
    // się z publiczną średnią Booking.com.
    const sumsByListing = new Map<number, { sum: number; count: number }>();
    for (const r of allReviews) {
      if (!bcomIntegrations.has(r.integration_id)) continue;
      if (
        r.reservationId !== null &&
        cancelledReservationIds.has(r.reservationId)
      )
        continue;
      const targetId = r.parent_listing_id ?? r.listing_id;
      const cur = sumsByListing.get(targetId) || { sum: 0, count: 0 };
      cur.sum += r.rating;
      cur.count += 1;
      sumsByListing.set(targetId, cur);
    }

    // Step 4a — agreguj recenzje z tekstem per parent listing.
    // Ten sam parent_listing_id rollup co w sumsByListing, plus filtr text != ""
    // + filtr cancelled reservations (FIX 2026-05-29).
    const reviewsByListing = new Map<number, BcomReview[]>();
    for (const r of allReviews) {
      if (!bcomIntegrations.has(r.integration_id)) continue;
      if (!r.text) continue; // pomijamy "samo gwiazdki"
      if (
        r.reservationId !== null &&
        cancelledReservationIds.has(r.reservationId)
      )
        continue;
      const targetId = r.parent_listing_id ?? r.listing_id;
      const list = reviewsByListing.get(targetId) || [];
      // Nazwa gościa — z mapy guest_id → first_name (osobny endpoint).
      // Fallback na "Gość" gdy nie znaleźliśmy.
      const guestName =
        (r.guestId && guestNames.get(r.guestId)) || "Gość";
      list.push({
        id: r.id,
        rating: r.rating,
        text: r.text,
        guestName,
        date: r.date,
      });
      reviewsByListing.set(targetId, list);
    }
    // Sortuj newest-first per listing.
    for (const list of reviewsByListing.values()) {
      list.sort((a, b) => b.date.localeCompare(a.date));
    }

    // Step 4b — finalna struktura: rating + count + reviews per listing.
    for (const [listingId, { sum, count }] of sumsByListing.entries()) {
      const avg10 = sum / count;
      result.set(listingId, {
        rating: Math.round(avg10 * 100) / 100, // 2 decimal places
        reviewsCount: count,
        reviews: reviewsByListing.get(listingId) || [],
      });
    }
    console.log(
      `[hostify] Aggregated BCom ratings for ${result.size} listing(s) (${allReviews.length} reviews total, ${Array.from(reviewsByListing.values()).flat().length} with text)`
    );
  } catch (e) {
    console.warn("[hostify] fetchAllBcomRatings failed:", e);
  }

  return Array.from(result.entries());
}

/**
 * Cross-process deduped version of the BCom rating aggregator.
 *
 * `unstable_cache` persists the result to .next/cache for `revalidate` seconds,
 * so during a build (where Next spawns multiple worker processes for static
 * generation), only the first worker actually hits Hostify; the rest read the
 * cached result. Logs `[hostify] Detected ...` therefore appear only once per
 * cache cycle.
 */
const _fetchAllBcomRatingsCached = unstable_cache(
  _fetchAllBcomRatingsUncached,
  ["hostify-bcom-ratings-v2-cancelled-filter"], // v2: 2026-05-29 dodany filtr cancelled reservations
  { revalidate: 300 } // 5 min — same as our other Hostify cache windows
);

async function fetchAllBcomRatings(): Promise<
  Map<
    number,
    { rating: number; reviewsCount: number; reviews: BcomReview[] }
  >
> {
  const entries = await _fetchAllBcomRatingsCached();
  return new Map(entries);
}

/**
 * Pobiera mapowanie guest_id → first_name z lokalnej SQLite cache (tabela `guest_names`).
 *
 * Tło: identyczne jak fetchCancelledReservationIds. Hostify ma 2655 gości
 * (chillinlodz 2026-05-30), /guests zwraca pełne payload (~50 pól per guest:
 * email, telefon, dokumenty...) per page = 27 stron × ~1-2s = ~30-50s SAMEGO
 * downloadu per cache miss. Wszystkie filtry Hostify ignorowane.
 *
 * Zamiast 27 API calls do Hostify, czytamy guest_id → first_name z lokalnej
 * SQLite tabeli `guest_names` (1 SQL query, < 1ms). Tabela synchronizowana
 * raz dziennie przez vh.pl cron (3:00 noc, scripts/sync-hostify-cache.mjs).
 *
 * Z bezpieczeństwa zapisujemy TYLKO first_name (bez nazwiska) — standard
 * Booking.com, Airbnb. Imię + miesiąc/rok pobytu wystarcza do wiarygodności
 * recenzji, pełne nazwisko byłoby naruszeniem prywatności.
 *
 * Daily lag akceptowalny — nowe imię gościa pojawia się dopiero po recenzji,
 * a recenzje też pojawiają się z opóźnieniem na Booking.
 *
 * Graceful degradation:
 *   - Pusta tabela → pusty Map → UI pokaże "Gość" zamiast imienia.
 *   - Błąd SQLite → log warning + pusty Map.
 */
function fetchGuestNames(): Map<number, string> {
  try {
    const { getDb } = require("./db") as typeof import("./db");
    const db = getDb();
    const rows = db
      .prepare("SELECT id, first_name FROM guest_names")
      .all() as Array<{ id: number; first_name: string }>;
    const map = new Map<number, string>();
    for (const r of rows) map.set(r.id, r.first_name);
    console.log(
      `[hostify] Loaded ${map.size} guest name(s) from local SQLite (< 1ms vs ~50s API)`
    );
    return map;
  } catch (e) {
    console.warn(
      "[hostify] Cannot load guest_names from SQLite — using empty map:",
      e
    );
    return new Map();
  }
}

/**
 * Fetch the listing's calendar (next 12 months) and return the **minimum**
 * priced day. To na kartach wyświetlamy jako "od X PLN / noc" — standard
 * branżowy (Booking, Airbnb): pokazujemy cenę "wabik" która zachęca do
 * kliknięcia, a finalna cena pojawia się gdy gość wybierze konkretne daty.
 *
 * Filtrujemy ceny < 50 PLN żeby uniknąć anomalii w kalendarzu Hostify
 * (czasem operatorzy ustawiają testowo 1 PLN — to nie jest "from price").
 *
 * Returns undefined gdy kalendarz pusty / nie ma żadnych cen,
 * caller fallbackuje wtedy na `default_daily_price`.
 */
async function fetchCalendarMinPrice(
  listingId: number
): Promise<number | undefined> {
  const SANITY_MIN_PRICE = 50; // PLN — niższe ceny traktujemy jako anomalie
  const start = new Date();
  const end = new Date();
  end.setMonth(end.getMonth() + 12); // rok do przodu — pełen sezon + low season
  const fmt = (d: Date) => d.toISOString().slice(0, 10);

  try {
    const cal = await hostifyGet<HostifyCalendarResponse>("/calendar", {
      listing_id: listingId,
      start_date: fmt(start),
      end_date: fmt(end),
      // Hostify domyślnie zwraca per_page=20 — dla rocznego okna trzeba więcej.
      per_page: 500,
    });
    const days = cal.calendar || [];

    let min: number | undefined;
    for (const d of days) {
      if (typeof d.price !== "number") continue;
      if (d.price < SANITY_MIN_PRICE) continue;
      if (min === undefined || d.price < min) min = d.price;
    }
    return min;
  } catch (e) {
    console.warn(`[hostify] calendar fetch failed for ${listingId}:`, e);
  }
  return undefined;
}

// ─── Public API used by app pages ─────────────────────────────────

/** Fetch all listings, enriched with amenities/photos/description. */
export async function getListings(): Promise<Listing[]> {
  try {
    // Step 1 — fetch the lightweight list (Hostify doesn't return
    // amenities/photos/description on the list endpoint, even with
    // include_related_objects=1).
    const all: HostifyListingRaw[] = [];
    let nextUrl: string | undefined =
      `${HOSTIFY_API_URL}/listings?per_page=50&page=1`;

    while (nextUrl) {
      const data: HostifyListingsResponse =
        await hostifyGet<HostifyListingsResponse>(nextUrl);
      all.push(...(data.listings || []));
      nextUrl = data.next_page || undefined;
      // Safety stop in case API returns the same next_page in a loop:
      if (all.length >= (data.total || 0)) break;
    }

    // Step 1.1 — Blacklist filter (Wariant B — decyzja Daniela 2026-05-21).
    // Pokazujemy WSZYSTKIE apartments z konta Hostify OPRÓCZ tych z blacklist.
    //
    // WAŻNE (decyzja Daniela 2026-05-21): pietryna 1A/1B (700052613/700052615)
    // MUSZĄ być widoczne na chillinlodz.pl mimo że mają własny portal
    // (pietrynaapartments.pl). chillinlodz.pl pełni rolę agregatora WSZYSTKICH
    // apartamentów Daniela — pietryna jest cross-promowana tutaj.
    //
    // Wykluczamy WYŁĄCZNIE technicznie nieprawidłowe listings:
    //   - 700038928 — ghost listing bez nazwy w API response (config error
    //                  starego konta, niewidoczny w Hostify panelu, brak
    //                  photos/details → wyświetla się jako "Apartament 700038928"
    //                  bez treści, źle wygląda dla klienta)
    //
    // Plus: nowy apartament dodany w Hostify pojawia się AUTOMATYCZNIE na stronie
    // bez code change ani deployu (slugify dynamic z nazwy, brak evidencjaNumber
    // do czasu wpisania w SLUG_TO_EVIDENCJA_NUMBER).
    //
    // Daniel może promować apartament do SLUG_TO_HOSTIFY_ID dla:
    //   - stabilnego slug (niezależnego od ewentualnej zmiany nazwy w Hostify)
    //   - dodania numeru ewidencyjnego (SLUG_TO_EVIDENCJA_NUMBER)
    //   - skrócenia długiego slug (jak Piotrkowska 77)
    const EXCLUDED_HOSTIFY_IDS = new Set<string>([
      "700038928", // ghost — TR47B z pustym name w API response
      "700067948", // xxxOVERBOOKING — virtual listing Hostify dla overbooking conflict resolution
      //              (gdy 2 channels dają rezerwację na ten sam termin, Hostify
      //              przerzuca jedną z nich na ten virtual listing żeby nie psuć
      //              kalendarza prawdziwego apartamentu — NIE pokazujemy publicznie)
    ]);
    // Multi-Unit (grupa „Diasfera"): gdy MULTI_UNIT_ENABLED=true, ukrywamy
    // nie-leaderowe jednostki — na liście / mapie / featured / sitemap zostaje
    // TYLKO leader grupy. Gdy flaga wyłączona, hiddenMultiUnitIds jest pusty
    // i lista wygląda dokładnie jak dotąd (zero zmian w zachowaniu).
    const hiddenMultiUnitIds = hiddenUnitIds();
    const filteredAll = all.filter(
      (raw) =>
        !EXCLUDED_HOSTIFY_IDS.has(String(raw.id)) &&
        !hiddenMultiUnitIds.has(String(raw.id))
    );

    // Step 1.5 — fetch BCom ratings ONCE (one paginated call set, ~3 pages).
    // Returns a Map<listing_id, { rating, reviewsCount }> aggregated and
    // normalised to 1-5 scale.
    const bcomRatings = await fetchAllBcomRatings();

    // Step 2 — enrich each listing in parallel: details + calendar min price.
    // Both calls are cached for 5 min (revalidate: 300), so this is essentially
    // free after first hit per cache cycle.
    // Używamy `filteredAll` (post-whitelist) zamiast `all` — oszczędność
    // ~13% Hostify API calls (3 listings poza whitelist nie wymagają detail
    // calls). Wzorzec identyczny jak w pietrynie.
    const enriched = await Promise.all(
      filteredAll.map(async (raw): Promise<HostifyListingRaw> => {
        try {
          const [data, calendarMinPrice] = await Promise.all([
            hostifyGet<HostifyListingResponse>(`/listings/${raw.id}`, {
              include_related_objects: 1,
            }),
            fetchCalendarMinPrice(raw.id),
          ]);

          // BCom rating from aggregated map (overrides Hostify per-listing rating).
          const bcomRating = bcomRatings.get(raw.id);
          const ratingData = bcomRating
            ? { rating: bcomRating.rating, reviews: bcomRating.reviewsCount }
            : (data?.rating ?? data?.listing?.rating_data);

          if (!data?.listing) {
            // No detail data, but we may still have a calendar price + BCom rating.
            return {
              ...raw,
              ...(calendarMinPrice !== undefined
                ? { default_daily_price: calendarMinPrice }
                : {}),
              rating_data: ratingData ?? raw.rating_data,
            };
          }

          // Merge: top-level photos/amenities/description into listing,
          // BCom rating, today's calendar price.
          return {
            ...data.listing,
            amenities: data.amenities ?? data.listing.amenities,
            photos: data.photos ?? data.listing.photos,
            description: data.description ?? data.listing.description,
            rating_data: ratingData,
            default_daily_price:
              calendarMinPrice ?? data.listing.default_daily_price,
          };
        } catch (e) {
          console.warn(`[hostify] enrich failed for listing ${raw.id}:`, e);
          return raw;
        }
      })
    );

    // Sort: most expensive first (po `basePrice` malejąco). Stosujemy to
    // centralnie tutaj, więc strona główna ("Wybrane apartamenty"), lista
    // /apartamenty i mapa wszystkie dostają tę samą kolejność.
    return enriched.map(toListing).sort((a, b) => b.basePrice - a.basePrice);
  } catch (err) {
    console.error("[hostify] getListings failed:", err);
    // Fallback to local sample data so the page still renders during outages.
    const { apartments } = await import("@/data/apartments");
    return apartments;
  }
}

/** Fetch one listing by slug (and enrich it with photos/amenities/description). */
export async function getListingBySlug(
  slug: string
): Promise<Listing | undefined> {
  try {
    // Optymalizacja (analogicznie do pietryny): direct lookup po Hostify ID
    // z mappingu — omija pobranie pełnej listy `getListings()` (3 paginowane
    // calls + N detail enrichments + BCom ratings). Działa tylko dla apartments
    // w mappingu. Fallback do scan-listy dla legacy/test apartments spoza
    // mappingu (defensywnie — gdyby ktoś trafił na stary slug).
    const hostifyId = SLUG_TO_HOSTIFY_ID[slug];
    let summaryId: string;

    if (hostifyId) {
      // Fast path: znamy ID, omijamy getListings().
      summaryId = hostifyId;
    } else {
      // Fallback: legacy slug spoza mappingu — pełny scan.
      const list = await getListings();
      const summary = list.find((l) => l.slug === slug);
      if (!summary) return undefined;
      summaryId = summary.id;
    }

    // Fetch full listing details + calendar price + BCom ratings in parallel.
    const listingId = Number(summaryId);
    const [data, calendarMinPrice, bcomRatings] = await Promise.all([
      hostifyGet<HostifyListingResponse>(`/listings/${summaryId}`, {
        include_related_objects: 1,
      }),
      fetchCalendarMinPrice(listingId),
      fetchAllBcomRatings(),
    ]);
    if (!data?.listing) {
      // Fallback gdy detail call zawiódł — wracamy do getListings żeby
      // mieć przynajmniej summary (gdy fast-path wziął direct, nie mamy summary).
      if (hostifyId) {
        const list = await getListings();
        return list.find((l) => l.id === summaryId);
      }
      return undefined;
    }

    const bcomRating = bcomRatings.get(listingId);
    const ratingData = bcomRating
      ? { rating: bcomRating.rating, reviews: bcomRating.reviewsCount }
      : (data.rating ?? data.listing.rating_data);

    const listing = toListing({
      ...data.listing,
      amenities: data.amenities ?? data.listing.amenities,
      photos: data.photos ?? data.listing.photos,
      description: data.description ?? data.listing.description,
      rating_data: ratingData,
      default_daily_price: calendarMinPrice ?? data.listing.default_daily_price,
    });

    // Dołącz pełne recenzje BCom z tekstem (tylko na detail page,
    // pominięte w getListings żeby nie ładować ~600 obiektów do listingu).
    if (bcomRating?.reviews && bcomRating.reviews.length > 0) {
      listing.reviews = bcomRating.reviews;
    }

    return listing;
  } catch (err) {
    console.error("[hostify] getListingBySlug failed:", err);
    return undefined;
  }
}

/**
 * Ile dni kalendarza pobieramy jednym zadaniem.
 *
 * WAZNE: Hostify domyslnie zwraca per_page=20. Bez tego parametru pobyt
 * dluzszy niz 20 nocy mial "urwany" kalendarz — brakujace noce byly liczone
 * jako niedostepne i apartament znikal z wynikow.
 */
const CALENDAR_PAGE_SIZE = 400;

/**
 * Fetch calendar/availability for a listing — wersja RZUCAJACA wyjatkiem.
 *
 * Uzywaj tam, gdzie musisz odroznic "termin zajety" od "nie udalo sie
 * sprawdzic". `getCalendar` ponizej zachowuje stare zachowanie (blad → []).
 */
export async function getCalendarOrThrow(
  listingId: string,
  startDate: string,
  endDate: string
): Promise<CalendarDay[]> {
  const data = await hostifyGet<HostifyCalendarResponse>("/calendar", {
    listing_id: listingId,
    start_date: startDate,
    end_date: endDate,
    per_page: CALENDAR_PAGE_SIZE,
  });
  return (data.calendar || []).map((d) => ({
    date: d.date,
    status:
      d.status === "booked"
        ? "booked"
        : d.status === "available"
          ? "available"
          : "blocked",
    price: typeof d.price === "number" ? d.price : null,
  }));
}

/** Fetch calendar/availability for a listing for a date range. */
export async function getCalendar(
  listingId: string,
  startDate: string,
  endDate: string
): Promise<CalendarDay[]> {
  try {
    return await getCalendarOrThrow(listingId, startDate, endDate);
  } catch (err) {
    console.error("[hostify] getCalendar failed:", err);
    return [];
  }
}

/**
 * Ustawia status kalendarza Hostify dla zakresu dat (PUT /calendar).
 *
 * Używane przez moduł „Oferty indywidualne":
 *   - blokada terminu rezerwowanego ofertą  → status "unavailable"
 *   - zdjęcie blokady przed utworzeniem rezerwacji w webhooku → "available"
 *
 * Zakres [startDate, endDate) — noce od check-in (włącznie) do check-out
 * (wyłącznie), spójnie z getCalendar/isAvailable. Hostify /calendar przyjmuje
 * start_date/end_date jako zakres dni; ustawiamy end-1, bo dzień wyjazdu nie
 * jest nocą do zablokowania.
 *
 * Zwraca true gdy Hostify potwierdził (success), false w przeciwnym razie.
 * NIE rzuca — blokada jest „best effort"; caller decyduje co zrobić z wynikiem.
 */
export async function setListingCalendarStatus(
  listingId: string,
  checkIn: string,
  checkOut: string,
  status: "available" | "unavailable",
  note?: string
): Promise<boolean> {
  if (!HOSTIFY_API_KEY) {
    console.error("[hostify] setListingCalendarStatus: HOSTIFY_API_KEY empty");
    return false;
  }
  // end_date = dzień przed check-out (ostatnia noc). Gdy pobyt 1-nocny,
  // start_date == end_date (jeden dzień).
  const lastNight = (() => {
    const d = new Date(checkOut + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
  })();

  const body: Record<string, unknown> = {
    listing_id: Number(listingId),
    start_date: checkIn,
    end_date: lastNight,
    status,
  };
  if (note) body.note = note;

  try {
    const res = await fetch(`${HOSTIFY_API_URL}/calendar`, {
      method: "PUT",
      headers: {
        "x-api-key": HOSTIFY_API_KEY,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.success === false) {
      console.error(
        `[hostify] setListingCalendarStatus FAILED ${res.status}: listing=${listingId} ` +
          `${checkIn}→${lastNight} status=${status} resp=${JSON.stringify(data).slice(0, 200)}`
      );
      return false;
    }
    console.log(
      `[hostify] calendar status set: listing=${listingId} ${checkIn}→${lastNight} → ${status}`
    );
    return true;
  } catch (e) {
    console.error("[hostify] setListingCalendarStatus exception:", e);
    return false;
  }
}

/**
 * StayInfo — wynik `getStayInfo`. Łączy informacje o dostępności
 * i pełnej cenie pobytu w jednym obiekcie.
 */
export interface StayInfo {
  available: boolean;
  nights: number;
  /** Suma cen za nocleg (bez sprzątania). */
  accommodation: number;
  /** Opłata za sprzątanie (z `apartment.cleaningFee`). */
  cleaning: number;
  /** accommodation + cleaning. */
  total: number;
}

/**
 * Pobiera kalendarz dla zakresu dat + jednocześnie liczy łączną cenę.
 *
 * Jeden fetch zamiast dwóch — wcześniej `isAvailable` i `calculatePrice`
 * robiły osobne wywołania API. Tutaj parsujemy ten sam kalendarz dwa razy:
 *   1. Sprawdzamy że KAŻDY dzień ma status "available"
 *   2. Sumujemy ceny per dzień (gdy dzień nie ma ceny — fallback do basePrice)
 *
 * Zwraca:
 *   - `null` gdy zakres jest nieprawidłowy (np. checkout przed check-in)
 *     lub gdy nie udało się pobrać kalendarza
 *   - obiekt `StayInfo` z `available: false` gdy choć jeden dzień
 *     jest zajęty / zablokowany
 *   - obiekt `StayInfo` z `available: true` + total price gdy OK
 */
export async function getStayInfo(
  listingId: string,
  basePrice: number,
  cleaningFee: number,
  checkIn: string,
  checkOut: string
): Promise<StayInfo | null> {
  try {
    const days = await getCalendar(listingId, checkIn, checkOut);
    if (days.length === 0) return null;

    const byDate = new Map(days.map((d) => [d.date, d]));

    const start = new Date(checkIn + "T00:00:00");
    const end = new Date(checkOut + "T00:00:00");
    if (!(start < end)) return null;

    let nights = 0;
    let accommodation = 0;
    let allAvailable = true;

    const cur = new Date(start);
    while (cur < end) {
      const y = cur.getFullYear();
      const m = String(cur.getMonth() + 1).padStart(2, "0");
      const d = String(cur.getDate()).padStart(2, "0");
      const key = `${y}-${m}-${d}`;
      const day = byDate.get(key);

      if (!day || day.status !== "available") {
        allAvailable = false;
      }
      // Cena per noc: bierzemy z kalendarza, ale fallback do basePrice
      // gdy Hostify nie ustawił price na ten dzień.
      const dayPrice =
        day && typeof day.price === "number" && day.price > 0
          ? day.price
          : basePrice;
      nights += 1;
      accommodation += dayPrice;
      cur.setDate(cur.getDate() + 1);
    }

    const cleaning = cleaningFee || 0;
    return {
      available: allAvailable,
      nights,
      accommodation: Math.round(accommodation),
      cleaning: Math.round(cleaning),
      total: Math.round(accommodation + cleaning),
    };
  } catch (err) {
    console.warn(
      `[hostify] getStayInfo failed for ${listingId} ${checkIn}→${checkOut}:`,
      err
    );
    return null;
  }
}

/**
 * Check if a listing is fully available for a given date range.
 * Returns `true` only when EVERY night between checkIn (inclusive) and
 * checkOut (exclusive) has status === "available" in Hostify's calendar.
 *
 * Conservative on errors: a missing day or any blocked/booked day → false.
 * Network failure → false (safer to hide than to overbook).
 */
export async function isAvailable(
  listingId: string,
  checkIn: string,
  checkOut: string
): Promise<boolean> {
  try {
    const days = await getCalendar(listingId, checkIn, checkOut);
    if (days.length === 0) return false;

    // Build a quick lookup map: YYYY-MM-DD → status.
    const byDate = new Map(days.map((d) => [d.date, d.status]));

    // Iterate every night in [checkIn, checkOut). The checkout day itself is
    // NOT a night (guest leaves), so we don't require it to be available.
    const start = new Date(checkIn + "T00:00:00");
    const end = new Date(checkOut + "T00:00:00");
    if (!(start < end)) return false;

    const cur = new Date(start);
    while (cur < end) {
      const y = cur.getFullYear();
      const m = String(cur.getMonth() + 1).padStart(2, "0");
      const d = String(cur.getDate()).padStart(2, "0");
      const key = `${y}-${m}-${d}`;
      if (byDate.get(key) !== "available") return false;
      cur.setDate(cur.getDate() + 1);
    }
    return true;
  } catch (err) {
    console.warn(
      `[hostify] isAvailable failed for ${listingId} ${checkIn}→${checkOut}:`,
      err
    );
    return false;
  }
}

/**
 * Multi-Unit — policz wolne jednostki grupy w danym zakresie dat.
 *
 * api-rms nie ma natywnego available_units (zweryfikowane 2026-06-10), więc
 * liczymy sami: dla każdej jednostki grupy (leader + unitIds) sprawdzamy
 * `isAvailable` równolegle i zliczamy wolne. Kolejność `availableUnitIds` =
 * leader-first (z `groupBookableIds`) → deterministyczna alokacja (bierzemy
 * pierwsze N wolnych). `totalUnits` = rozmiar grupy (do „X z N").
 */
export async function getGroupAvailability(
  group: MultiUnitGroup,
  checkIn: string,
  checkOut: string,
): Promise<{
  availableUnitIds: string[];
  availableCount: number;
  totalUnits: number;
}> {
  const ids = groupBookableIds(group);
  const results = await Promise.all(
    ids.map(async (id) => ({
      id,
      free: await isAvailable(id, checkIn, checkOut),
    })),
  );
  const availableUnitIds = results.filter((r) => r.free).map((r) => r.id);
  return {
    availableUnitIds,
    availableCount: availableUnitIds.length,
    totalUnits: ids.length,
  };
}

// ─── Warstwa "wiem / nie wiem" nad kalendarzem ────────────────────
//
// `isAvailable` i `getStayInfo` sa fail-CLOSED: blad sieci → "zajete".
// To jest poprawne w sciezce REZERWACJI (lepiej nie sprzedac niz nadsprzedac),
// ale zabojcze na LISCIE apartamentow — jeden zly moment Hostify chowal
// wszystkie apartamenty i gosc widzial "brak wolnych terminow".
//
// Ponizsze funkcje zwracaja trzeci stan: "unknown". Lista uzywa ich, zeby
// pokazac apartament BEZ ceny za pobyt zamiast go ukrywac. Sciezka checkoutu
// dalej korzysta z `isAvailable` / `getGroupAvailability` (fail-closed).

/** Wynik sprawdzenia pobytu: znany (z cenami) albo niemozliwy do ustalenia. */
export type StayLookup =
  | { status: "ok"; stay: StayInfo }
  | { status: "unknown"; error: string };

/** Klucz YYYY-MM-DD w czasie lokalnym (bez pulapki toISOString + strefa). */
function dateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Jak `getStayInfo`, ale odroznia "zajete" (status "ok", stay.available=false)
 * od "nie udalo sie sprawdzic" (status "unknown").
 *
 * Ceny za noce sa liczone ZAWSZE, gdy kalendarz wrocil — takze dla terminu
 * zajetego. Multi-Unit tego potrzebuje: lider grupy bywa zajety, a wolne jest
 * inne identyczne studio, ktore ma te same stawki.
 */
export async function lookupStay(
  listingId: string,
  basePrice: number,
  cleaningFee: number,
  checkIn: string,
  checkOut: string
): Promise<StayLookup> {
  const start = new Date(checkIn + "T00:00:00");
  const end = new Date(checkOut + "T00:00:00");
  if (!(start < end)) {
    return { status: "unknown", error: "Nieprawidlowy zakres dat" };
  }

  let days: CalendarDay[];
  try {
    days = await getCalendarOrThrow(listingId, checkIn, checkOut);
  } catch (err) {
    return { status: "unknown", error: (err as Error).message };
  }
  if (days.length === 0) {
    return { status: "unknown", error: "Hostify zwrocil pusty kalendarz" };
  }

  const byDate = new Map(days.map((d) => [d.date, d]));

  let nights = 0;
  let accommodation = 0;
  let allAvailable = true;
  let missing = 0;

  const cur = new Date(start);
  while (cur < end) {
    const day = byDate.get(dateKey(cur));
    if (!day) missing += 1;
    else if (day.status !== "available") allAvailable = false;

    const dayPrice =
      day && typeof day.price === "number" && day.price > 0
        ? day.price
        : basePrice;
    nights += 1;
    accommodation += dayPrice;
    cur.setDate(cur.getDate() + 1);
  }

  // Luka w danych to NIE jest zajety termin — nie zgadujemy.
  if (missing > 0) {
    return {
      status: "unknown",
      error: `Kalendarz nie zawiera ${missing} z ${nights} nocy`,
    };
  }

  const cleaning = cleaningFee || 0;
  return {
    status: "ok",
    stay: {
      available: allAvailable,
      nights,
      accommodation: Math.round(accommodation),
      cleaning: Math.round(cleaning),
      total: Math.round(accommodation + cleaning),
    },
  };
}

/** Wynik sprawdzenia grupy Multi-Unit z rozroznieniem "nie wiem". */
export type GroupLookup =
  | {
      status: "ok";
      availableUnitIds: string[];
      availableCount: number;
      totalUnits: number;
    }
  | { status: "unknown"; error: string };

/**
 * Jak `getGroupAvailability`, ale gdy kalendarz KTOREJKOLWIEK jednostki nie
 * da sie pobrac, zwraca "unknown" zamiast zanizonego licznika wolnych studiow.
 */
export async function lookupGroupAvailability(
  group: MultiUnitGroup,
  checkIn: string,
  checkOut: string
): Promise<GroupLookup> {
  const ids = groupBookableIds(group);
  const start = new Date(checkIn + "T00:00:00");
  const end = new Date(checkOut + "T00:00:00");
  if (!(start < end)) {
    return { status: "unknown", error: "Nieprawidlowy zakres dat" };
  }

  try {
    const results = await Promise.all(
      ids.map(async (id) => {
        const days = await getCalendarOrThrow(id, checkIn, checkOut);
        if (days.length === 0) {
          throw new HostifyError(`Pusty kalendarz jednostki ${id}`);
        }
        const byDate = new Map(days.map((d) => [d.date, d.status]));
        const cur = new Date(start);
        let free = true;
        while (cur < end) {
          const key = dateKey(cur);
          if (!byDate.has(key)) {
            throw new HostifyError(
              `Kalendarz jednostki ${id} nie zawiera dnia ${key}`
            );
          }
          if (byDate.get(key) !== "available") free = false;
          cur.setDate(cur.getDate() + 1);
        }
        return { id, free };
      })
    );
    const availableUnitIds = results.filter((r) => r.free).map((r) => r.id);
    return {
      status: "ok",
      availableUnitIds,
      availableCount: availableUnitIds.length,
      totalUnits: ids.length,
    };
  } catch (err) {
    return { status: "unknown", error: (err as Error).message };
  }
}

/** Calculate price for a stay (uses /listings/price endpoint). */
export async function calculatePrice(
  listingId: string,
  checkIn: string,
  checkOut: string,
  guests: number
): Promise<{
  total: number;
  nights: number;
  perNight: number;
  currency: string;
}> {
  try {
    const data = await hostifyGet<{
      success: boolean;
      price: {
        nights: number;
        price: number;
        cleaning_fee?: number;
        total?: number;
        symbol?: string;
      };
    }>("/listings/price", {
      listing_id: listingId,
      start_date: checkIn,
      end_date: checkOut,
      guests,
    });
    const nights = data.price.nights || 0;
    const total = data.price.total ?? data.price.price ?? 0;
    return {
      total,
      nights,
      perNight: nights > 0 ? Math.round(total / nights) : 0,
      currency: "PLN",
    };
  } catch (err) {
    console.error("[hostify] calculatePrice failed:", err);
    return { total: 0, nights: 0, perNight: 0, currency: "PLN" };
  }
}

/**
 * Get a Hostify direct booking URL for a listing.
 * Pass the listing.id (string) returned from getListings().
 */
export function getBookingUrl(
  listingId: string,
  checkIn?: string,
  checkOut?: string
): string {
  const base = `https://go.hostify.com/booking/${listingId}`;
  const params = new URLSearchParams();
  if (checkIn) params.set("checkin", checkIn);
  if (checkOut) params.set("checkout", checkOut);
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}
