/**
 * Stripe Metadata — kanoniczna implementacja TypeScript dla projektu Płatności Stripe.
 *
 * ŹRÓDŁO PRAWDY: docs/metadata-schema.md w tym samym projekcie.
 * Każda zmiana w tym pliku MUSI być poprzedzona zmianą w specyfikacji.
 *
 * Plik jest kopiowany do:
 *   - chillinlodz.pl/src/lib/stripe-metadata.ts
 *   - pietrynaapartments-next/src/lib/stripe-metadata.ts
 *
 * Workflow zmiany:
 *   1. Edytuj docs/metadata-schema.md (specyfikacja).
 *   2. Edytuj ten plik (implementacja).
 *   3. Skopiuj do obu portali (scripts/sync-to-*.sh).
 *   4. Build + test w każdym portalu.
 *
 * Zero zewnętrznych zależności runtime (czysty TypeScript) — wymaga tylko TS 5+.
 *
 * UWAGA — fakturowanie (decyzja D2, 2026-05-12):
 *   Pola `invoice*` to wyłącznie SNAPSHOT danych wprowadzonych przez klienta
 *   w checkout. Faktury są wystawiane MANUALNIE poza Stripe, w osobnym systemie
 *   Daniela, najpóźniej dzień po pobycie. Ten plik NIE wysyła nic do Fakturownia
 *   ani innego API fakturowego. Walidacja NIP jest blokująca w UI (decyzja D3).
 *
 * @schemaVersion 1.2
 * @lastUpdated 2026-05-27
 * @adr docs/decisions/2026-05-27-metadata-schema-v1.2.md (v1.2 +early/late check-in)
 *      docs/decisions/2026-05-13-metadata-schema-v1.1.md (v1.1 +customerNotes)
 *      docs/decisions/2026-05-12-metadata-schema-v1.0.md (v1.0 baseline)
 */

// ============================================================================
// 1. STAŁE I LIMITY (zgodne z dokumentem specyfikacji §2)
// ============================================================================

/** Bieżąca wersja schemy. Bumpować zgodnie z workflow w §7 specyfikacji. */
export const SCHEMA_VERSION = '1.2' as const;

/**
 * Early/Late check-in — limity (v1.2).
 * Cena per godzina zależy od pojemności apartamentu:
 *   - maxGuests <= 6 → 50 zł/godz (TIER A)
 *   - maxGuests >  6 → 100 zł/godz (TIER B)
 * Walidacja tier pricing odbywa się po stronie create-checkout-session (server zna apartmentMaxGuests
 * z Hostify lub apartments.ts). W schemie egzekwujemy tylko zakres 0-3 godzin.
 */
export const EARLY_LATE_LIMITS = {
  MAX_EARLY_HOURS: 3,
  MAX_LATE_HOURS: 3,
} as const;

/** Limity narzucone przez Stripe API na pole `metadata`. */
export const STRIPE_LIMITS = {
  MAX_KEYS: 50,
  MAX_KEY_LENGTH: 40,
  MAX_VALUE_LENGTH: 500,
} as const;

// ============================================================================
// 2. ENUMY I TYPY UNION
// ============================================================================

/** Identyfikator portalu — partition key dla raportów per-brand. */
export type Site = 'pietrynaapartments.pl' | 'chillinlodz.pl';
export const SITES: readonly Site[] = ['pietrynaapartments.pl', 'chillinlodz.pl'];

/** Źródło rezerwacji. */
export type BookingSource = 'website' | 'booking_com' | 'airbnb' | 'direct_admin' | 'other';
export const BOOKING_SOURCES: readonly BookingSource[] = [
  'website', 'booking_com', 'airbnb', 'direct_admin', 'other',
];

/** Typ faktury (private = osoba fizyczna, company = firma z NIP). */
export type InvoiceType = 'private' | 'company';
export const INVOICE_TYPES: readonly InvoiceType[] = ['private', 'company'];

/** Waluta. W schemie v1.0 wyłącznie PLN. */
export type Currency = 'PLN';
export const CURRENCIES: readonly Currency[] = ['PLN'];

/** ISO 3166-1 alpha-2 country code (uppercase). */
export type CountryCode = string; // 2 znaki [A-Z]

/** ISO 639-1 language code (lowercase). */
export type LanguageCode = string; // 2 znaki [a-z]

// ============================================================================
// 3. TYP DOMENOWY (Raw) — wejście do toStripeMetadata()
// ============================================================================

/**
 * Surowe dane rezerwacji w typach domenowych (Date, number, boolean).
 * Portal buduje obiekt tego typu, następnie konwertuje przez `toStripeMetadata()`.
 *
 * Pola opcjonalne mogą być `undefined` — wtedy zostaną pominięte w wyjściu.
 */
