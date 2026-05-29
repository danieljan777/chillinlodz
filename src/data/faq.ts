/**
 * FAQ — Często zadawane pytania (chillinlodz.pl)
 *
 * 15 pytań w 6 kategoriach, zoptymalizowanych pod:
 *   - SEO long-tail (każde pytanie = potencjalny query w Google)
 *   - Rich Results JSON-LD FAQPage schema (renderowane w `app/faq/page.tsx`)
 *   - Wsparcie sprzedażowe (klient dostaje odpowiedź zanim zrezygnuje)
 *
 * Dodanie nowego pytania:
 *   1. Dodaj wpis w odpowiedniej kategorii poniżej
 *   2. `id` musi być stabilne i URL-safe (używane w hash anchor + JSON-LD)
 *   3. `answer` może zawierać proste tagi HTML: <strong>, <a>, <br />.
 *      NIE używaj bloków, list <ul>/<ol> bezpośrednio — to psuje czytelność
 *      w Google rich snippets. Trzymaj odpowiedzi krótkie (max ~300 znaków).
 *
 * Modyfikacja istniejącego pytania:
 *   - NIE zmieniaj `id` (zerwie URL anchory + zaindeksowane w Google)
 *   - Zmieniaj `question` ostrożnie (zmiana = nowy query, traci ranking)
 *   - `answer` można zmieniać swobodnie
 *
 * Aktualizacja przy zmianie polityk:
 *   - Refund 7+/1-7/0 — `cancellation-policy`
 *   - Welcome voucher -5% — `customer-account`
 *   - Early/Late check-in pricing/hours — `early-late-checkin`
 *   - BLIK / Stripe metody — `payment-methods`
 */

export interface FaqQuestion {
  /** Stabilne URL-safe id — używane w hash anchor + JSON-LD itemProp. */
  id: string;
  question: string;
  /** Plain text + dozwolone tagi: <strong>, <a>, <br />. Max ~300 znaków. */
  answer: string;
}

export interface FaqCategory {
  id: string;
  title: string;
  /** Lucide-react icon name (importowane w app/faq/page.tsx z lucide-react). */
  icon: string;
  questions: FaqQuestion[];
}

