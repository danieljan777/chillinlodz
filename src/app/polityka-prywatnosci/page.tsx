import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { CookieSettingsLink } from "../../components/CookieSettingsLink";

/*
 * ╔════════════════════════════════════════════════════════════════════╗
 * ║  WAŻNE — DLA DANIELA (NIE DLA UŻYTKOWNIKÓW STRONY):              ║
 * ║                                                                    ║
 * ║  Ten dokument to TEMPLATE oparty na branżowych standardach RODO    ║
 * ║  dla wynajmu krótkoterminowego w Polsce. Przed publicznym          ║
 * ║  launchem ZALECAM konsultację z prawnikiem specjalizującym się     ║
 * ║  w prawie ochrony danych (RODO).                                   ║
 * ║                                                                    ║
 * ║  Miejsca oznaczone {{TODO}} wymagają weryfikacji:                  ║
 * ║   - Pełny adres siedziby firmy                                     ║
 * ║   - Konkretne nazwy/lokalizacje serwerów                           ║
 * ║   - Numer KRS                                                      ║
 * ║   - Email do reklamacji RODO (kontakt@... lub osobny)              ║
 * ╚════════════════════════════════════════════════════════════════════╝
 */

export const metadata: Metadata = {
  title: "Polityka prywatności",
  description:
    "Polityka prywatności i ochrony danych osobowych — Chill In Łódź. Dowiedz się jak przetwarzamy Twoje dane zgodnie z RODO.",
  alternates: {
    canonical: "https://chillinlodz.pl/polityka-prywatnosci",
  },
};