export interface RawBookingMetadata {
  // 4.1 Identyfikacja i routing
  site: Site;
  bookingId: string;                    // format: ^[A-Z]{3,5}-\d{4}-\d{5}$
  bookingUuid?: string;                 // UUID v4 (opcjonalnie)
  source: BookingSource;

  // 4.2 Apartament
  apartmentId: string;                  // Hostify listing ID
  apartmentSlug: string;                // URL slug
  apartmentName: string;                // max 100 znaków

  // 4.3 Pobyt
  checkin: Date | string;               // przyjmuje Date albo 'YYYY-MM-DD'
  checkout: Date | string;
  nights: number;                       // integer >= 1
  guests: number;                       // integer >= 1
  /**
   * Multi-Unit (chillinlodz): liczba zarezerwowanych jednostek/studiów.
   * Additive/opcjonalne — undefined lub 1 = pojedyncza rezerwacja (wstecznie
   * zgodne; pietryna ignoruje). Gdy > 1, accommodationPriceGr/cleaningFeeGr są
   * już SUMĄ za N jednostek, a webhook tworzy N rezerwacji.
   */
  quantity?: number;                    // integer >= 1, default 1

  // 4.4 Klient
  customerName: string;
  customerEmail: string;
  customerPhone?: string;               // E.164
  customerCountry?: CountryCode;
  customerLanguage?: LanguageCode;
  customerNotes?: string;               // max 500 znaków, opcjonalne

  // 4.5 Cena (wszystko w groszach jako number)
  currency: Currency;
  accommodationPriceGr: number;         // integer
  cleaningFeeGr?: number;
  cityTaxGr?: number;
  discountGr?: number;
  totalGr: number;                      // MUSI = PaymentIntent.amount

  // 4.6 Voucher (opcjonalny, chillinlodz głównie)
  voucherCode?: string;
  voucherDiscountPercent?: number;      // 0-100

  // 4.7 Faktura
  invoiceRequested: boolean;            // zawsze true/false, nie undefined
  invoiceType?: InvoiceType;            // required jeśli invoiceRequested
  invoiceCompanyName?: string;          // required jeśli invoiceType=company
  invoiceNip?: string;                  // 10 cyfr PL, required jeśli invoiceType=company
  invoiceAddressLine1?: string;
  invoiceAddressLine2?: string;
  invoicePostalCode?: string;           // PL: 'XX-XXX'
  invoiceCity?: string;
  invoiceCountry?: CountryCode;         // domyślnie 'PL'

  // 4.8 Zgody i audyt
  termsAcceptedAt: Date | string;       // ISO 8601 z timezone (UTC)
  marketingConsent?: boolean;

  // 4.9 Early/Late check-in (v1.2 — premium add-on chillinlodz)
  // Wszystkie pola opcjonalne. Default (gdy nie podane) = standardowy check-in 16:00 / check-out 11:00.
  // Cena per godzina zależy od pojemności apartamentu (TIER A/B) — walidacja w API create-checkout-session.
  earlyCheckinHours?: number;           // 0-3 (max early 3h przed standard, default 0 = standard)
  earlyCheckinGr?: number;              // groszy, sanity check: = hours * pricePerHourGr
  lateCheckoutHours?: number;           // 0-3 (max late 3h po standard, default 0 = standard)
  lateCheckoutGr?: number;              // groszy
  actualCheckinTime?: string;           // "HH:MM" — computed (standard 16:00 - earlyCheckinHours)
  actualCheckoutTime?: string;          // "HH:MM" — computed (standard 11:00 + lateCheckoutHours)
}

// ============================================================================
// 4. TYP PRZESYŁANY DO STRIPE
// ============================================================================

/**
 * Płaski Record<string,string> — dokładnie taki obiekt wchodzi do
 * `stripe.paymentIntents.create({ metadata: ... })`.
 *
 * Klucze są tymi z RawBookingMetadata, wartości — zserializowane do stringów.
 * Klucze opcjonalne z `undefined` są pominięte (nie ma `"voucherCode": ""`).
 */
export type StripeMetadata = Record<string, string>;

// ============================================================================
// 5. BŁĘDY WALIDACJI
// ============================================================================

export class MetadataValidationError extends Error {
  constructor(
    message: string,
    public readonly field: string,
    public readonly code: ValidationErrorCode,
  ) {
    super(`[${code}] ${field}: ${message}`);
    this.name = 'MetadataValidationError';
  }
}

