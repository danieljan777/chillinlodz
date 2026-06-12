"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import Image from "next/image";
import {
  CalendarDays,
  Users,
  Sparkles,
  Receipt,
  Lock,
  Loader2,
  AlertCircle,
  AlertTriangle,
  FileText,
  ChevronDown,
  ArrowRight,
} from "lucide-react";
import {
  EmbeddedCheckoutPanel,
  type CreateCheckoutSessionBody,
} from "../components/EmbeddedCheckoutPanel";
import { EarlyLateCheckinPicker } from "../components/EarlyLateCheckinPicker";
import { calculatePrice as calculateExtrasPrice } from "../lib/early-late-checkin";
import type { Listing } from "../lib/hostify";
import { isValidNipPl } from "../lib/stripe-metadata";
import { ISO_COUNTRY_CODES } from "../lib/iso-countries";
import { findGroupByLeadingId } from "../lib/multi-unit";

/**
 * InvoiceData — stan sekcji faktury VAT w CheckoutForm.
 *
 * Wszystkie pola jako kontrolowane state (jeden obiekt), żeby uniknąć
 * 9 osobnych useState. Wstawiane do `buildRequestBody()` który serializuje
 * do `/api/booking/create-checkout-session` po kliku "Przejdź do płatności".
 */
/**
 * 47U (2026-05-20): `invoiceType` zawsze 'company' (uproszczenie UX).
 * Decyzja Daniela: faktura VAT w UI = zawsze firma. Pola Nazwa firmy + NIP
 * automatycznie wymagane gdy klient zaznaczy "Chcę fakturę". Edge case
 * "faktura na osobę fizyczną" obsługiwany ręcznie w systemie księgowym.
 * Pole `invoiceType` zachowane jako const w pipeline'cie żeby `toStripeMetadata`
 * validators były happy.
 */
export interface InvoiceData {
  invoiceRequested: boolean;
  invoiceType: "private" | "company"; // zawsze "company" po 47U
  companyName: string;
  nip: string;
  addressLine1: string;
  addressLine2: string;
  postalCode: string;
  city: string;
  country: string; // ISO 3166-1 alpha-2, default "PL"
}

const INVOICE_DATA_INITIAL: InvoiceData = {
  invoiceRequested: false,
  invoiceType: "company", // 47U: default company (był 'private' przed 47U)
  companyName: "",
  nip: "",
  addressLine1: "",
  addressLine2: "",
  postalCode: "",
  city: "",
  country: "PL",
};

/**
 * Walidacja `InvoiceData` — zwraca null jeśli wszystko OK, lub
 * `{field, message}` z pierwszym znalezionym błędem.
 *
 * Symetryczna z walidacją w pietryna `RezerwacjaForm.handleSubmit` + tym
 * co robi `toStripeMetadata`. Frontend = szybki feedback dla użytkownika,
 * server-side będzie i tak ostateczny gatekeeper.
 */
function validateInvoice(
  data: InvoiceData
): { field: string; message: string } | null {
  if (!data.invoiceRequested) return null; // nic do sprawdzania

  if (!data.addressLine1.trim()) {
    return { field: "addressLine1", message: "Adres jest wymagany." };
  }
  if (!data.postalCode.trim()) {
    return { field: "postalCode", message: "Kod pocztowy jest wymagany." };
  }
  if (data.country === "PL" && !/^\d{2}-\d{3}$/.test(data.postalCode.trim())) {
    return {
      field: "postalCode",
      message: "Format kodu pocztowego w Polsce: XX-XXX (np. 00-001).",
    };
  }
  if (!data.city.trim()) {
    return { field: "city", message: "Miasto jest wymagane." };
  }

  // 47U: pola firmy ZAWSZE wymagane gdy invoiceRequested (usunięty
  // warunek `invoiceType === "company"`, bo type zawsze company w UI).
  if (!data.companyName.trim()) {
    return { field: "companyName", message: "Nazwa firmy jest wymagana." };
  }
  if (!data.nip.trim()) {
    return { field: "nip", message: "Numer NIP/VAT jest wymagany." };
  }
  if (data.country === "PL") {
    if (!/^\d{10}$/.test(data.nip.trim())) {
      return {
        field: "nip",
        message: "NIP w Polsce to dokładnie 10 cyfr (bez kresek ani spacji).",
      };
    }
    if (!isValidNipPl(data.nip.trim())) {
      return {
        field: "nip",
        message: "Niepoprawny NIP — suma kontrolna nie zgadza się.",
      };
    }
  }
  return null;
}

/**
 * Lista wszystkich krajów ISO 3166-1 alpha-2 z lokalizowaną nazwą.
 * Chillinlodz jest PL only, więc locale hardcoded na "pl".
 *
 * UWAGA — czemu nie `Intl.supportedValuesOf("region")`:
 *   Argument `'region'` jest stosunkowo nowy w ECMA-402; Node przed v24+
 *   z domyślnym ICU build rzuca `RangeError: Invalid key : region`.
 *   Hardcoded `ISO_COUNTRY_CODES` omija problem runtime support.
 */
function buildCountryList(): Array<{ code: string; name: string }> {
  const displayNames = new Intl.DisplayNames(["pl"], { type: "region" });
  const countries = ISO_COUNTRY_CODES.filter((code) => code !== "PL").map(
    (code) => {
      try {
        return { code, name: displayNames.of(code) || code };
      } catch {
        return { code, name: code };
      }
    }
  );
  countries.sort((a, b) => a.name.localeCompare(b.name, "pl"));
  const polandName = displayNames.of("PL") || "Polska";
  return [{ code: "PL", name: polandName }, ...countries];
}

interface CheckoutFormProps {
  apartment: Listing;
  checkin: string;
  checkout: string;
  guests: number;
  /** Multi-Unit: liczba studiów/jednostek (z URL, z BookingWidget). Domyślnie 1. */
  quantity?: number;
  /** Aktualnie zalogowany user (jeśli jest). Server-side prefill, więc voucher
   *  field pokaże się od razu z kodem usera. Bez SSR-side check'u ten field
   *  nigdy nie pojawi się w HTML zwracanym botom BCom — chronimy parity. */
  currentUser?: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string | null;
  } | null;
  /** Aktywny voucher zalogowanego usera (najnowszy nieuzyty) — jeśli istnieje. */
  activeVoucher?: {
    code: string;
    percentage: number | null;
  } | null;
}

interface CalendarDay {
  date: string;
  available: boolean;
  price: number | null;
}