export default function PrivacyPolicyPage() {
  return (
    <div className="pt-20 bg-white">
      {/* Back link */}
      <div className="mx-auto max-w-3xl px-6 py-4 lg:px-8">
        <Link
          href="/"
          className="inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-brand-dark transition-colors"
        >
          <ArrowLeft size={16} />
          Strona główna
        </Link>
      </div>

      <article className="mx-auto max-w-3xl px-6 pb-20 lg:px-8">
        <header className="border-b border-neutral-200 pb-8 mb-10">
          <h1 className="text-3xl md:text-4xl font-light text-brand-dark mb-3">
            Polityka prywatności
          </h1>
          <p className="text-sm text-neutral-500">
            Ostatnia aktualizacja: 10 maja 2026 · Wersja 1.0
          </p>
        </header>

        <div className="text-neutral-700 leading-relaxed space-y-10">
          <Section number={1} title="Wprowadzenie">
            <p>
              Niniejsza Polityka prywatności określa zasady przetwarzania
              danych osobowych użytkowników serwisu{" "}
              <strong>chillinlodz.pl</strong>, w tym osób dokonujących
              rezerwacji apartamentów na wynajem krótkoterminowy.
              Przykładamy najwyższą wagę do bezpieczeństwa Twoich danych
              i pełnej zgodności z Rozporządzeniem Parlamentu Europejskiego
              i Rady (UE) 2016/679 (RODO).
            </p>
            <p>
              Korzystając z serwisu chillinlodz.pl oraz dokonując rezerwacji
              wyrażasz zgodę na zasady opisane w niniejszej polityce.
            </p>
          </Section>

          <Section number={2} title="Administrator danych osobowych">
            <p>Administratorem Twoich danych osobowych jest:</p>
            <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-5 my-4">
              <p className="font-medium text-neutral-900 mb-1">
                Chill In Łódź sp. z o.o.
              </p>
              <p className="text-sm">
                ul. Zygmunta Lorentza 4 lok. 19, 91-083 Łódź
                <br />
                NIP: 727-289-52-10
                <br />
                Email:{" "}
                <a
                  href="mailto:kontakt@chillinlodz.pl"
                  className="text-brand-warm hover:underline"
                >
                  kontakt@chillinlodz.pl
                </a>
                <br />
                Telefon:{" "}
                <a
                  href="tel:+48539997995"
                  className="text-brand-warm hover:underline"
                >
                  +48 539 997 995
                </a>
              </p>
            </div>
            <p>
              Z administratorem możesz skontaktować się we wszystkich
              sprawach dotyczących przetwarzania danych osobowych oraz
              korzystania z praw związanych z przetwarzaniem.
            </p>
          </Section>

          <Section number={3} title="Cele i podstawy prawne przetwarzania">
            <p>
              Twoje dane osobowe przetwarzamy w następujących celach:
            </p>
            <ol className="list-decimal pl-6 space-y-3 my-4">
              <li>
                <strong>Realizacja rezerwacji apartamentu</strong> — w celu
                zawarcia i wykonania umowy najmu krótkoterminowego, w tym:
                obsługi procesu rezerwacji, kontaktu w sprawach pobytu,
                meldowania, wymeldowania, rozliczeń.
                <br />
                <em className="text-neutral-500 text-sm">
                  Podstawa prawna: art. 6 ust. 1 lit. b RODO — wykonanie umowy.
                </em>
              </li>
              <li>
                <strong>Prowadzenie konta użytkownika</strong> — w celu
                rejestracji, logowania, zarządzania voucherami i rezerwacjami.
                <br />
                <em className="text-neutral-500 text-sm">
                  Podstawa prawna: art. 6 ust. 1 lit. b RODO — wykonanie umowy.
                </em>
              </li>
              <li>
                <strong>Realizacja vouchera lojalnościowego (-5%)</strong> —
                przyznanie i obsługa zniżki dla zarejestrowanych klientów.
                <br />
                <em className="text-neutral-500 text-sm">
                  Podstawa prawna: art. 6 ust. 1 lit. b RODO.
                </em>
              </li>
              <li>
                <strong>Wystawianie faktur i rozliczenia podatkowe</strong> —
                wynikające z obowiązków księgowo-podatkowych.
                <br />
                <em className="text-neutral-500 text-sm">
                  Podstawa prawna: art. 6 ust. 1 lit. c RODO — obowiązek prawny.
                </em>
              </li>
              <li>
                <strong>Obsługa reklamacji i dochodzenie roszczeń</strong> —
                w przypadku sporów lub niezgodności z umową.
                <br />
                <em className="text-neutral-500 text-sm">
                  Podstawa prawna: art. 6 ust. 1 lit. f RODO — uzasadniony
                  interes administratora.
                </em>
              </li>
              <li>
                <strong>Marketing własnych usług</strong> — wysyłka newslettera,
                informacji o promocjach i nowych apartamentach (jeśli
                wyrazisz zgodę).
                <br />
                <em className="text-neutral-500 text-sm">
                  Podstawa prawna: art. 6 ust. 1 lit. a RODO — zgoda.
                </em>
              </li>
              <li>
                <strong>Analityka strony i ulepszenie usług</strong> —
                statystyki ruchu, identyfikacja problemów technicznych.
                <br />
                <em className="text-neutral-500 text-sm">
                  Podstawa prawna: art. 6 ust. 1 lit. a RODO — zgoda
                  (cookies analityczne).
                </em>
              </li>
            </ol>
          </Section>

          <Section number={4} title="Zakres przetwarzanych danych">
            <p>W zależności od celu, przetwarzamy następujące dane:</p>
            <ul className="list-disc pl-6 space-y-2 my-4">
              <li>
                <strong>Dane konta:</strong> adres email, hasło (zaszyfrowane,
                nigdy nie widzimy hasła w jawnej formie), imię, nazwisko,
                numer telefonu (opcjonalny).
              </li>
              <li>
                <strong>Dane rezerwacji:</strong> wybrane daty pobytu, wybrany
                apartament, liczba gości, kwota rezerwacji, użyty voucher
                (jeśli dotyczy).
              </li>
              <li>
                <strong>Dane płatności:</strong> NIE przechowujemy danych
                Twojej karty płatniczej. Wszystkie płatności obsługuje
                certyfikowany dostawca Stripe (PCI DSS Level 1) bezpośrednio
                między Tobą a swoim systemem.
              </li>
              <li>
                <strong>Dane techniczne:</strong> adres IP, identyfikator
                przeglądarki (user agent), informacje o urządzeniu, pliki
                cookie, dane analityczne.
              </li>
              <li>
                <strong>Treść korespondencji:</strong> wiadomości email lub
                SMS związane z rezerwacją.
              </li>
            </ul>
          </Section>

          <Section number={5} title="Odbiorcy danych">
            <p>
              W ramach realizacji powyższych celów Twoje dane mogą być
              przekazywane następującym kategoriom odbiorców:
            </p>
            <ul className="list-disc pl-6 space-y-2 my-4">
              <li>
                <strong>Stripe Inc.</strong> (USA, z gwarancjami SCC) — obsługa
                płatności kartą, BLIK, Apple Pay, Google Pay
              </li>
              <li>
                <strong>Hostify</strong> {/* TODO: kraj serwerów */} — system
                zarządzania rezerwacjami (Property Management System)
              </li>
              <li>
                <strong>Resend Inc.</strong> (USA, z gwarancjami SCC) —
                wysyłka emaili transakcyjnych (potwierdzenia rezerwacji,
                reset hasła)
              </li>
              <li>
                <strong>SMSAPI sp. z o.o.</strong> (Polska) — wysyłka
                wiadomości SMS (np. kod resetu hasła)
              </li>
              <li>
                <strong>Google LLC</strong> (USA, z gwarancjami SCC) —
                Google Analytics oraz Google Maps (jedynie po wyrażeniu
                zgody na cookies analityczne)
              </li>
              <li>
                <strong>vh.pl sp. z o.o.</strong> (Polska) — hosting strony
                internetowej
              </li>
              <li>
                <strong>Biuro księgowe</strong> {/* TODO: nazwa biura */} —
                w zakresie wystawiania faktur i rozliczeń
              </li>
              <li>
                <strong>Organy państwowe</strong> — wyłącznie gdy obowiązek
                wynika z przepisów prawa (np. organy podatkowe, sądy)
              </li>
            </ul>
            <p>
              Wszystkie podmioty zostały zweryfikowane pod kątem zgodności
              z RODO i podpisały odpowiednie umowy powierzenia danych.
            </p>
          </Section>

          <Section number={6} title="Czas przechowywania danych">
            <ul className="list-disc pl-6 space-y-2 my-4">
              <li>
                <strong>Dane konta użytkownika</strong> — przechowujemy do
                momentu usunięcia konta na Twoje żądanie lub po 24 miesiącach
                braku aktywności (możesz w każdej chwili poprosić o
                wcześniejsze usunięcie).
              </li>
              <li>
                <strong>Dane rezerwacji i faktury</strong> — przez okres 5
                lat od końca roku, w którym powstał obowiązek podatkowy
                (wymóg ustawy o rachunkowości).
              </li>
              <li>
                <strong>Dane marketingowe (newsletter)</strong> — do momentu
                wycofania zgody.
              </li>
              <li>
                <strong>Cookies</strong> — zgodnie z ustawieniami w Twojej
                przeglądarce, maksymalnie 12 miesięcy od ostatniej zgody.
              </li>
              <li>
                <strong>Dane do dochodzenia roszczeń</strong> — do upływu
                terminu przedawnienia roszczeń (zazwyczaj 3-6 lat).
              </li>
            </ul>
          </Section>

          <Section number={7} title="Twoje prawa">
            <p>W każdej chwili możesz skorzystać z następujących praw:</p>
            <ol className="list-decimal pl-6 space-y-2 my-4">
              <li>
                <strong>Prawo dostępu</strong> (art. 15 RODO) — możesz
                otrzymać kopię swoich danych
              </li>
              <li>
                <strong>Prawo sprostowania</strong> (art. 16 RODO) — możesz
                poprawić nieprawidłowe lub niekompletne dane
              </li>
              <li>
                <strong>Prawo usunięcia</strong> ("prawo do bycia zapomnianym",
                art. 17 RODO) — możesz zażądać usunięcia danych, gdy nie są
                już niezbędne lub gdy wycofałeś zgodę
              </li>
              <li>
                <strong>Prawo ograniczenia przetwarzania</strong> (art. 18 RODO)
              </li>
              <li>
                <strong>Prawo przenoszenia</strong> (art. 20 RODO) —
                możesz otrzymać dane w ustrukturyzowanym formacie
              </li>
              <li>
                <strong>Prawo sprzeciwu</strong> (art. 21 RODO) — wobec
                przetwarzania na podstawie uzasadnionego interesu
              </li>
              <li>
                <strong>Prawo wycofania zgody</strong> w każdej chwili — bez
                wpływu na zgodność z prawem przetwarzania dokonanego przed
                wycofaniem
              </li>
              <li>
                <strong>Prawo wniesienia skargi</strong> do Prezesa Urzędu
                Ochrony Danych Osobowych (PUODO):
                <br />
                ul. Stawki 2, 00-193 Warszawa
                <br />
                <a
                  href="https://uodo.gov.pl"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-brand-warm hover:underline"
                >
                  uodo.gov.pl
                </a>
              </li>
            </ol>
            <p>
              Aby skorzystać z któregokolwiek z praw, napisz na adres{" "}
              <a
                href="mailto:kontakt@chillinlodz.pl"
                className="text-brand-warm hover:underline"
              >
                kontakt@chillinlodz.pl
              </a>{" "}
              z dopiskiem "RODO". Odpowiemy w terminie do 30 dni.
            </p>
          </Section>

          <Section number={8} title="Pliki cookies">
            <p>
              Strona chillinlodz.pl używa plików cookies w celach
              technicznych, analitycznych, marketingowych i funkcjonalnych.
              Szczegóły, w tym kategorie cookies i listę partnerów, znajdziesz
              w naszym banerze cookies.
            </p>
            <p>
              Możesz w każdej chwili zmienić swoje preferencje:{" "}
              <CookieSettingsLink className="text-brand-warm hover:underline underline-offset-2">
                Ustawienia cookies
              </CookieSettingsLink>
            </p>
          </Section>

          <Section
            number={9}
            title="Profilowanie i automatyczne podejmowanie decyzji"
          >
            <p>
              <strong>NIE</strong> stosujemy profilowania ani zautomatyzowanego
              podejmowania decyzji wywołujących skutki prawne wobec Ciebie
              (w rozumieniu art. 22 RODO). Wszystkie kluczowe decyzje
              dotyczące rezerwacji, w tym anulowań i reklamacji, podejmuje
              człowiek.
            </p>
          </Section>

          <Section number={10} title="Przekazywanie danych do państw trzecich">
            <p>
              Niektórzy z naszych dostawców usług (Stripe, Google, Resend)
              mają siedzibę w Stanach Zjednoczonych. Przekazywanie danych
              odbywa się na podstawie standardowych klauzul umownych (SCC)
              zatwierdzonych przez Komisję Europejską oraz dodatkowych środków
              ochrony zgodnie z wyrokiem Trybunału Sprawiedliwości UE w
              sprawie Schrems II.
            </p>
          </Section>

          <Section number={11} title="Bezpieczeństwo danych">
            <p>
              Stosujemy odpowiednie środki techniczne i organizacyjne, w tym:
            </p>
            <ul className="list-disc pl-6 space-y-2 my-4">
              <li>Szyfrowanie połączenia (HTTPS/TLS) na całej stronie</li>
              <li>
                Hashowanie haseł algorytmem bcrypt (nie znamy Twojego hasła)
              </li>
              <li>
                Tokeny sesji w cookies HttpOnly chroniące przed atakami XSS
              </li>
              <li>
                Płatności obsługiwane przez Stripe (PCI DSS Level 1) —
                nigdy nie widzimy danych Twojej karty
              </li>
              <li>
                Regularne aktualizacje oprogramowania i monitorowanie
                bezpieczeństwa
              </li>
              <li>Ograniczony dostęp do danych — tylko upoważnieni pracownicy</li>
              <li>Kopie zapasowe przechowywane w bezpiecznych lokalizacjach</li>
            </ul>
          </Section>

          <Section number={12} title="Zmiany Polityki prywatności">
            <p>
              Polityka może być aktualizowana. O istotnych zmianach
              poinformujemy Cię z 30-dniowym wyprzedzeniem (email lub
              komunikat na stronie). Aktualna wersja jest zawsze dostępna na
              tej stronie z datą ostatniej aktualizacji w nagłówku.
            </p>
          </Section>

          <Section number={13} title="Kontakt">
            <p>
              W sprawach związanych z przetwarzaniem danych osobowych i
              niniejszą polityką możesz skontaktować się z nami:
            </p>
            <ul className="list-disc pl-6 space-y-2 my-4">
              <li>
                Email:{" "}
                <a
                  href="mailto:kontakt@chillinlodz.pl"
                  className="text-brand-warm hover:underline"
                >
                  kontakt@chillinlodz.pl
                </a>{" "}
                (z dopiskiem "RODO")
              </li>
              <li>
                Telefon:{" "}
                <a
                  href="tel:+48539997995"
                  className="text-brand-warm hover:underline"
                >
                  +48 539 997 995
                </a>
              </li>
              <li>
                Pocztą tradycyjną: Chill In Łódź sp. z o.o.,
                ul. Zygmunta Lorentza 4 lok. 19, 91-083 Łódź
              </li>
            </ul>
          </Section>
        </div>

        <footer className="mt-16 pt-8 border-t border-neutral-200 text-sm text-neutral-500">
          <p>
            Polityka prywatności jest zgodna z RODO oraz polskim prawem
            ochrony danych osobowych. Zobacz także:{" "}
            <Link
              href="/regulamin"
              className="text-brand-warm hover:underline"
            >
              Regulamin
            </Link>
            .
          </p>
        </footer>
      </article>
    </div>
  );
}

function Section({
  number,
  title,
  children,
}: {
  number: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h2 className="text-xl md:text-2xl font-medium text-brand-dark mb-4 scroll-mt-20">
        {number}. {title}
      </h2>
      <div className="space-y-3">{children}</div>
    </section>
  );
}