export const FAQ_CATEGORIES: FaqCategory[] = [
  // ─── Rezerwacja i ceny ─────────────────────────────────────────
  {
    id: "rezerwacja",
    title: "Rezerwacja i ceny",
    icon: "CalendarCheck",
    questions: [
      {
        id: "jak-zarezerwowac",
        question: "Jak zarezerwować apartament?",
        answer:
          "Wybierz apartament z listy, ustaw daty pobytu i liczbę gości, wypełnij dane kontaktowe i opłać rezerwację online (karta, BLIK, Apple Pay lub Google Pay). Potwierdzenie wraz z instrukcją check-in otrzymasz mailem od razu po płatności.",
      },
      {
        id: "czy-ceny-zawieraja-wszystko",
        question: "Czy ceny na stronie zawierają wszystkie opłaty?",
        answer:
          "Tak — kwota widoczna w podsumowaniu obejmuje nocleg, sprzątanie końcowe i wszystkie podatki. Dodatkowe opcje (wcześniejsze meldowanie, późniejsze wymeldowanie) są opcjonalne i widoczne osobno przed płatnością. Brak ukrytych kosztów.",
      },
      {
        id: "czy-mozna-rezerwowac-na-ostatnia-chwile",
        question: "Czy mogę zarezerwować na ostatnią chwilę?",
        answer:
          "Tak. Rezerwacja jest możliwa do godziny 14:00 w dniu przyjazdu pod warunkiem dostępności apartamentu. Po opłaceniu instrukcję check-in otrzymasz natychmiast — możesz wejść do apartamentu samodzielnie o standardowej godzinie meldowania.",
      },
    ],
  },

  // ─── Check-in / Check-out ──────────────────────────────────────
  {
    id: "checkin-checkout",
    title: "Check-in i check-out",
    icon: "Clock",
    questions: [
      {
        id: "godziny-meldowania",
        question: "O której godzinie meldowanie i wymeldowanie?",
        answer:
          "Standardowa godzina zameldowania: <strong>16:00</strong>. Standardowa godzina wymeldowania: <strong>11:00</strong>. Możesz wybrać opcję wcześniejszego meldowania lub późniejszego wymeldowania (do 3 godzin) jako płatny dodatek przy rezerwacji.",
      },
      {
        id: "early-late-checkin",
        question: "Czy mogę zameldować się wcześniej lub wymeldować później?",
        answer:
          "Tak — oferujemy wcześniejsze meldowanie (do 13:00) i późniejsze wymeldowanie (do 14:00) jako płatny dodatek. Cena: <strong>50 zł za godzinę</strong> w apartamentach do 6 osób, <strong>100 zł za godzinę</strong> w większych. Opcję wybierzesz w trakcie rezerwacji — dostępność sprawdzamy automatycznie.",
      },
      {
        id: "self-checkin",
        question: "Jak działa self check-in?",
        answer:
          "Każdy apartament ma elektroniczny dostęp (klucz cyfrowy lub kod do zamka). W dniu przyjazdu otrzymasz mailem i SMS-em dokładny adres, instrukcję wejścia oraz kod. Możesz wejść samodzielnie o dowolnej godzinie po standardowym meldowaniu — bez kontaktu z obsługą.",
      },
    ],
  },

  // ─── Płatności ─────────────────────────────────────────────────
  {
    id: "platnosci",
    title: "Płatności i faktury",
    icon: "CreditCard",
    questions: [
      {
        id: "metody-platnosci",
        question: "Jakie metody płatności akceptujecie?",
        answer:
          "Akceptujemy: karty Visa, Mastercard, Maestro, Visa Electron, <strong>BLIK</strong>, <strong>Apple Pay</strong> i <strong>Google Pay</strong>. Wszystkie płatności są bezpieczne i przetwarzane przez Stripe — czołowego dostawcę płatności online.",
      },
      {
        id: "blik",
        question: "Czy mogę zapłacić BLIK-iem?",
        answer:
          "Tak — BLIK jest dostępny od razu w formularzu płatności. Wpisz numer telefonu z aplikacji bankowej, otwórz aplikację banku i potwierdź transakcję kodem BLIK. To najszybsza i najwygodniejsza metoda płatności w Polsce.",
      },
      {
        id: "faktura-vat",
        question: "Czy wystawiacie faktury VAT?",
        answer:
          'Tak. Podczas rezerwacji zaznacz opcję <strong>„Chcę otrzymać fakturę VAT"</strong> i podaj dane firmy (nazwa, NIP, adres). Fakturę wystawimy w ciągu 7 dni od zakończenia pobytu i prześlemy na podany adres e-mail. VAT 8% (ustawa o usługach hotelarskich).',
      },
    ],
  },

  // ─── Apartament ────────────────────────────────────────────────
  {
    id: "apartament",
    title: "Apartament i wyposażenie",
    icon: "Home",
    questions: [
      {
        id: "wifi-klima",
        question: "Czy w apartamencie jest Wi-Fi i klimatyzacja?",
        answer:
          'Wszystkie nasze apartamenty mają szybkie Wi-Fi. Klimatyzacja jest dostępna w większości apartamentów — informacja widoczna w sekcji „Udogodnienia" na stronie każdego apartamentu. Sprawdź szczegóły konkretnego lokalu przed rezerwacją.',
      },
      {
        id: "zwierzeta",
        question: "Czy mogę przyjechać ze zwierzęciem?",
        answer:
          'Zależy od apartamentu. W sekcji „Udogodnienia" konkretnego apartamentu znajdziesz informację „Zwierzęta dozwolone" — jeśli jest, możesz przyjechać z pupilem. W razie wątpliwości skontaktuj się z nami przed rezerwacją.',
      },
    ],
  },

  // ─── Anulowanie i konto ────────────────────────────────────────
  {
    id: "anulowanie-konto",
    title: "Anulowanie i konto klienta",
    icon: "UserCircle",
    questions: [
      {
        id: "cancellation-policy",
        question: "Jakie są zasady anulowania rezerwacji?",
        answer:
          "Stosujemy <strong>proporcjonalną politykę zwrotu</strong>: anulacja <strong>7+ dni przed przyjazdem</strong> — 100% zwrotu, <strong>1-7 dni</strong> — 50% zwrotu, <strong>w dniu przyjazdu lub po</strong> — bez zwrotu. Zwrot otrzymasz na tę samą metodę płatności w ciągu 5-10 dni roboczych.",
      },
      {
        id: "customer-account",
        question: "Po co mam utworzyć konto u Was?",
        answer:
          "Konto jest opcjonalne, ale daje konkretne korzyści: <strong>welcome voucher -5%</strong> aplikowany automatycznie do <strong>bieżącej</strong> rezerwacji, historia rezerwacji w jednym miejscu, szybsza rezerwacja przy kolejnym pobycie i dostęp do specjalnych ofert.",
      },
    ],
  },

  // ─── Kontakt ───────────────────────────────────────────────────
  {
    id: "kontakt",
    title: "Kontakt i wsparcie",
    icon: "MessageCircle",
    questions: [
      {
        id: "jak-skontaktowac",
        question: "Jak się z Wami skontaktować?",
        answer:
          'Telefon: <a href="tel:+48539997995"><strong>+48 539 997 995</strong></a> · Email: <a href="mailto:kontakt@chillinlodz.pl"><strong>kontakt@chillinlodz.pl</strong></a>. Odpowiadamy w godzinach 8:00-22:00, 7 dni w tygodniu. W razie problemu podczas pobytu — dzwoń o dowolnej porze.',
      },
      {
        id: "problem-podczas-pobytu",
        question: "Co jeśli wystąpi problem podczas pobytu?",
        answer:
          "Zadzwoń od razu na numer alarmowy podany w instrukcji check-in. Dostępni jesteśmy 24/7 dla pilnych spraw (awaria, brak prądu, problem z dostępem). W razie sytuacji wymagającej interwencji ekipy technicznej dotrzemy w ciągu 1-2 godzin.",
      },
    ],
  },
];

/**
 * Spłaszczona lista wszystkich pytań — używana do JSON-LD FAQPage schema
 * (Google rich snippets wymaga flat array, nie zagnieżdżonego z kategoriami).
 */
export const FAQ_FLAT: FaqQuestion[] = FAQ_CATEGORIES.flatMap(
  (cat) => cat.questions,
);

/**
 * Helper — odpowiedź jako plain text (HTML stripped) dla JSON-LD.
 * Schema.org nie pozwala na tagi w `acceptedAnswer.text`.
 */
export function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, "").trim();
}