export type ValidationErrorCode =
  | 'MISSING_REQUIRED'
  | 'INVALID_ENUM'
  | 'INVALID_FORMAT'
  | 'INVALID_NIP_CHECKSUM'
  | 'INVALID_EMAIL'
  | 'INVALID_PHONE'
  | 'INVALID_DATE'
  | 'INVALID_RANGE'
  | 'TOTAL_MISMATCH'
  | 'VALUE_TOO_LONG'
  | 'TOO_MANY_KEYS'
  | 'CONDITIONAL_REQUIRED';

// ============================================================================
// 6. WALIDATORY POMOCNICZE
// ============================================================================

const RE_BOOKING_ID = /^[A-Z]{3,5}-\d{4}-\d{5}$/;
const RE_DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const RE_EMAIL = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
const RE_PHONE_E164 = /^\+[1-9]\d{6,14}$/;
const RE_POSTAL_PL = /^\d{2}-\d{3}$/;
const RE_NIP = /^\d{10}$/;
const RE_COUNTRY = /^[A-Z]{2}$/;
const RE_LANG = /^[a-z]{2}$/;
const RE_UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RE_VOUCHER = /^[A-Z0-9_-]{3,50}$/;
const RE_SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const RE_TIME_HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;  // v1.2 — actualCheckin/CheckoutTime

/** Walidacja NIP PL — algorytm checksum z ustawy o NIP. */
export function isValidNipPl(nip: string): boolean {
  if (!RE_NIP.test(nip)) return false;
  const weights = [6, 5, 7, 2, 3, 4, 5, 6, 7];
  const digits = nip.split('').map(Number);
  const sum = weights.reduce((acc, w, i) => acc + w * digits[i], 0);
  const checksum = sum % 11;
  if (checksum === 10) return false; // niepoprawny NIP (rzadkość, ale możliwe)
  return checksum === digits[9];
}

export function isValidEmail(email: string): boolean {
  return RE_EMAIL.test(email) && email.length <= 254;
}

export function isValidPhoneE164(phone: string): boolean {
  return RE_PHONE_E164.test(phone);
}

