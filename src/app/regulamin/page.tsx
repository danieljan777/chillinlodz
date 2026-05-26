import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/*
 * ╔════════════════════════════════════════════════════════════════════╗
 * ║  WAŻNE — DLA DANIELA (NIE DLA UŻYTKOWNIKÓW STRONY):              ║
 * ║                                                                    ║
 * ║  Ten dokument to TEMPLATE oparty na branżowych standardach dla     ║
 * ║  wynajmu krótkoterminowego w Polsce + ustawie o prawach            ║
 * ║  konsumenta. Przed publicznym launchem ZALECAM konsultację z       ║
 * ║  prawnikiem.                                                       ║
 * ║                                                                    ║
 * ║  Miejsca oznaczone {{TODO}} wymagają weryfikacji:                  ║
 * ║   - Pełny adres siedziby (§1)                                      ║
 * ║   - Numer KRS (§1)                                                 ║
 * ║   - Polityka anulowania — domyślne progi (§7) — DECYZJA BIZNESOWA: ║
 * ║     • do 7 dni przed: 100% zwrot                                   ║
 * ║     • 1-7 dni: 50% zwrot                                           ║
 * ║     • dzień przyjazdu/po: 0% zwrot                                 ║
 * ║   - Godziny check-in/check-out (§6) — domyślnie 16:00 / 11:00      ║
 * ║   - Kaucja (§6) — czy pobierasz, ile, kiedy                        ║
 * ║   - Polityka palenia (§6) — domyślnie zakaz, kara 500 zł           ║
 * ║   - Polityka zwierząt (§6) — domyślnie tylko po uzgodnieniu        ║
 * ╚════════════════════════════════════════════════════════════════════╝
 */

export const metadata: Metadata = {
  title: "Regulamin",
  description:
    "Regulamin świadczenia usług wynajmu krótkoterminowego apartamentów w Łodzi przez Chill In Łódź sp. z o.o.",
  alternates: {
    canonical: "https://chillinlodz.pl/regulamin",
  },
};