interface GuestData {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  notes: string;
  acceptedTerms: boolean;
}

const fmtKey = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

const fmtPolish = (s: string) => {
  if (!s) return "—";
  const d = new Date(s + "T00:00:00");
  return d.toLocaleDateString("pl-PL", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
};

// True when the configured publishable key is in TEST mode.
// Used to surface a warning banner w sekcji płatności.
// (loadStripe + stripePromise zostały usunięte — Embedded Checkout SDK ładuje
//  sam siebie w `EmbeddedCheckoutPanel` przez `stripePromise = loadStripe(...)`.)
const IS_TEST_MODE = (
  process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || ""
).startsWith("pk_test_");

export function CheckoutForm({
  apartment,
  checkin,
  checkout,
  guests,
  quantity = 1,
  currentUser,
  activeVoucher,
}: CheckoutFormProps) {
  // Multi-Unit: czy ten apartament jest leaderem grupy? Wtedy cena liczona
  // ×quantity (liczba studiów), a early/late check-in jest niedostępny (v1).
  const isMultiUnit = !!findGroupByLeadingId(apartment.id);
  // ── Step (2-step flow, migracja 2026-05-28) ─────────────────────
  // STEP 'details' — formularz: dane gościa, picker, voucher, faktura, terms.
  // STEP 'payment' — Embedded Stripe Checkout iframe (karta + BLIK + wallets).
  // Sidebar pricing pokazany w obu krokach.
  // Powrót z 'payment' do 'details' (przycisk w EmbeddedCheckoutPanel) czyści
  // sessionData parent NIE musi — komponent payment tworzy nową sesję przy mount,
  // a stara expiruje sama po 30 min.
  const [step, setStep] = useState<"details" | "payment">("details");
  const [stepError, setStepError] = useState<string | null>(null);

  // Ref do sekcji Płatność — używany w handleProceedToPayment do scroll po
  // przejściu STEP 1 → STEP 2. Klient powinien zobaczyć Embedded Stripe Checkout
  // od razu pod nagłówkiem "Płatność", a nie być przeniesiony na samą górę strony.
  const paymentSectionRef = useRef<HTMLElement>(null);

  const [calendarDays, setCalendarDays] = useState<CalendarDay[]>([]);
  const [calendarLoading, setCalendarLoading] = useState(true);

  const [guestData, setGuestData] = useState<GuestData>({
    firstName: currentUser?.firstName || "",
    lastName: currentUser?.lastName || "",
    email: currentUser?.email || "",
    phone: currentUser?.phone || "",
    notes: "",
    acceptedTerms: false,
  });

  const [termsAcceptedAt, setTermsAcceptedAt] = useState<string | null>(null);

  // ── Utworzenie konta (Sub-faza #11) ─────────────────────────────
  // Klient może opcjonalnie utworzyć konto w trakcie rezerwacji
  // (welcome voucher -5%, historia rezerwacji w panelu /konto).
  // Default OFF (opt-in). Gdy zaznaczony — reveal 2 pól hasła.
  //
  // Hasło + powtórzenie są OSOBNYM state (nie w GuestData) bo:
  //   1. Wrażliwe — nie chcemy ich w jednej strukturze z innymi danymi
  //   2. Czyszczone osobno po sukcesie (do bezpieczeństwa pamięci)
  //   3. Pokazywane TYLKO gdy createAccount === true
  //
  // Dla zalogowanych użytkowników (currentUser != null) opcja nie ma
  // sensu — już ma konto. Wtedy createAccount jest forced false + UI hidden.
  const [createAccount, setCreateAccount] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // ── Faktura VAT (Sub-faza 47G #47) ─────────────────────────────
  // Default uncheck (opt-in, decyzja Daniela 2026-05-17 dla pietryny;
  // konsystencja UX dla chillinlodz). Helper `validateInvoice` zwraca
  // pierwszy błąd lub null — wynik trzymamy w `invoiceFieldError`,
  // pokazujemy inline w sekcji + jako "border-red-400" na konkretnym polu.
  const [invoiceData, setInvoiceData] = useState<InvoiceData>(INVOICE_DATA_INITIAL);
  const [invoiceFieldError, setInvoiceFieldError] = useState<
    { field: string; message: string } | null
  >(null);
  // Lista krajów dla dropdown — generowana raz, memo na całe życie komponenta
  // (nie zmienia się bo locale chillinlodz jest stałe = pl).
  const countryList = useMemo(() => buildCountryList(), []);

  // ── Voucher state ──────────────────────────────────────────────
  // Pre-fill kodem usera, ale NIE auto-aplikujemy — gość musi kliknąć
  // "Zastosuj" aby zobaczyć zniżkę. To dodatkowa warstwa: discount
  // pojawia się na ekranie tylko po explicit user action.
  // Early/Late check-in (Sub-faza FAZA 6 — feature 2026-05-27) ──────
  // Stan synchronizowany przez `EarlyLateCheckinPicker` callback onChange.
  // Default 0 = standard godziny (check-in 16:00 / check-out 11:00).
  // extrasGr (groszy) używane do aktualizacji `total` w pricing summary.
  const [earlyHours, setEarlyHours] = useState(0);
  const [lateHours, setLateHours] = useState(0);
  const [extrasGr, setExtrasGr] = useState(0);

  const [voucherCode, setVoucherCode] = useState(activeVoucher?.code || "");
  const [voucherApplied, setVoucherApplied] = useState<{
    code: string;
    percentage: number | null;
    discountAmount: number;
  } | null>(null);
  const [voucherLoading, setVoucherLoading] = useState(false);
  const [voucherError, setVoucherError] = useState<string | null>(null);

  // Old state machinery (clientSecret + intentLoading + submitTriggered + deferred PI)
  // została usunięta — od migracji 2026-05-28 (Embedded Checkout Sessions) Checkout
  // Session jest tworzona w EmbeddedCheckoutPanel.fetchClientSecret przy mount
  // STEP 2 (jeden POST do /api/booking/create-checkout-session per "Przejdź do płatności").

  // ── Fetch calendar to compute exact stay total ───────────────────
  useEffect(() => {
    const start = new Date();
    const end = new Date();
    end.setMonth(end.getMonth() + 12); // rok do przodu — spójnie z BookingWidget

    const ctrl = new AbortController();
    setCalendarLoading(true);
    fetch(
      `/api/booking/calendar?listing_id=${apartment.id}&start_date=${fmtKey(start)}&end_date=${fmtKey(end)}`,
      { signal: ctrl.signal }
    )
      .then((r) => r.json())
      .then((d: { success: boolean; days?: CalendarDay[] }) => {
        if (d.success && d.days) setCalendarDays(d.days);
        setCalendarLoading(false);
      })
      .catch((e: Error) => {
        if (e.name === "AbortError") return;
        setCalendarLoading(false);
      });
    return () => ctrl.abort();
  }, [apartment.id]);

  const priceByDate = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of calendarDays) {
      if (typeof d.price === "number" && d.price > 0) m.set(d.date, d.price);
    }
    return m;
  }, [calendarDays]);

  const nights = useMemo(() => {
    if (!checkin || !checkout) return 0;
    const a = new Date(checkin + "T00:00:00").getTime();
    const b = new Date(checkout + "T00:00:00").getTime();
    return Math.max(0, Math.ceil((b - a) / (1000 * 60 * 60 * 24)));
  }, [checkin, checkout]);

  const accommodation = useMemo(() => {
    if (!checkin || !checkout || nights === 0) return 0;
    let sum = 0;
    const cur = new Date(checkin + "T00:00:00");
    const endDate = new Date(checkout + "T00:00:00");
    while (cur < endDate) {
      sum += priceByDate.get(fmtKey(cur)) ?? apartment.basePrice;
      cur.setDate(cur.getDate() + 1);
    }
    return sum;
  }, [checkin, checkout, nights, priceByDate, apartment.basePrice]);

  const cleaning = nights > 0 ? apartment.cleaningFee : 0;
  // Multi-Unit: cena = quantity × (nocleg per studio + sprzątanie per studio).
  // Dla single-listing quantity=1, więc wartości identyczne jak dotąd.
  const accommodationTotal = accommodation * quantity;
  const cleaningTotal = cleaning * quantity;
  const subtotal = accommodationTotal + cleaningTotal;
  const voucherDiscount = voucherApplied?.discountAmount ?? 0;

  // ── Welcome voucher discount (Wariant C, Sub-faza #11) ─────────
  // Gdy klient zaznaczył checkbox "Utwórz konto", backend AUTOMATYCZNIE
  // aplikuje welcome voucher -5% do accommodation po pomyślnym utworzeniu
  // user. Liczymy LOKALNIE żeby summary sidebar pokazał discount
  // NATYCHMIAST po zaznaczeniu checkboxa (immediate feedback UX —
  // klient widzi obietnicę "voucher automatycznie zniży cenę" spełnioną
  // od razu, bez wymagania wpisania hasła).
  //
  // Hasło walidowane osobno w `accountFieldsValid` + przy finalnym submit
  // (backend rzuca 400 "Hasło min 8 znaków" gdy nieprawidłowe).
  //
  // Warunki:
  //   - createAccount === true (checkbox zaznaczony)
  //   - !currentUser (zalogowany nie tworzy nowego konta)
  //   - body NIE ma voucher_code (auto-apply wyklucza ręczny voucher)
  //
  // WELCOME_VOUCHER_PERCENTAGE = 5 (z lib/voucher.ts — sync z backend).
  // Discount of accommodation only (NOT total — zgodne z validateVoucher).
  const willCreateAccountWithVoucher =
    !currentUser && createAccount && !voucherApplied;
  const welcomeVoucherDiscount = willCreateAccountWithVoucher
    ? Math.round(accommodationTotal * 5) / 100
    : 0;

  // Total uwzględnia OBA discounts (w praktyce tylko jeden naraz —
  // willCreateAccountWithVoucher wyklucza voucherApplied i vice versa)
  // oraz extras early/late check-in (FAZA 6 — dodawane DO total, nie odjmowane).
  // Voucher rabat dotyczy TYLKO noclegu (NIE extras) — zgodnie z Decyzją 9 spec.
  const extrasPln = extrasGr / 100;
  const total = Math.max(
    0,
    subtotal - voucherDiscount - welcomeVoucherDiscount + extrasPln
  );
  const avgPerNight = nights > 0 ? Math.round(accommodation / nights) : 0;

  // ── Voucher: apply / remove ─────────────────────────────────────
  const handleApplyVoucher = async () => {
    const code = voucherCode.trim();
    if (!code) return;
    setVoucherLoading(true);
    setVoucherError(null);
    try {
      const res = await fetch("/api/voucher/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, amount: subtotal }),
      });
      const d = await res.json();
      if (!res.ok || !d.valid) {
        throw new Error(d.error || "Voucher nieprawidłowy");
      }
      setVoucherApplied({
        code: d.code,
        percentage: d.percentage,
        discountAmount: d.discountAmount,
      });
    } catch (e) {
      setVoucherError((e as Error).message);
      setVoucherApplied(null);
    } finally {
      setVoucherLoading(false);
    }
  };

  const handleRemoveVoucher = () => {
    setVoucherApplied(null);
    setVoucherError(null);
  };

  // Re-validate voucher gdy subtotal się zmieni (np. ceny dni z Hostify
  // dotarły później). Discount = % od subtotal, więc trzeba przeliczyć.
  useEffect(() => {
    if (voucherApplied && subtotal > 0 && voucherApplied.percentage !== null) {
      const newDiscount = Math.round(
        (subtotal * voucherApplied.percentage) / 100
      );
      if (newDiscount !== voucherApplied.discountAmount) {
        setVoucherApplied({ ...voucherApplied, discountAmount: newDiscount });
      }
    }
  }, [subtotal, voucherApplied]);

  // Walidacja konta — Sub-faza #11.
  // Gdy createAccount=true, wymagamy: hasło min 8 znaków + match z powtórz.
  // Gdy createAccount=false, te pola są ignored (form valid niezależnie).
  const accountFieldsValid =
    !createAccount ||
    (password.length >= 8 && password === passwordConfirm);

  const guestFormValid =
    guestData.firstName.trim().length > 1 &&
    guestData.lastName.trim().length > 1 &&
    /\S+@\S+\.\S+/.test(guestData.email) &&
    guestData.phone.trim().length >= 6 &&
    guestData.acceptedTerms &&
    accountFieldsValid;

  /**
   * Budowa requestBody dla /api/booking/create-checkout-session.
   * Wywoływane w momencie kliku "Przejdź do płatności" — body jest zamrożone
   * w state EmbeddedCheckoutPanel (przekazane jako prop), więc późniejsze
   * zmiany state w CheckoutForm NIE wpłyną na payload do Stripe.
   * Klient może wrócić do STEP 1, zmienić dane i ponownie kliknąć "Przejdź" —
   * wtedy ta funkcja zostanie wywołana ponownie z nowymi wartościami.
   */
  const buildRequestBody = (): CreateCheckoutSessionBody => ({
    listing_id: apartment.id,
    listing_name: apartment.name,
    apartment_slug: apartment.slug,
    checkin,
    checkout,
    guests,
    // Multi-Unit: ile studiów (server pomnoży cenę ×quantity po weryfikacji).
    ...(quantity > 1 ? { quantity } : {}),
    // Cena PER JEDNOSTKĘ — server weryfikuje per-unit z Hostify, potem mnoży.
    accommodation_price: accommodation,
    cleaning_fee: cleaning || undefined,
    currency: apartment.currency,
    voucher_code: voucherApplied?.code || null,
    guest: {
      firstName: guestData.firstName.trim(),
      lastName: guestData.lastName.trim(),
      email: guestData.email.trim(),
      phone: guestData.phone.trim(),
      notes: guestData.notes.trim(),
    },
    terms_accepted_at: termsAcceptedAt || new Date().toISOString(),
    invoice: invoiceData.invoiceRequested
      ? {
          invoiceRequested: true,
          invoiceType: invoiceData.invoiceType,
          invoiceCompanyName: invoiceData.companyName.trim(),
          invoiceNip: invoiceData.nip.trim(),
          invoiceAddressLine1: invoiceData.addressLine1.trim(),
          invoiceAddressLine2: invoiceData.addressLine2.trim() || undefined,
          invoicePostalCode: invoiceData.postalCode.trim(),
          invoiceCity: invoiceData.city.trim(),
          invoiceCountry: invoiceData.country,
        }
      : { invoiceRequested: false },
    ...(createAccount ? { createAccount: true, password } : { createAccount: false }),
    ...(earlyHours > 0 ? { earlyCheckinHours: earlyHours } : {}),
    ...(lateHours > 0 ? { lateCheckoutHours: lateHours } : {}),
  });

  /**
   * Handler dla przycisku "Przejdź do płatności" (STEP 1 → STEP 2).
   * Waliduje WSZYSTKO co da się zwalidować lokalnie zanim wyślemy do backendu:
   *   - guestFormValid (imię, nazwisko, email, phone, terms, accountFields)
   *   - termsAcceptedAt (musi być ustawiony)
   *   - total > 0 (klient wybrał daty)
   *   - invoice (gdy invoiceRequested — pełna walidacja przez validateInvoice)
   * Backend (/api/booking/create-checkout-session) i tak waliduje wszystko
   * ponownie server-side, ale lokalna walidacja daje lepszy UX (instant feedback).
   */
  const handleProceedToPayment = () => {
    setStepError(null);
    setInvoiceFieldError(null);

    if (!guestFormValid) {
      setStepError(
        "Uzupełnij dane kontaktowe i zaakceptuj regulamin powyżej."
      );
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (!termsAcceptedAt) {
      setStepError("Zaznacz akceptację regulaminu i polityki prywatności.");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (total <= 0) {
      setStepError("Kwota rezerwacji jest nieprawidłowa.");
      return;
    }

    const invoiceErr = validateInvoice(invoiceData);
    if (invoiceErr) {
      setInvoiceFieldError(invoiceErr);
      setStepError(`Faktura: ${invoiceErr.message}`);
      return;
    }

    // Wszystko OK — przechodzimy do płatności.
    // EmbeddedCheckoutPanel zostanie zmountowany w STEP 2 i wywoła
    // fetchClientSecret → POST do /api/booking/create-checkout-session.
    setStep("payment");

    // Scroll do sekcji Płatność (NIE na samą górę strony) żeby klient widział
    // Embedded Stripe Checkout od razu pod nagłówkiem "Płatność". Bez tego klient
    // ląduje na górze strony i musi sam scrollować w dół.
    // setTimeout 100ms żeby React zdążył zmountować sekcję ze step='payment'
    // i ref.current było już ustawione przed scroll.
    setTimeout(() => {
      paymentSectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 100);
  };

  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-[1fr_420px]">
      {/* ── Left: form ────────────────────────────────────────────── */}
      <div className="space-y-8">
        {/* Sekcja 1: Twoja podróż */}
        <section className="rounded-2xl bg-white border border-neutral-200 p-6">
          <h2 className="text-xl font-medium text-brand-dark mb-5">
            Twoja podróż
          </h2>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-700 mb-1">
                Daty
              </div>
              <div className="text-neutral-900">
                {fmtPolish(checkin)} → {fmtPolish(checkout)}
              </div>
              <div className="text-xs text-neutral-500 mt-0.5">
                {nights} {nights === 1 ? "noc" : nights < 5 ? "noce" : "nocy"}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-700 mb-1">
                Goście
              </div>
              <div className="text-neutral-900">
                {guests} {guests === 1 ? "gość" : "gości"}
              </div>
              {quantity > 1 && (
                <div className="text-xs text-neutral-500 mt-0.5">
                  {quantity} studia
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Sekcja 2: Dane gościa */}
        <section className="rounded-2xl bg-white border border-neutral-200 p-6">
          <h2 className="text-xl font-medium text-brand-dark mb-5">
            Dane kontaktowe
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field
              label="Imię"
              value={guestData.firstName}
              onChange={(v) =>
                setGuestData((s) => ({ ...s, firstName: v }))
              }
              required
            />
            <Field
              label="Nazwisko"
              value={guestData.lastName}
              onChange={(v) =>
                setGuestData((s) => ({ ...s, lastName: v }))
              }
              required
            />
            <Field
              label="Email"
              type="email"
              value={guestData.email}
              onChange={(v) => setGuestData((s) => ({ ...s, email: v }))}
              required
            />
            <Field
              label="Telefon"
              type="tel"
              value={guestData.phone}
              onChange={(v) => setGuestData((s) => ({ ...s, phone: v }))}
              required
            />
            <div className="sm:col-span-2">
              <Field
                label="Uwagi (opcjonalnie)"
                value={guestData.notes}
                onChange={(v) => setGuestData((s) => ({ ...s, notes: v }))}
                multiline
              />
            </div>
          </div>

          {/* ── Utworzenie konta (Sub-faza #11) ──────────────────────
              Pokazujemy TYLKO niezalogowanym (currentUser === null)
              — zalogowani już mają konto, opcja niesensowna. */}
          {!currentUser && (
            <div className="mt-5 pt-5 border-t border-neutral-200">
              <label className="flex items-start gap-3 cursor-pointer group">
                <input
                  type="checkbox"
                  checked={createAccount}
                  onChange={(e) => {
                    setCreateAccount(e.target.checked);
                    // Reset pól hasła gdy odznaczono — bezpieczeństwo
                    if (!e.target.checked) {
                      setPassword("");
                      setPasswordConfirm("");
                    }
                  }}
                  className="mt-1 h-4 w-4 rounded border-neutral-300 text-brand-dark focus:ring-brand-dark"
                />
                <span className="text-sm text-neutral-700 leading-snug">
                  <span className="font-medium text-brand-dark group-hover:underline">
                    Utwórz konto + odbierz -5% od razu
                  </span>
                  <br />
                  <span className="text-xs text-neutral-500">
                    Welcome voucher <strong>-5%</strong> automatycznie zniży
                    cenę <strong>tej rezerwacji</strong> + dostaniesz dostęp
                    do historii rezerwacji w panelu klienta.
                  </span>
                </span>
              </label>


              {/* Pola hasła — reveal po zaznaczeniu checkboxa */}
              {createAccount && (
                <div className="mt-4 pl-7 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-neutral-600 mb-1">
                        Hasło{" "}
                        <span className="text-neutral-400 font-normal">
                          (min 8 znaków)
                        </span>
                      </label>
                      <div className="relative">
                        <input
                          type={showPassword ? "text" : "password"}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          autoComplete="new-password"
                          minLength={8}
                          className="w-full rounded-lg border border-neutral-300 px-3 py-2 pr-10 text-sm outline-none focus:border-brand-dark focus:ring-1 focus:ring-brand-dark transition"
                          placeholder="••••••••"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((s) => !s)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-neutral-500 hover:text-brand-dark px-1.5 py-0.5"
                          aria-label={
                            showPassword ? "Ukryj hasło" : "Pokaż hasło"
                          }
                        >
                          {showPassword ? "Ukryj" : "Pokaż"}
                        </button>
                      </div>
                      {password.length > 0 && password.length < 8 && (
                        <p className="text-xs text-amber-600 mt-1">
                          Hasło musi mieć minimum 8 znaków (masz {password.length})
                        </p>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-neutral-600 mb-1">
                        Powtórz hasło
                      </label>
                      <input
                        type={showPassword ? "text" : "password"}
                        value={passwordConfirm}
                        onChange={(e) => setPasswordConfirm(e.target.value)}
                        autoComplete="new-password"
                        className={`w-full rounded-lg border px-3 py-2 text-sm outline-none focus:ring-1 transition ${
                          passwordConfirm.length > 0 &&
                          passwordConfirm !== password
                            ? "border-red-400 focus:border-red-500 focus:ring-red-500"
                            : "border-neutral-300 focus:border-brand-dark focus:ring-brand-dark"
                        }`}
                        placeholder="••••••••"
                      />
                      {passwordConfirm.length > 0 &&
                        passwordConfirm !== password && (
                          <p className="text-xs text-red-600 mt-1">
                            Hasła nie pasują do siebie
                          </p>
                        )}
                    </div>
                  </div>
                  <p className="text-xs text-neutral-500">
                    Konto zostanie utworzone natychmiast po zatwierdzeniu
                    formularza. Welcome voucher znajdziesz w sekcji{" "}
                    <strong>Moje vouchery</strong> w panelu klienta.
                  </p>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Sekcja 2.9: Opcje dodatkowe — Early/Late check-in (FAZA 6, feature 2026-05-27)
            ──────────────────────────────────────────────────────
            Premium add-on: klient płaci 50 zł/h (TIER A ≤6 osób) lub
            100 zł/h (TIER B >6 osób) za wcześniejsze meldowanie / późniejsze
            wymeldowanie. Collapsed by default (decyzja 8 spec).
            Renderowane TYLKO gdy są wybrane daty (potrzebne do Hostify check).
            UMIESZCZONA PRZED Regulaminem — osobna ramka, czytelna hierarchia
            (Daniel UX feedback 2026-05-27 wieczór). */}
        {nights > 0 && !isMultiUnit && (
          <EarlyLateCheckinPicker
            apartmentSlug={apartment.slug}
            checkInDate={checkin}
            checkOutDate={checkout}
            onChange={(early, late, gr) => {
              setEarlyHours(early);
              setLateHours(late);
              setExtrasGr(gr);
            }}
            disabled={false}
          />
        )}

        {/* Sekcja 3: Polityka anulowania (akceptacja) */}
        <section className="rounded-2xl bg-white border border-neutral-200 p-6">
          <h2 className="text-xl font-medium text-brand-dark mb-3">
            Regulamin
          </h2>
          <p className="text-sm text-neutral-600 mb-4">
            Rezerwując potwierdzasz akceptację regulaminu i polityki
            prywatności apartamentów Chill In Łódź.
          </p>
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={guestData.acceptedTerms}
              onChange={(e) => {
                const checked = e.target.checked;
                setGuestData((s) => ({ ...s, acceptedTerms: checked }));
                // Timestamp łapiemy PRZY PIERWSZYM zaznaczeniu — odznaczenie/ponowne nie nadpisuje
                // (audit: dowód że zgoda została wyrażona).
                if (checked) {
                  setTermsAcceptedAt((prev) => prev ?? new Date().toISOString());
                }
              }}
              className="mt-1 h-4 w-4 rounded border-neutral-300 text-brand-dark focus:ring-brand-dark"
            />
            <span className="text-sm text-neutral-700">
              Akceptuję{" "}
              <a
                href="/regulamin"
                target="_blank"
                className="underline hover:text-brand-dark"
              >
                regulamin
              </a>{" "}
              i{" "}
              <a
                href="/polityka-prywatnosci"
                target="_blank"
                className="underline hover:text-brand-dark"
              >
                politykę prywatności
              </a>
              .
            </span>
          </label>
        </section>

        {/* Sekcja 3.5: Faktura VAT (Sub-faza 47G #47) ─────────────────
            Checkbox opt-in. Conditional render pełnej sekcji gdy zaznaczone.
            Walidacja w `validateInvoice()`, błąd pokazywany inline +
            highlighting konkretnego pola border-red. */}
        <section className="rounded-2xl bg-white border border-neutral-200 p-6">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={invoiceData.invoiceRequested}
              onChange={(e) => {
                setInvoiceData((s) => ({
                  ...s,
                  invoiceRequested: e.target.checked,
                }));
                setInvoiceFieldError(null);
              }}
              className="mt-1 h-4 w-4 rounded border-neutral-300 text-brand-dark focus:ring-brand-dark"
            />
            <div className="flex-1">
              <span className="flex items-center gap-1.5 text-base font-medium text-brand-dark">
                <FileText size={16} aria-hidden="true" />
                Chcę otrzymać fakturę VAT (8%)
              </span>
              <span className="block text-sm text-neutral-600 mt-1 leading-relaxed">
                Wystawimy fakturę w ciągu 7 dni od zakończenia pobytu
                i wyślemy na podany adres e-mail.
              </span>
            </div>
          </label>

          {invoiceData.invoiceRequested && (
            <div className="mt-5 space-y-4 rounded-lg border border-neutral-200 bg-neutral-50 p-4">
              {/* 47U: usunięty fieldset z radio private/company.
                  Faktura VAT zawsze dla firmy — pola firmy zawsze widoczne. */}

              {/* Pola firmy — zawsze widoczne gdy invoiceRequested */}
              {true && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium uppercase tracking-wider text-neutral-700 mb-1.5">
                      Nazwa firmy <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={invoiceData.companyName}
                      onChange={(e) =>
                        setInvoiceData((s) => ({
                          ...s,
                          companyName: e.target.value,
                        }))
                      }
                      placeholder="ACME sp. z o.o."
                      maxLength={200}
                      className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-neutral-800 outline-none transition focus:border-brand-dark focus:ring-1 focus:ring-brand-dark ${
                        invoiceFieldError?.field === "companyName"
                          ? "border-red-400"
                          : "border-neutral-300"
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium uppercase tracking-wider text-neutral-700 mb-1.5">
                      {invoiceData.country === "PL"
                        ? "NIP"
                        : "Numer VAT / Tax ID"}{" "}
                      <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={invoiceData.nip}
                      onChange={(e) =>
                        setInvoiceData((s) => ({ ...s, nip: e.target.value }))
                      }
                      placeholder={
                        invoiceData.country === "PL"
                          ? "1234567890"
                          : "np. DE123456789, GB123456789, US12-3456789"
                      }
                      maxLength={50}
                      inputMode={invoiceData.country === "PL" ? "numeric" : "text"}
                      className={`w-full rounded-lg border bg-white px-3 py-2 text-sm font-mono text-neutral-800 outline-none transition focus:border-brand-dark focus:ring-1 focus:ring-brand-dark ${
                        invoiceFieldError?.field === "nip"
                          ? "border-red-400"
                          : "border-neutral-300"
                      }`}
                    />
                  </div>
                </div>
              )}

              {/* Adres do faktury — zawsze widoczny gdy invoiceRequested */}
              <div className="space-y-3 pt-3 border-t border-neutral-200">
                <div className="text-xs font-bold uppercase tracking-wider text-neutral-700">
                  Adres do faktury
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-600 mb-1.5">
                    Ulica i numer <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={invoiceData.addressLine1}
                    onChange={(e) =>
                      setInvoiceData((s) => ({
                        ...s,
                        addressLine1: e.target.value,
                      }))
                    }
                    placeholder="ul. Marszałkowska 1"
                    maxLength={200}
                    className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-neutral-800 outline-none transition focus:border-brand-dark focus:ring-1 focus:ring-brand-dark ${
                      invoiceFieldError?.field === "addressLine1"
                        ? "border-red-400"
                        : "border-neutral-300"
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-600 mb-1.5">
                    Lokal / piętro (opcjonalnie)
                  </label>
                  <input
                    type="text"
                    value={invoiceData.addressLine2}
                    onChange={(e) =>
                      setInvoiceData((s) => ({
                        ...s,
                        addressLine2: e.target.value,
                      }))
                    }
                    placeholder="m. 5, II piętro"
                    maxLength={200}
                    className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-800 outline-none transition focus:border-brand-dark focus:ring-1 focus:ring-brand-dark"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-1">
                    <label className="block text-xs font-medium text-neutral-600 mb-1.5">
                      {invoiceData.country === "PL" ? "Kod pocztowy" : "Kod / ZIP"}{" "}
                      <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={invoiceData.postalCode}
                      onChange={(e) =>
                        setInvoiceData((s) => ({
                          ...s,
                          postalCode: e.target.value,
                        }))
                      }
                      placeholder={
                        invoiceData.country === "PL"
                          ? "00-001"
                          : "np. 10115, SW1A 1AA"
                      }
                      maxLength={20}
                      className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-neutral-800 outline-none transition focus:border-brand-dark focus:ring-1 focus:ring-brand-dark ${
                        invoiceFieldError?.field === "postalCode"
                          ? "border-red-400"
                          : "border-neutral-300"
                      }`}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-neutral-600 mb-1.5">
                      Miasto <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={invoiceData.city}
                      onChange={(e) =>
                        setInvoiceData((s) => ({ ...s, city: e.target.value }))
                      }
                      placeholder="Warszawa"
                      maxLength={100}
                      className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-neutral-800 outline-none transition focus:border-brand-dark focus:ring-1 focus:ring-brand-dark ${
                        invoiceFieldError?.field === "city"
                          ? "border-red-400"
                          : "border-neutral-300"
                      }`}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-600 mb-1.5">
                    Kraj
                  </label>
                  <div className="relative">
                    <select
                      value={invoiceData.country}
                      onChange={(e) =>
                        setInvoiceData((s) => ({ ...s, country: e.target.value }))
                      }
                      className="w-full appearance-none rounded-lg border border-neutral-300 bg-white px-3 py-2 pr-9 text-sm text-neutral-800 outline-none transition focus:border-brand-dark focus:ring-1 focus:ring-brand-dark"
                    >
                      {countryList.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      size={14}
                      className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400"
                      aria-hidden="true"
                    />
                  </div>
                </div>
              </div>

              {/* Inline field error */}
              {invoiceFieldError && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3">
                  <AlertCircle size={14} className="text-red-500 mt-0.5 shrink-0" />
                  <p className="text-sm text-red-700">{invoiceFieldError.message}</p>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Sekcja 3.6: Voucher — TYLKO dla zalogowanych userów.
            Niezalogowani goście nie widzą tej sekcji w ogóle (HTML SSR
            jej nie zawiera) — boty BCom skanujące stronę nigdy nie
            zobaczą zniżek. */}
        {currentUser && (
          <section className="rounded-2xl bg-white border border-neutral-200 p-6">
            <h2 className="text-xl font-medium text-brand-dark mb-3">
              Voucher / kod rabatowy
            </h2>
            {voucherApplied ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 flex items-start gap-3">
                <Sparkles
                  size={20}
                  className="text-emerald-600 shrink-0 mt-0.5"
                />
                <div className="flex-1">
                  <p className="text-sm font-semibold text-emerald-900">
                    Voucher zastosowany:{" "}
                    {voucherApplied.percentage !== null
                      ? `-${voucherApplied.percentage}%`
                      : `-${voucherApplied.discountAmount} ${apartment.currency}`}
                  </p>
                  <p className="text-xs text-emerald-800 mt-1">
                    Kod{" "}
                    <span className="font-mono font-medium">
                      {voucherApplied.code}
                    </span>{" "}
                    · oszczędzasz {voucherApplied.discountAmount}{" "}
                    {apartment.currency}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRemoveVoucher}
                  className="text-xs text-emerald-700 hover:text-emerald-900 underline underline-offset-2"
                >
                  Usuń
                </button>
              </div>
            ) : (
              <>
                <p className="text-sm text-neutral-600 mb-4">
                  {activeVoucher
                    ? "Twój voucher jest gotowy do wykorzystania. Kliknij Zastosuj, żeby zobaczyć finalną cenę."
                    : "Wpisz kod, jeśli masz aktywny voucher."}
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={voucherCode}
                    onChange={(e) => setVoucherCode(e.target.value.toUpperCase())}
                    placeholder="WELCOME-XXXXXX"
                    className="flex-1 rounded-lg border border-neutral-300 px-3 py-2 text-sm font-mono outline-none focus:border-brand-dark focus:ring-1 focus:ring-brand-dark transition"
                  />
                  <button
                    type="button"
                    onClick={handleApplyVoucher}
                    disabled={!voucherCode.trim() || voucherLoading || subtotal <= 0}
                    className={`rounded-lg px-5 py-2 text-sm font-medium text-white transition ${
                      !voucherCode.trim() || voucherLoading || subtotal <= 0
                        ? "bg-neutral-300 cursor-not-allowed"
                        : "bg-brand-dark hover:bg-neutral-700"
                    }`}
                  >
                    {voucherLoading ? "…" : "Zastosuj"}
                  </button>
                </div>
                {voucherError && (
                  <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3">
                    <AlertCircle
                      size={14}
                      className="text-red-500 mt-0.5 shrink-0"
                    />
                    <p className="text-xs text-red-700">{voucherError}</p>
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {/* Sekcja 4: Płatność.
            2-step flow (migracja 2026-05-28):
              STEP 1 ('details'): przycisk "Przejdź do płatności" + walidacja
              STEP 2 ('payment'): Embedded Stripe Checkout iframe (karta + BLIK + wallets)
            Cała sekcja zawsze widoczna (sidebar pricing jest stały),
            renderuje conditional content na podstawie `step`.
            Ref użyty w handleProceedToPayment — scroll do tej sekcji po STEP 1→2. */}
        <section
          ref={paymentSectionRef}
          className="rounded-2xl bg-white border border-neutral-200 p-6 scroll-mt-24"
        >
          <h2 className="text-xl font-medium text-brand-dark mb-3">
            Płatność
          </h2>
          <p className="text-sm text-neutral-600 mb-5 flex items-center gap-2">
            <Lock size={14} className="text-neutral-400" />
            Bezpieczna płatność przez Stripe — karta, BLIK, Apple Pay,
            Google Pay
          </p>

          {IS_TEST_MODE && (
            <div className="mb-5 flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4">
              <AlertTriangle
                size={20}
                className="text-amber-600 shrink-0 mt-0.5"
              />
              <div className="text-sm text-amber-900 leading-relaxed">
                <p className="font-semibold mb-1">
                  To jest płatność testowa
                </p>
                <p className="text-xs">
                  Twoja karta nie zostanie obciążona. Aby zasymulować
                  płatność, użyj testowej karty Stripe:
                </p>
                <ul className="mt-2 space-y-0.5 text-xs font-mono">
                  <li>
                    Numer:{" "}
                    <span className="bg-amber-100 px-1.5 rounded">
                      4242 4242 4242 4242
                    </span>
                  </li>
                  <li>
                    Data:{" "}
                    <span className="bg-amber-100 px-1.5 rounded">
                      12/30
                    </span>{" "}
                    · CVC{" "}
                    <span className="bg-amber-100 px-1.5 rounded">123</span>
                  </li>
                </ul>
              </div>
            </div>
          )}

          {total <= 0 ? (
            <p className="text-sm text-neutral-500">
              Wybierz daty pobytu żeby zobaczyć formularz płatności.
            </p>
          ) : step === "details" ? (
            // STEP 1 — przycisk "Przejdź do płatności"
            <>
              {stepError && (
                <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3">
                  <AlertCircle
                    size={16}
                    className="text-red-500 mt-0.5 shrink-0"
                  />
                  <div className="text-xs text-red-700">{stepError}</div>
                </div>
              )}
              <button
                type="button"
                onClick={handleProceedToPayment}
                disabled={!guestFormValid || total <= 0}
                className={`w-full rounded-lg py-3.5 text-sm font-semibold text-white transition-all flex items-center justify-center gap-2 ${
                  !guestFormValid || total <= 0
                    ? "bg-neutral-300 cursor-not-allowed"
                    : "bg-brand-dark hover:bg-neutral-800 active:scale-[0.99]"
                }`}
              >
                <Lock size={14} />
                Przejdź do płatności {total} {apartment.currency}
                <ArrowRight size={14} />
                {IS_TEST_MODE && (
                  <span className="ml-1 rounded bg-amber-300 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                    TEST
                  </span>
                )}
              </button>
              <p className="mt-3 text-center text-xs text-neutral-500">
                Następny krok: bezpieczna płatność przez Stripe (karta, BLIK,
                Apple Pay, Google Pay).
              </p>
            </>
          ) : (
            // STEP 2 — Embedded Stripe Checkout
            // requestBody zamrożony w momencie kliku "Przejdź do płatności"
            // (poprzez wywołanie buildRequestBody() przy mount EmbeddedCheckoutPanel).
            // Klient może wrócić do STEP 1 i zmienić dane — przy ponownym wejściu
            // do STEP 2 powstanie nowa Session z nowymi danymi.
            <EmbeddedCheckoutPanel
              requestBody={buildRequestBody()}
              onBack={() => {
                setStep("details");
                setStepError(null);
              }}
            />
          )}
        </section>
      </div>

      {/* ── Right: sticky summary ─────────────────────────────────── */}
      <aside className="lg:sticky lg:top-24 self-start">
        <div className="rounded-2xl bg-white border border-neutral-200 overflow-hidden shadow-sm">
          {/* Apartment preview */}
          <div className="flex gap-3 p-4 border-b border-neutral-200">
            <div className="relative w-20 h-20 rounded-lg overflow-hidden bg-neutral-100 shrink-0">
              {apartment.images[0]?.url && (
                <Image
                  src={apartment.images[0].url}
                  alt={apartment.name}
                  fill
                  sizes="80px"
                  loading="lazy"
                  className="object-cover"
                />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-xs text-neutral-500 mb-1">
                {apartment.address.city}
              </div>
              <h3 className="text-sm font-medium text-brand-dark line-clamp-2">
                {apartment.name}
              </h3>
            </div>
          </div>

          {/* Trip details */}
          <div className="p-4 border-b border-neutral-200 space-y-3 text-sm">
            <div className="flex items-start justify-between">
              <span className="flex items-center gap-2 text-neutral-700">
                <CalendarDays size={14} className="text-neutral-400" />
                Daty
              </span>
              <span className="text-right text-neutral-900">
                <div>{fmtPolish(checkin)}</div>
                <div className="text-xs text-neutral-500">
                  → {fmtPolish(checkout)}
                </div>
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-neutral-700">
                <Users size={14} className="text-neutral-400" />
                Goście
              </span>
              <span className="text-neutral-900">
                {guests}
                {quantity > 1 ? ` · ${quantity} studia` : ""}
              </span>
            </div>
          </div>

          {/* Price breakdown */}
          <div className="p-4 space-y-3 text-sm">
            {calendarLoading ? (
              <div className="flex items-center justify-center gap-2 py-4 text-xs text-neutral-500">
                <Loader2 size={14} className="animate-spin" />
                Obliczam cenę…
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between">
                  <span className="flex items-center gap-2 text-neutral-700">
                    <CalendarDays
                      size={14}
                      className="text-neutral-400 mt-0.5"
                    />
                    <span className="underline decoration-dotted underline-offset-2">
                      {avgPerNight} {apartment.currency} × {nights}{" "}
                      {nights === 1
                        ? "noc"
                        : nights < 5
                          ? "noce"
                          : "nocy"}
                      {quantity > 1 ? ` × ${quantity} studia` : ""}
                    </span>
                  </span>
                  <span className="text-neutral-900 tabular-nums">
                    {accommodationTotal} {apartment.currency}
                  </span>
                </div>
                {cleaningTotal > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-neutral-700">
                      <Sparkles size={14} className="text-neutral-400" />
                      Sprzątanie{quantity > 1 ? ` × ${quantity}` : ""}
                    </span>
                    <span className="text-neutral-900 tabular-nums">
                      {cleaningTotal} {apartment.currency}
                    </span>
                  </div>
                )}
                {voucherApplied && (
                  <div className="flex items-center justify-between text-emerald-700">
                    <span className="flex items-center gap-2">
                      <Sparkles size={14} />
                      Voucher (-{voucherApplied.percentage}%)
                    </span>
                    <span className="tabular-nums font-medium">
                      -{voucherApplied.discountAmount} {apartment.currency}
                    </span>
                  </div>
                )}
                {/* Sub-faza #11 — Welcome voucher auto-applied gdy klient
                    tworzy konto z poprawnym hasłem. Wyklucza voucherApplied
                    (warunek `!voucherApplied` w willCreateAccountWithVoucher). */}
                {willCreateAccountWithVoucher && (
                  <div className="flex items-center justify-between text-emerald-700">
                    <span className="flex items-center gap-2">
                      <Sparkles size={14} />
                      Welcome voucher (-5%)
                    </span>
                    <span className="tabular-nums font-medium">
                      -{welcomeVoucherDiscount} {apartment.currency}
                    </span>
                  </div>
                )}
                {/* Early/Late check-in extras (FAZA 6, feature 2026-05-27).
                    Pokazujemy osobne wiersze dla early i late żeby klient
                    widział breakdown — co dokładnie kupuje. Voucher rabat NIE
                    obejmuje extras (decyzja 9 spec — wiersz przed Razem).
                    Cena per godzina liczona przez calculatePrice z lib
                    (TIER A 50 zł/h ≤6 osób / TIER B 100 zł/h >6 osób) —
                    dokładny breakdown bez floating point błędów. */}
                {earlyHours > 0 && (
                  <div className="flex items-center justify-between text-neutral-700">
                    <span className="flex items-center gap-2">
                      <CalendarDays size={14} className="text-neutral-400" />
                      Wcześniejsze meldowanie ({earlyHours}h)
                    </span>
                    <span className="tabular-nums">
                      +{calculateExtrasPrice(earlyHours, apartment.maxGuests) / 100}{" "}
                      {apartment.currency}
                    </span>
                  </div>
                )}
                {lateHours > 0 && (
                  <div className="flex items-center justify-between text-neutral-700">
                    <span className="flex items-center gap-2">
                      <CalendarDays size={14} className="text-neutral-400" />
                      Późniejsze wymeldowanie ({lateHours}h)
                    </span>
                    <span className="tabular-nums">
                      +{calculateExtrasPrice(lateHours, apartment.maxGuests) / 100}{" "}
                      {apartment.currency}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between border-t border-neutral-200 pt-3 text-base font-semibold text-neutral-900">
                  <span className="flex items-center gap-2">
                    <Receipt size={15} className="text-neutral-500" />
                    Razem
                  </span>
                  <span className="tabular-nums">
                    {total} {apartment.currency}
                  </span>
                </div>
              </>
            )}
          </div>
        </div>

        <p className="mt-4 px-2 text-xs text-neutral-500 leading-relaxed">
          Płatność jest przetwarzana przez Stripe. Po sukcesie dostaniesz
          email z potwierdzeniem rezerwacji oraz dane do kontaktu.
        </p>
      </aside>
    </div>
  );
}

// ── Reusable input field ─────────────────────────────────────────────
interface FieldProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
  multiline?: boolean;
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  required,
  multiline,
}: FieldProps) {
  return (
    <label className="block">
      <span className="block text-[11px] font-bold uppercase tracking-wider text-neutral-700 mb-1">
        {label}
        {required && <span className="text-red-500"> *</span>}
      </span>
      {multiline ? (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={3}
          className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 outline-none focus:border-brand-dark focus:ring-1 focus:ring-brand-dark transition"
        />
      ) : (
        <input
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 outline-none focus:border-brand-dark focus:ring-1 focus:ring-brand-dark transition"
        />
      )}
    </label>
  );
}