export function isValidDate(s: string): boolean {
  if (!RE_DATE_ONLY.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  if (Number.isNaN(d.getTime())) return false;
  // sprawdź round-trip (odrzuca np. 2026-02-30)
  return d.toISOString().slice(0, 10) === s;
}

// ============================================================================
// 7. HELPERY KONWERSJI
// ============================================================================

/** Konwersja PLN → grosze. Tylko do interaktywnych konwersji (UI), nie do core. */
export function pln2gr(pln: number): number {
  return Math.round(pln * 100);
}

/** Konwersja grosze → display string `"NNN.NN PLN"`. */
export function gr2display(gr: number, currency: Currency = 'PLN'): string {
  const pln = (gr / 100).toFixed(2);
  return `${pln} ${currency}`;
}

/** Date → 'YYYY-MM-DD' (UTC). */
export function formatDateOnly(d: Date | string): string {
  if (typeof d === 'string') {
    if (RE_DATE_ONLY.test(d)) return d;
    // próba parsowania jeśli ISO timestamp
    const parsed = new Date(d);
    if (Number.isNaN(parsed.getTime())) {
      throw new MetadataValidationError(`niepoprawny format daty: "${d}"`, 'date', 'INVALID_DATE');
    }
    return parsed.toISOString().slice(0, 10);
  }
  return d.toISOString().slice(0, 10);
}

/** Date → ISO 8601 UTC timestamp z 'Z'. */
export function formatTimestamp(d: Date | string): string {
  if (typeof d === 'string') {
    const parsed = new Date(d);
    if (Number.isNaN(parsed.getTime())) {
      throw new MetadataValidationError(`niepoprawny timestamp: "${d}"`, 'timestamp', 'INVALID_DATE');
    }
    return parsed.toISOString();
  }
  return d.toISOString();
}

/** Liczba nocy między dwiema datami kalendarzowymi. */
export function calcNights(checkin: string, checkout: string): number {
  const a = new Date(checkin + 'T00:00:00Z').getTime();
  const b = new Date(checkout + 'T00:00:00Z').getTime();
  const ms = b - a;
  return Math.round(ms / (1000 * 60 * 60 * 24));
}

// ============================================================================
// 8. FUNKCJA GŁÓWNA: toStripeMetadata
// ============================================================================

/**
 * Konwertuje RawBookingMetadata na płaski Record<string,string> gotowy do
 * przekazania jako `metadata` przy tworzeniu Stripe PaymentIntent.
 *
 * Wykonuje pełną walidację zgodnie z §6 specyfikacji. Rzuca
 * MetadataValidationError dla pierwszego znalezionego problemu.
 *
 * Klucze opcjonalne z `undefined` są pominięte w wyjściu.
 *
 * @throws {MetadataValidationError}
 */
export function toStripeMetadata(raw: RawBookingMetadata): StripeMetadata {
  // Krok 1: normalizacja dat (Date | string → string)
  const checkin = formatDateOnly(raw.checkin);
  const checkout = formatDateOnly(raw.checkout);
  const termsAcceptedAt = formatTimestamp(raw.termsAcceptedAt);

  // Krok 2: walidacje pojedynczych pól
  validateField('site', SITES.includes(raw.site), `niepoprawna wartość: ${raw.site}`, 'INVALID_ENUM');
  validateField('source', BOOKING_SOURCES.includes(raw.source), `niepoprawna wartość: ${raw.source}`, 'INVALID_ENUM');
  validateField('currency', CURRENCIES.includes(raw.currency), `niepoprawna waluta: ${raw.currency}`, 'INVALID_ENUM');
  validateField('bookingId', RE_BOOKING_ID.test(raw.bookingId), `format powinien być PREFIX-YYYY-NNNNN, jest: ${raw.bookingId}`, 'INVALID_FORMAT');

  if (raw.bookingUuid !== undefined) {
    validateField('bookingUuid', RE_UUID_V4.test(raw.bookingUuid), `nie jest UUID v4: ${raw.bookingUuid}`, 'INVALID_FORMAT');
  }

  validateField('apartmentId', /^\d+$/.test(raw.apartmentId), `apartmentId powinien być cyframi: ${raw.apartmentId}`, 'INVALID_FORMAT');
  validateField('apartmentSlug', RE_SLUG.test(raw.apartmentSlug), `slug powinien być URL-safe lowercase: ${raw.apartmentSlug}`, 'INVALID_FORMAT');
  validateField('apartmentName', raw.apartmentName.length > 0 && raw.apartmentName.length <= 100, `nazwa apartamentu (1-100 znaków)`, 'INVALID_FORMAT');

  validateField('checkin', isValidDate(checkin), `data check-in: ${checkin}`, 'INVALID_DATE');
  validateField('checkout', isValidDate(checkout), `data check-out: ${checkout}`, 'INVALID_DATE');
  validateField('checkout', checkout > checkin, `checkout (${checkout}) musi być po checkin (${checkin})`, 'INVALID_RANGE');

  const calculatedNights = calcNights(checkin, checkout);
  validateField('nights', raw.nights === calculatedNights, `nights (${raw.nights}) ≠ wyliczone z dat (${calculatedNights})`, 'INVALID_RANGE');
  validateField('nights', raw.nights >= 1 && Number.isInteger(raw.nights), `nights musi być integer >= 1`, 'INVALID_RANGE');
  validateField('guests', raw.guests >= 1 && Number.isInteger(raw.guests), `guests musi być integer >= 1`, 'INVALID_RANGE');

  const quantity = raw.quantity ?? 1;
  validateField('quantity', Number.isInteger(quantity) && quantity >= 1, `quantity musi być integer >= 1 (jest: ${quantity})`, 'INVALID_RANGE');

  validateField('customerName', raw.customerName.trim().length > 0 && raw.customerName.length <= 200, `imię i nazwisko (1-200 znaków)`, 'INVALID_FORMAT');
  validateField('customerEmail', isValidEmail(raw.customerEmail), `niepoprawny email: ${raw.customerEmail}`, 'INVALID_EMAIL');

  if (raw.customerPhone !== undefined) {
    validateField('customerPhone', isValidPhoneE164(raw.customerPhone), `telefon nie jest E.164 (+...): ${raw.customerPhone}`, 'INVALID_PHONE');
  }
  if (raw.customerCountry !== undefined) {
    validateField('customerCountry', RE_COUNTRY.test(raw.customerCountry), `country code musi być ISO-3166 alpha-2 uppercase: ${raw.customerCountry}`, 'INVALID_FORMAT');
  }
  if (raw.customerLanguage !== undefined) {
    validateField('customerLanguage', RE_LANG.test(raw.customerLanguage), `language code musi być ISO-639 alpha-2 lowercase: ${raw.customerLanguage}`, 'INVALID_FORMAT');
  }
  if (raw.customerNotes !== undefined) {
    validateField('customerNotes', raw.customerNotes.length <= 500, `customerNotes max 500 znaków (jest: ${raw.customerNotes.length})`, 'VALUE_TOO_LONG');
  }

  // Ceny — wszystkie w groszach jako integer >= 0
  const cleaningFeeGr = raw.cleaningFeeGr ?? 0;
  const cityTaxGr = raw.cityTaxGr ?? 0;
  const discountGr = raw.discountGr ?? 0;

  validateField('accommodationPriceGr', Number.isInteger(raw.accommodationPriceGr) && raw.accommodationPriceGr >= 0, `kwota w groszach musi być integer >= 0`, 'INVALID_RANGE');
  validateField('cleaningFeeGr', Number.isInteger(cleaningFeeGr) && cleaningFeeGr >= 0, `cleaningFeeGr musi być integer >= 0`, 'INVALID_RANGE');
  validateField('cityTaxGr', Number.isInteger(cityTaxGr) && cityTaxGr >= 0, `cityTaxGr musi być integer >= 0`, 'INVALID_RANGE');
  validateField('discountGr', Number.isInteger(discountGr) && discountGr >= 0, `discountGr musi być integer >= 0`, 'INVALID_RANGE');
  validateField('totalGr', Number.isInteger(raw.totalGr) && raw.totalGr >= 0, `totalGr musi być integer >= 0`, 'INVALID_RANGE');

  // ─── 4.9 Early/Late check-in (v1.2) ────────────────────────────────────
  // Walidacja zakresu godzin + format times + sanity check cen
  const earlyHours = raw.earlyCheckinHours ?? 0;
  const lateHours = raw.lateCheckoutHours ?? 0;
  const earlyGr = raw.earlyCheckinGr ?? 0;
  const lateGr = raw.lateCheckoutGr ?? 0;

  validateField('earlyCheckinHours', Number.isInteger(earlyHours) && earlyHours >= 0 && earlyHours <= EARLY_LATE_LIMITS.MAX_EARLY_HOURS, `earlyCheckinHours: integer 0-${EARLY_LATE_LIMITS.MAX_EARLY_HOURS} (jest: ${earlyHours})`, 'INVALID_RANGE');
  validateField('lateCheckoutHours', Number.isInteger(lateHours) && lateHours >= 0 && lateHours <= EARLY_LATE_LIMITS.MAX_LATE_HOURS, `lateCheckoutHours: integer 0-${EARLY_LATE_LIMITS.MAX_LATE_HOURS} (jest: ${lateHours})`, 'INVALID_RANGE');
  validateField('earlyCheckinGr', Number.isInteger(earlyGr) && earlyGr >= 0, `earlyCheckinGr: integer >= 0 (jest: ${earlyGr})`, 'INVALID_RANGE');
  validateField('lateCheckoutGr', Number.isInteger(lateGr) && lateGr >= 0, `lateCheckoutGr: integer >= 0 (jest: ${lateGr})`, 'INVALID_RANGE');

  // Sanity check: jeśli hours > 0 to gr > 0 (i odwrotnie)
  validateField('earlyCheckinGr', (earlyHours === 0) === (earlyGr === 0), `earlyCheckinHours (${earlyHours}) i earlyCheckinGr (${earlyGr}) muszą być oba zero lub oba non-zero`, 'INVALID_RANGE');
  validateField('lateCheckoutGr', (lateHours === 0) === (lateGr === 0), `lateCheckoutHours (${lateHours}) i lateCheckoutGr (${lateGr}) muszą być oba zero lub oba non-zero`, 'INVALID_RANGE');

  // Edge case: 1 noc + 3h early + 3h late = BLOCKED (Decyzja D11 — wymóg nielogiczny przy 19h nominalnym pobycie)
  if (raw.nights === 1 && (earlyHours + lateHours) > 3) {
    throw new MetadataValidationError(
      `1-nocna rezerwacja nie może mieć łącznie więcej niż 3h extras (jest: ${earlyHours}h early + ${lateHours}h late = ${earlyHours + lateHours}h)`,
      'earlyCheckinHours+lateCheckoutHours',
      'INVALID_RANGE',
    );
  }

  // actualCheckinTime / actualCheckoutTime — format "HH:MM"
  if (raw.actualCheckinTime !== undefined) {
    validateField('actualCheckinTime', RE_TIME_HHMM.test(raw.actualCheckinTime), `actualCheckinTime format HH:MM (jest: ${raw.actualCheckinTime})`, 'INVALID_FORMAT');
  }
  if (raw.actualCheckoutTime !== undefined) {
    validateField('actualCheckoutTime', RE_TIME_HHMM.test(raw.actualCheckoutTime), `actualCheckoutTime format HH:MM (jest: ${raw.actualCheckoutTime})`, 'INVALID_FORMAT');
  }

  // ─── Total formula z extras (v1.2 modyfikacja) ─────────────────────────
  // v1.1: total = accommodation + cleaning + cityTax - discount
  // v1.2: total = accommodation + cleaning + cityTax - discount + earlyCheckinGr + lateCheckoutGr
  const expectedTotal = raw.accommodationPriceGr + cleaningFeeGr + cityTaxGr - discountGr + earlyGr + lateGr;
  validateField('totalGr', raw.totalGr === expectedTotal, `totalGr (${raw.totalGr}) ≠ accommodation + cleaning + cityTax - discount + earlyCheckinGr + lateCheckoutGr (${expectedTotal})`, 'TOTAL_MISMATCH');

  // Voucher
  if (raw.voucherCode !== undefined) {
    validateField('voucherCode', RE_VOUCHER.test(raw.voucherCode), `voucherCode: tylko A-Z 0-9 _ - (3-50 znaków): ${raw.voucherCode}`, 'INVALID_FORMAT');
  }
  if (raw.voucherDiscountPercent !== undefined) {
    validateField('voucherDiscountPercent', Number.isInteger(raw.voucherDiscountPercent) && raw.voucherDiscountPercent >= 0 && raw.voucherDiscountPercent <= 100, `voucherDiscountPercent: integer 0-100`, 'INVALID_RANGE');
  }

  // Faktura — conditional required
  if (raw.invoiceRequested === true) {
    validateField('invoiceType', raw.invoiceType !== undefined, `invoiceType wymagane gdy invoiceRequested=true`, 'CONDITIONAL_REQUIRED');
    validateField('invoiceType', INVOICE_TYPES.includes(raw.invoiceType!), `invoiceType: ${raw.invoiceType}`, 'INVALID_ENUM');
    validateField('invoiceAddressLine1', !!raw.invoiceAddressLine1, `invoiceAddressLine1 wymagane gdy invoiceRequested=true`, 'CONDITIONAL_REQUIRED');
    validateField('invoicePostalCode', !!raw.invoicePostalCode, `invoicePostalCode wymagane gdy invoiceRequested=true`, 'CONDITIONAL_REQUIRED');
    validateField('invoiceCity', !!raw.invoiceCity, `invoiceCity wymagane gdy invoiceRequested=true`, 'CONDITIONAL_REQUIRED');

    if (raw.invoiceType === 'company') {
      validateField('invoiceCompanyName', !!raw.invoiceCompanyName, `invoiceCompanyName wymagane dla company`, 'CONDITIONAL_REQUIRED');
      validateField('invoiceNip', !!raw.invoiceNip, `invoiceNip wymagane dla company`, 'CONDITIONAL_REQUIRED');
      const invoiceCountry = raw.invoiceCountry ?? 'PL';
      if (invoiceCountry === 'PL') {
        validateField('invoiceNip', isValidNipPl(raw.invoiceNip!), `NIP nie przeszedł walidacji checksum: ${raw.invoiceNip}`, 'INVALID_NIP_CHECKSUM');
      }
    }

    const invoiceCountry = raw.invoiceCountry ?? 'PL';
    if (invoiceCountry === 'PL' && raw.invoicePostalCode) {
      validateField('invoicePostalCode', RE_POSTAL_PL.test(raw.invoicePostalCode), `kod pocztowy PL: XX-XXX (jest: ${raw.invoicePostalCode})`, 'INVALID_FORMAT');
    }
    if (raw.invoiceCountry !== undefined) {
      validateField('invoiceCountry', RE_COUNTRY.test(raw.invoiceCountry), `country code: ISO-3166 alpha-2 uppercase: ${raw.invoiceCountry}`, 'INVALID_FORMAT');
    }
  }

  // Krok 3: budowa płaskiego payloadu (omijamy undefined)
  const out: StripeMetadata = {};

  set(out, 'schemaVersion', SCHEMA_VERSION);
  set(out, 'site', raw.site);
  set(out, 'bookingId', raw.bookingId);
  setOpt(out, 'bookingUuid', raw.bookingUuid);
  set(out, 'source', raw.source);

  set(out, 'apartmentId', raw.apartmentId);
  set(out, 'apartmentSlug', raw.apartmentSlug);
  set(out, 'apartmentName', raw.apartmentName);

  set(out, 'checkin', checkin);
  set(out, 'checkout', checkout);
  set(out, 'nights', String(raw.nights));
  set(out, 'guests', String(raw.guests));
  setOpt(out, 'quantity', quantity > 1 ? String(quantity) : undefined);

  set(out, 'customerName', raw.customerName);
  set(out, 'customerEmail', raw.customerEmail.toLowerCase());
  setOpt(out, 'customerPhone', raw.customerPhone);
  setOpt(out, 'customerCountry', raw.customerCountry?.toUpperCase());
  setOpt(out, 'customerLanguage', raw.customerLanguage?.toLowerCase());
  setOpt(out, 'customerNotes', raw.customerNotes);

  set(out, 'currency', raw.currency);
  set(out, 'accommodationPriceGr', String(raw.accommodationPriceGr));
  setOpt(out, 'cleaningFeeGr', cleaningFeeGr > 0 ? String(cleaningFeeGr) : undefined);
  setOpt(out, 'cityTaxGr', cityTaxGr > 0 ? String(cityTaxGr) : undefined);
  setOpt(out, 'discountGr', discountGr > 0 ? String(discountGr) : undefined);
  set(out, 'totalGr', String(raw.totalGr));
  set(out, 'priceDisplayPln', gr2display(raw.totalGr, raw.currency));

  setOpt(out, 'voucherCode', raw.voucherCode);
  setOpt(out, 'voucherDiscountPercent', raw.voucherDiscountPercent !== undefined ? String(raw.voucherDiscountPercent) : undefined);

  set(out, 'invoiceRequested', raw.invoiceRequested ? 'true' : 'false');
  if (raw.invoiceRequested) {
    set(out, 'invoiceType', raw.invoiceType!);
    setOpt(out, 'invoiceCompanyName', raw.invoiceCompanyName);
    setOpt(out, 'invoiceNip', raw.invoiceNip);
    set(out, 'invoiceAddressLine1', raw.invoiceAddressLine1!);
    setOpt(out, 'invoiceAddressLine2', raw.invoiceAddressLine2);
    set(out, 'invoicePostalCode', raw.invoicePostalCode!);
    set(out, 'invoiceCity', raw.invoiceCity!);
    set(out, 'invoiceCountry', (raw.invoiceCountry ?? 'PL').toUpperCase());
  }

  set(out, 'termsAcceptedAt', termsAcceptedAt);
  setOpt(out, 'marketingConsent', raw.marketingConsent !== undefined ? (raw.marketingConsent ? 'true' : 'false') : undefined);

  // ─── 4.9 Early/Late check-in payload (v1.2) ───────────────────────────
  // Wszystkie 6 pól optional — zapisujemy tylko gdy non-zero / non-empty.
  // Webhook handler odczyta je przez fromStripeMetadata.
  setOpt(out, 'earlyCheckinHours', earlyHours > 0 ? String(earlyHours) : undefined);
  setOpt(out, 'earlyCheckinGr', earlyGr > 0 ? String(earlyGr) : undefined);
  setOpt(out, 'lateCheckoutHours', lateHours > 0 ? String(lateHours) : undefined);
  setOpt(out, 'lateCheckoutGr', lateGr > 0 ? String(lateGr) : undefined);
  setOpt(out, 'actualCheckinTime', raw.actualCheckinTime);
  setOpt(out, 'actualCheckoutTime', raw.actualCheckoutTime);

  // Krok 4: globalne limity Stripe
  enforceStripeLimits(out);

  return out;
}

// ============================================================================
// 9. PARSER ODWROTNY: fromStripeMetadata (do webhook handlerów)
// ============================================================================

/**
 * Parsuje płaski Record<string,string> z webhooka Stripe z powrotem na typowany
 * obiekt. Tolerancyjny — nieznane klucze ignoruje, brakujące opcjonalne zwraca
 * jako `undefined`.
 *
 * Sprawdza `schemaVersion` — gdy starszy niż obsługiwany, próbuje wczytać
 * najlepiej jak potrafi i loguje warning (caller decyduje co dalej).
 *
 * NIE robi pełnej rewalidacji — zakłada że metadata została zapisana przez
 * `toStripeMetadata()` (czyli już zwalidowana w momencie zapisu).
 */
export function fromStripeMetadata(meta: StripeMetadata): RawBookingMetadata {
  const ver = meta.schemaVersion ?? 'unknown';

  const invoiceRequested = meta.invoiceRequested === 'true';

  return {
    site: meta.site as Site,
    bookingId: meta.bookingId,
    bookingUuid: meta.bookingUuid,
    source: (meta.source ?? 'website') as BookingSource,

    apartmentId: meta.apartmentId,
    apartmentSlug: meta.apartmentSlug,
    apartmentName: meta.apartmentName,

    checkin: meta.checkin,
    checkout: meta.checkout,
    nights: parseInt(meta.nights, 10),
    guests: parseInt(meta.guests, 10),
    quantity: meta.quantity ? parseInt(meta.quantity, 10) : undefined,

    customerName: meta.customerName,
    customerEmail: meta.customerEmail,
    customerPhone: meta.customerPhone,
    customerCountry: meta.customerCountry,
    customerLanguage: meta.customerLanguage,
    customerNotes: meta.customerNotes,

    currency: (meta.currency ?? 'PLN') as Currency,
    accommodationPriceGr: parseInt(meta.accommodationPriceGr, 10),
    cleaningFeeGr: meta.cleaningFeeGr ? parseInt(meta.cleaningFeeGr, 10) : undefined,
    cityTaxGr: meta.cityTaxGr ? parseInt(meta.cityTaxGr, 10) : undefined,
    discountGr: meta.discountGr ? parseInt(meta.discountGr, 10) : undefined,
    totalGr: parseInt(meta.totalGr, 10),

    voucherCode: meta.voucherCode,
    voucherDiscountPercent: meta.voucherDiscountPercent ? parseInt(meta.voucherDiscountPercent, 10) : undefined,

    invoiceRequested,
    invoiceType: invoiceRequested ? (meta.invoiceType as InvoiceType) : undefined,
    invoiceCompanyName: meta.invoiceCompanyName,
    invoiceNip: meta.invoiceNip,
    invoiceAddressLine1: meta.invoiceAddressLine1,
    invoiceAddressLine2: meta.invoiceAddressLine2,
    invoicePostalCode: meta.invoicePostalCode,
    invoiceCity: meta.invoiceCity,
    invoiceCountry: meta.invoiceCountry,

    termsAcceptedAt: meta.termsAcceptedAt,
    marketingConsent: meta.marketingConsent === 'true' ? true : meta.marketingConsent === 'false' ? false : undefined,

    // ─── 4.9 Early/Late check-in (v1.2) ──────────────────────────────────
    // Pola optional — jeśli brakuje w metadata, zwracamy undefined (webhook traktuje jak 0 / standard time).
    earlyCheckinHours: meta.earlyCheckinHours ? parseInt(meta.earlyCheckinHours, 10) : undefined,
    earlyCheckinGr: meta.earlyCheckinGr ? parseInt(meta.earlyCheckinGr, 10) : undefined,
    lateCheckoutHours: meta.lateCheckoutHours ? parseInt(meta.lateCheckoutHours, 10) : undefined,
    lateCheckoutGr: meta.lateCheckoutGr ? parseInt(meta.lateCheckoutGr, 10) : undefined,
    actualCheckinTime: meta.actualCheckinTime,
    actualCheckoutTime: meta.actualCheckoutTime,
  };
}

// ============================================================================
// 10. WEWNĘTRZNE HELPERY
// ============================================================================

function validateField(
  field: string,
  ok: boolean,
  message: string,
  code: ValidationErrorCode,
): void {
  if (!ok) throw new MetadataValidationError(message, field, code);
}

function set(out: StripeMetadata, key: string, value: string): void {
  out[key] = value;
}

function setOpt(out: StripeMetadata, key: string, value: string | undefined): void {
  if (value !== undefined && value !== '') {
    out[key] = value;
  }
}

function enforceStripeLimits(out: StripeMetadata): void {
  const keys = Object.keys(out);
  if (keys.length > STRIPE_LIMITS.MAX_KEYS) {
    throw new MetadataValidationError(
      `payload ma ${keys.length} kluczy, max Stripe to ${STRIPE_LIMITS.MAX_KEYS}`,
      '__total__',
      'TOO_MANY_KEYS',
    );
  }
  for (const k of keys) {
    if (k.length > STRIPE_LIMITS.MAX_KEY_LENGTH) {
      throw new MetadataValidationError(
        `klucz dłuższy niż ${STRIPE_LIMITS.MAX_KEY_LENGTH}: ${k}`,
        k,
        'VALUE_TOO_LONG',
      );
    }
    const v = out[k];
    if (v.length > STRIPE_LIMITS.MAX_VALUE_LENGTH) {
      throw new MetadataValidationError(
        `wartość dłuższa niż ${STRIPE_LIMITS.MAX_VALUE_LENGTH} (jest: ${v.length})`,
        k,
        'VALUE_TOO_LONG',
      );
    }
  }
}

// ============================================================================
// 11. PUBLICZNY HELPER: bookingId
// ============================================================================

/**
 * Generuje bookingId zgodny ze schemą.
 *
 * @param site identyfikator portalu (decyduje o prefiksie)
 * @param sequenceNumber numer kolejnej rezerwacji w danym roku (1..99999)
 * @param year rok 4-cyfrowy (domyślnie bieżący)
 */
export function generateBookingId(
  site: Site,
  sequenceNumber: number,
  year: number = new Date().getUTCFullYear(),
): string {
  if (!Number.isInteger(sequenceNumber) || sequenceNumber < 1 || sequenceNumber > 99999) {
    throw new Error('sequenceNumber poza zakresem 1..99999');
  }
  if (!Number.isInteger(year) || year < 2026 || year > 9999) {
    throw new Error('year poza zakresem');
  }
  const prefix = site === 'chillinlodz.pl' ? 'CHILL' : 'PIET';
  const seq = String(sequenceNumber).padStart(5, '0');
  return `${prefix}-${year}-${seq}`;
}