export default function RegulaminPage() {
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
            Regulamin
          </h1>
          <p className="text-sm text-neutral-500">
            Ostatnia aktualizacja: 23 maja 2026 · Wersja 1.1
          </p>
          <p className="text-sm text-neutral-500 mt-2">
            Regulamin świadczenia usług wynajmu krótkoterminowego apartamentów
            w serwisie chillinlodz.pl
          </p>
        </header>

        <div className="text-neutral-700 leading-relaxed space-y-10">
          <Section number={1} title="Postanowienia ogólne">
            <p>
              Niniejszy Regulamin określa zasady świadczenia usług wynajmu
              krótkoterminowego apartamentów oraz korzystania z serwisu
              internetowego dostępnego pod adresem{" "}
              <strong>chillinlodz.pl</strong> przez Chill In Łódź sp. z o.o.
            </p>
            <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-5 my-4">
              <p className="font-medium text-neutral-900 mb-1">Operator serwisu:</p>
              <p className="text-sm">
                Chill In Łódź sp. z o.o.
                <br />
                NIP: 727-289-52-10
                <br />
                ul. Zygmunta Lorentza 4 lok. 19
                <br />
                91-083 Łódź
                <br />
                <a
                  href="tel:+48539997995"
                  className="text-brand-warm hover:underline"
                >
                  +48 539 997 995
                </a>
                <br />
                <a
                  href="mailto:kontakt@chillinlodz.pl"
                  className="text-brand-warm hover:underline"
                >
                  kontakt@chillinlodz.pl
                </a>
              </p>
            </div>
            <p>
              Korzystanie z serwisu i dokonywanie rezerwacji jest równoznaczne
              z akceptacją postanowień niniejszego Regulaminu.
            </p>
          </Section>

          <Section number={2} title="Definicje">
            <ul className="list-disc pl-6 space-y-2 my-4">
              <li>
                <strong>Operator</strong> — Chill In Łódź sp. z o.o.
              </li>
              <li>
                <strong>Serwis</strong> — strona internetowa dostępna pod
                adresem chillinlodz.pl
              </li>
              <li>
                <strong>Klient / Gość</strong> — osoba fizyczna, prawna lub
                jednostka organizacyjna dokonująca rezerwacji apartamentu
              </li>
              <li>
                <strong>Apartament</strong> — lokal mieszkalny przeznaczony do
                wynajmu krótkoterminowego, prezentowany w Serwisie
              </li>
              <li>
                <strong>Rezerwacja</strong> — zawarcie umowy najmu
                krótkoterminowego pomiędzy Operatorem a Klientem na warunkach
                opisanych w Serwisie
              </li>
              <li>
                <strong>Konto</strong> — indywidualne konto Klienta w Serwisie,
                umożliwiające zarządzanie rezerwacjami i voucherami
              </li>
              <li>
                <strong>Voucher</strong> — kod rabatowy przyznawany Klientom
                po rejestracji konta, uprawniający do zniżki na pobyt
              </li>
              <li>
                <strong>Konsument</strong> — Klient będący osobą fizyczną
                dokonujący czynności prawnej niezwiązanej bezpośrednio z jej
                działalnością gospodarczą lub zawodową (art. 22¹ Kodeksu
                Cywilnego)
              </li>
            </ul>
          </Section>

          <Section number={3} title="Rezerwacja">
            <ol className="list-decimal pl-6 space-y-3 my-4">
              <li>
                Rezerwacji dokonuje się poprzez wypełnienie formularza w
                Serwisie, wybór apartamentu, dat pobytu, liczby gości oraz
                podanie wymaganych danych kontaktowych.
              </li>
              <li>
                Warunkiem zawarcia umowy najmu jest opłacenie pełnej kwoty
                rezerwacji w momencie jej dokonywania. Operator nie potwierdza
                rezerwacji niepłatnych.
              </li>
              <li>
                Po pomyślnej płatności Klient otrzymuje potwierdzenie
                rezerwacji na adres email podany w formularzu, w terminie do
                30 minut.
              </li>
              <li>
                Operator zastrzega sobie prawo do odmowy realizacji rezerwacji
                w przypadku braku dostępności apartamentu (sytuacje wyjątkowe,
                np. awaria) — wówczas Klient otrzymuje pełny zwrot środków.
              </li>
              <li>
                Minimalna długość pobytu wynosi 1 dobę noclegową, chyba że
                indywidualny apartament wymaga dłuższego okresu (informacja
                widoczna w jego opisie).
              </li>
            </ol>
          </Section>

          <Section number={4} title="Cena i płatność">
            <ol className="list-decimal pl-6 space-y-3 my-4">
              <li>
                Ceny podane w Serwisie są cenami brutto wyrażonymi w polskich
                złotych (PLN).
              </li>
              <li>
                Cena pobytu obejmuje:
                <ul className="list-disc pl-6 mt-2 space-y-1">
                  <li>Nocleg w wybranym apartamencie</li>
                  <li>Końcowe sprzątanie</li>
                  <li>Pościel, ręczniki, podstawowe wyposażenie</li>
                  <li>Wi-Fi (jeśli oznaczone w opisie apartamentu)</li>
                </ul>
              </li>
              <li>
                Cena nie obejmuje opłaty miejscowej (klimatycznej), jeśli
                dotyczy. {/* TODO: sprawdź czy w Łodzi jest opłata */}
              </li>
              <li>
                Płatności są obsługiwane przez zewnętrznego dostawcę
                płatności Stripe.
              </li>
              <li>
                Operator nie przechowuje pełnych danych kart płatniczych.
              </li>
              <li>
                Faktura VAT wystawiana jest na życzenie Klienta, po
                przesłaniu wiadomości do Operatora z pełnymi danymi do
                faktury, najpóźniej w terminie 7 dni od dnia wymeldowania.
              </li>
            </ol>
          </Section>

          <Section number={5} title="Voucher lojalnościowy">
            <ol className="list-decimal pl-6 space-y-3 my-4">
              <li>
                Każdy Klient, który zarejestruje konto w Serwisie, otrzymuje
                automatycznie voucher uprawniający do <strong>5% zniżki</strong>{" "}
                na cały pobyt.
              </li>
              <li>
                Voucher jest jednorazowy, przypisany wyłącznie do konta
                Klienta i nie podlega wymianie na ekwiwalent pieniężny.
              </li>
              <li>
                Voucher można wykorzystać tylko podczas składania rezerwacji
                w Serwisie, po zalogowaniu się do konta.
              </li>
              <li>
                Voucher nie łączy się z innymi promocjami i nie podlega
                wykorzystaniu w przypadku rezerwacji przez kanały zewnętrzne
                (np. Booking.com, Airbnb).
              </li>
              <li>
                Operator zastrzega sobie prawo do unieważnienia vouchera w
                przypadku stwierdzenia próby nadużycia (np. zakładania
                wielokrotnych kont przez tę samą osobę).
              </li>
            </ol>
          </Section>

          <Section number={6} title="Warunki pobytu">
            <ol className="list-decimal pl-6 space-y-3 my-4">
              <li>
                <strong>Check-in:</strong> od godziny{" "}
                {/* TODO: domyślnie 16:00 — sprawdź swoje preferencje */}
                <strong>16:00</strong> w pierwszym dniu rezerwacji.
              </li>
              <li>
                <strong>Check-out:</strong> do godziny{" "}
                {/* TODO: domyślnie 11:00 */}
                <strong>11:00</strong> w ostatnim dniu rezerwacji.
              </li>
              <li>
                Wcześniejszy check-in lub późniejszy check-out może wiązać
                się z dodatkową opłatą zgodnie z aktualną informacją
                przekazaną Klientowi przed potwierdzeniem takiej usługi.
                Standardowa opłata wynosi 50 zł za każdą rozpoczętą
                godzinę, chyba że strony ustalą inaczej.
              </li>
              <li>
                Self check-in (samodzielne meldowanie) jest dostępny dla
                wybranych apartamentów — instrukcje otrzymasz w dniu
                przyjazdu, po przygotowaniu apartamentu.
              </li>
              <li>
                <strong>Cisza nocna</strong> obowiązuje w godzinach 22:00 –
                6:00. Naruszenie ciszy nocnej, generujące skargi sąsiadów lub
                interwencję służb, może skutkować rozwiązaniem umowy najmu
                bez zwrotu kosztów.
              </li>
              <li>
                <strong>Palenie</strong> wewnątrz apartamentów jest{" "}
                <strong>całkowicie zabronione</strong>. W przypadku
                stwierdzenia palenia, Operator obciąży Klienta opłatą
                porządkową w wysokości{" "}
                {/* TODO: typowo 500-1000 zł */}
                <strong>500 zł</strong>.
              </li>
              <li>
                <strong>Zwierzęta domowe</strong> akceptowane są wyłącznie po
                wcześniejszym uzgodnieniu z Operatorem i mogą wiązać się z
                dodatkową opłatą za sprzątanie.{" "}
                {/* TODO: lub: "nie są akceptowane" */}
              </li>
              <li>
                Maksymalna liczba osób przebywających w apartamencie nie może
                przekraczać liczby zadeklarowanej w rezerwacji. Naruszenie
                tego punktu może skutkować doliczeniem dodatkowej opłaty lub
                rozwiązaniem umowy.
              </li>
              <li>
                Klient ponosi pełną odpowiedzialność materialną za szkody
                wyrządzone w apartamencie przez siebie i osoby z nim
                przebywające.
              </li>
              <li>
                Operator może wymagać od Klienta wpłaty zwrotnej kaucji
                zabezpieczającej, jeżeli informacja o kaucji została wskazana
                w ofercie, potwierdzeniu rezerwacji lub wiadomości przesłanej
                Klientowi przed rozpoczęciem pobytu. Kaucja służy
                zabezpieczeniu ewentualnych szkód, braków w wyposażeniu,
                dodatkowego sprzątania lub naruszeń Regulaminu. Kaucja
                podlega zwrotowi po zakończeniu pobytu i sprawdzeniu
                apartamentu, o ile nie stwierdzono szkód ani innych
                należności po stronie Klienta.
              </li>
              <li>
                <strong>Zakaz imprez:</strong> organizowanie imprez, spotkań
                towarzyskich o charakterze uciążliwym, wieczorów panieńskich
                / kawalerskich oraz innych wydarzeń zakłócających spokój
                mieszkańców budynku jest zabronione bez uprzedniej pisemnej
                zgody Operatora.
              </li>
              <li>
                W przypadku zgubienia, uszkodzenia lub nieoddania kluczy,
                pilota, karty dostępu, pestki lub innego elementu
                dostępowego, Klient może zostać obciążony kosztami ich
                odtworzenia, wymiany zamków, programowania pilotów lub
                zabezpieczenia lokalu.
              </li>
              <li>
                Budynek, części wspólne lub parking mogą być objęte
                monitoringiem prowadzonym przez administratora budynku,
                wspólnotę mieszkaniową lub inny uprawniony podmiot. Operator
                nie prowadzi monitoringu wewnątrz apartamentów.
              </li>
            </ol>
          </Section>

          <Section number={7} title="Anulowanie i zmiany rezerwacji">
            <p>
              Klient ma prawo do anulowania rezerwacji na warunkach opisanych
              poniżej.
            </p>
            <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-5 my-4 space-y-3">
              <div>
                <p className="font-semibold text-neutral-900">
                  Bezpłatne anulowanie
                </p>
                <p className="text-sm text-neutral-700">
                  Anulowanie rezerwacji na <strong>co najmniej 7 dni</strong>{" "}
                  przed rozpoczęciem pobytu — pełny zwrot wpłaconej kwoty.
                </p>
              </div>
              <div>
                <p className="font-semibold text-neutral-900">
                  Anulowanie na mniej niż 7 dni, ale nie później niż 24 godziny
                  przed rozpoczęciem pobytu
                </p>
                <p className="text-sm text-neutral-700">
                  Zwrot <strong>50%</strong> wpłaconej kwoty.
                </p>
              </div>
              <div>
                <p className="font-semibold text-neutral-900">
                  Anulowanie w dniu przyjazdu po godzinie rozpoczęcia doby
                  hotelowej lub niepojawienie się Gościa
                </p>
                <p className="text-sm text-neutral-700">
                  <strong>Brak zwrotu</strong>.
                </p>
              </div>
            </div>
            <ol className="list-decimal pl-6 space-y-3 my-4">
              <li>
                Anulowanie rezerwacji odbywa się drogą emailową na adres{" "}
                <a
                  href="mailto:kontakt@chillinlodz.pl"
                  className="text-brand-warm hover:underline"
                >
                  kontakt@chillinlodz.pl
                </a>{" "}
                z numerem rezerwacji.
              </li>
              <li>
                Zwrot środków następuje na to samo źródło płatności w
                terminie do 14 dni roboczych od potwierdzenia anulowania.
              </li>
              <li>
                Zmiana terminu rezerwacji (przesunięcie dat) jest możliwa
                jednorazowo, bez opłat, jeżeli wnioskowana co najmniej 7 dni
                przed rozpoczęciem pobytu i pod warunkiem dostępności
                apartamentu w nowym terminie.
              </li>
              <li>
                W wyjątkowych okolicznościach (siła wyższa — choroba, śmierć
                w rodzinie, klęski żywiołowe, zamknięcie granic) Operator
                rozpatruje wnioski o anulowanie indywidualnie i może
                zaoferować zwrot poza standardową polityką.
              </li>
            </ol>
          </Section>

          <Section number={8} title="Reklamacje">
            <ol className="list-decimal pl-6 space-y-3 my-4">
              <li>
                W razie zastrzeżeń dotyczących pobytu, Klient zobowiązany
                jest niezwłocznie zgłosić je Operatorowi — najpóźniej w
                trakcie pobytu, telefonicznie lub mailowo.
              </li>
              <li>
                Operator dołoży wszelkich starań, aby usunąć usterki w jak
                najkrótszym czasie. Reklamacje zgłoszone po wymeldowaniu mogą
                zostać uznane za nieuzasadnione, jeżeli usterka nie była
                zgłoszona w czasie pobytu.
              </li>
              <li>
                Reklamacje pisemne należy kierować na adres{" "}
                <a
                  href="mailto:kontakt@chillinlodz.pl"
                  className="text-brand-warm hover:underline"
                >
                  kontakt@chillinlodz.pl
                </a>
                . Operator odpowiada na reklamację w terminie do 14 dni
                roboczych.
              </li>
              <li>
                Konsument może skorzystać z pozasądowych sposobów
                rozpatrywania reklamacji i dochodzenia roszczeń,
                w szczególności poprzez właściwego miejscowo rzecznika
                konsumentów, Inspekcję Handlową albo inne uprawnione
                instytucje.
              </li>
            </ol>
          </Section>

          <Section number={9} title="Konto użytkownika">
            <ol className="list-decimal pl-6 space-y-3 my-4">
              <li>
                Założenie konta jest bezpłatne i dobrowolne, lecz uprawnia do
                vouchera 5% i innych benefitów lojalnościowych.
              </li>
              <li>
                Klient zobowiązany jest do podania prawdziwych danych oraz
                ochrony hasła przed dostępem osób trzecich.
              </li>
              <li>
                Operator nie ponosi odpowiedzialności za szkody wynikłe z
                udostępnienia hasła osobom trzecim przez Klienta.
              </li>
              <li>
                Klient może w każdej chwili usunąć konto, kontaktując się z
                Operatorem mailowo.
              </li>
              <li>
                Operator zastrzega sobie prawo do zawieszenia lub usunięcia
                konta w przypadku rażącego naruszenia Regulaminu (np.
                wielokrotne fałszywe rezerwacje, nadużycia voucherów).
              </li>
            </ol>
          </Section>

          <Section number={10} title="Prawo odstąpienia od umowy">
            <p>
              <strong>WAŻNA INFORMACJA:</strong> Zgodnie z art. 38 pkt 12
              ustawy z dnia 30 maja 2014 r. o prawach konsumenta,{" "}
              <strong>
                prawo do odstąpienia od umowy zawartej na odległość nie
                przysługuje konsumentowi w odniesieniu do umów o świadczenie
                usług w zakresie zakwaterowania
              </strong>
              , innych niż do celów mieszkalnych, przewozu rzeczy, najmu
              samochodów, gastronomii, usług związanych z wypoczynkiem,
              wydarzeniami rozrywkowymi, sportowymi lub kulturalnymi, jeżeli
              w umowie oznaczono dzień lub okres świadczenia usługi.
            </p>
            <p>
              Oznacza to, że Klient nie może odstąpić od umowy w ciągu 14 dni
              bez podania przyczyny — rezerwacja traktowana jest jako wiążąca
              od momentu zawarcia umowy. Klient może jednak skorzystać z
              opisanej w §7 polityki anulowania.
            </p>
          </Section>

          <Section number={11} title="Dane osobowe">
            <p>
              Operator przetwarza dane osobowe Klientów zgodnie z RODO oraz{" "}
              <Link
                href="/polityka-prywatnosci"
                className="text-brand-warm hover:underline"
              >
                Polityką prywatności
              </Link>{" "}
              dostępną w Serwisie.
            </p>
          </Section>

          <Section number={12} title="Zmiany Regulaminu">
            <ol className="list-decimal pl-6 space-y-3 my-4">
              <li>
                Operator zastrzega sobie prawo do zmiany Regulaminu z ważnych
                przyczyn (np. zmiany prawa, nowe usługi, względy
                bezpieczeństwa).
              </li>
              <li>
                O zmianach Regulaminu Klienci posiadający konto zostaną
                poinformowani drogą mailową z 30-dniowym wyprzedzeniem.
              </li>
              <li>
                Do rezerwacji już zawartych stosuje się Regulamin
                obowiązujący w dniu jej zawarcia.
              </li>
            </ol>
          </Section>

          <Section number={13} title="Postanowienia końcowe">
            <ol className="list-decimal pl-6 space-y-3 my-4">
              <li>
                W sprawach nieuregulowanych niniejszym Regulaminem stosuje
                się przepisy Kodeksu cywilnego, ustawy o prawach konsumenta
                oraz innych powszechnie obowiązujących przepisów prawa
                polskiego.
              </li>
              <li>
                Wszelkie spory wynikłe z umowy zawartej na podstawie
                niniejszego Regulaminu będą rozstrzygane przez właściwy sąd
                powszechny. W przypadku Klientów niebędących Konsumentami
                sądem właściwym będzie sąd właściwy miejscowo dla siedziby
                Operatora.
              </li>
              <li>
                Niniejszy Regulamin jest dostępny w Serwisie pod adresem{" "}
                <Link
                  href="/regulamin"
                  className="text-brand-warm hover:underline"
                >
                  chillinlodz.pl/regulamin
                </Link>{" "}
                w sposób umożliwiający jego pobranie, odtworzenie i
                wydrukowanie.
              </li>
            </ol>
          </Section>
        </div>

        <footer className="mt-16 pt-8 border-t border-neutral-200 text-sm text-neutral-500">
          <p>
            Zobacz także:{" "}
            <Link
              href="/polityka-prywatnosci"
              className="text-brand-warm hover:underline"
            >
              Polityka prywatności
            </Link>{" "}
            ·{" "}
            <Link href="/kontakt" className="text-brand-warm hover:underline">
              Kontakt
            </Link>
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
        §{number}. {title}
      </h2>
      <div className="space-y-3">{children}</div>
    </section>
  );
}
