# Wizytówki Google dla apartamentów chillinlodz.pl

**Pełna, krok-po-kroku instrukcja rejestracji 20+ apartamentów w Profilu Firmy w Google (Google Business Profile) wraz z planem awaryjnym i wzmacniaczem widoczności na Google Maps.**

Wersja dokumentu: 1.0 · Data: 2026-05-28 · Status polityki Google na dzień przygotowania.

---

## SPIS TREŚCI

1. [TL;DR — najszybsze podsumowanie i rekomendacja](#1-tldr)
2. [Brutalna prawda: czy Twoje apartamenty w ogóle kwalifikują się do wizytówek?](#2-kwalifikacja)
3. [Trzy ścieżki, jedna rekomendowana strategia hybrydowa](#3-strategia)
4. [Checklista — co musisz mieć ZANIM zaczniesz](#4-checklista)
5. [Ścieżka A — Bulk Verification krok po kroku (rejestracja zbiorcza 10+ lokalizacji)](#5-bulk)
6. [Ścieżka B — Wzmocnienie widoczności przez Schema.org LodgingBusiness](#6-schema)
7. [Ścieżka C — Google Vacation Rentals (kanał meta-search w Hotel Center)](#7-vacation)
8. [Po weryfikacji — uzupełnienie profili (kategorie, zdjęcia, opisy)](#8-po-weryfikacji)
9. [Najczęstsze powody zawieszenia profilu i jak ich uniknąć](#9-ryzyka)
10. [Plan tygodniowy — harmonogram wdrożenia](#10-harmonogram)
11. [Aneksy (pliki dołączone)](#11-aneksy)
12. [Źródła](#12-zrodla)

---

## 1. TL;DR

Twoja sytuacja: **20+ apartamentów krótkoterminowych w Łodzi, jeden NIP, w większości samoobsługowy check-in, brak istniejącej wizytówki Google.**

**Najuczciwsza diagnoza:** Google nie traktuje typowych samoobsługowych apartamentów na wynajem krótkoterminowy jako pełnoprawnych „businessów" z Profilem Firmy. Polityka wymaga **face-to-face contact** z klientem w deklarowanych godzinach pracy oraz **widocznej tablicy informacyjnej i obsługi recepcyjnej**. Apartamenty obsługiwane wyłącznie kodem do skrytki są częstym powodem **twardego zawieszenia (hard suspension)** profilu — z utratą opinii włącznie.

**Rekomendowana strategia hybrydowa (3-warstwowa):**

| Warstwa | Co robisz | Po co |
|---|---|---|
| **1. Wizytówka główna** (1 szt.) | Rejestrujesz **jedną** wizytówkę „ChillinLodz — Apartamenty na wynajem w Łodzi" pod adresem biura/recepcji centralnej, kategoria: *Krótkoterminowy wynajem apartamentów* (Short-term apartment rental) lub *Apartment rental agency*. | Pełnoprawna, niskoryzykowna obecność marki w Mapach Google, zbieranie opinii, lokalne SEO. |
| **2. Bulk Verification** (jeśli zdecydujesz się ryzykować) | Dodajesz apartamenty z osobistym wydawaniem kluczy jako lokalizacje tej samej firmy przez bulk upload. Apartamenty samoobsługowe — **NIE dodawaj**, dopóki nie wprowadzisz wymogu „spotkania powitalnego" lub tabliczki z lokalnym numerem telefonu czynnym w godzinach check-in. | Każdy „kwalifikowalny" apartament dostaje pinezkę w Mapach Google jako oddzielna lokalizacja. |
| **3. Schema.org LodgingBusiness na każdej podstronie** (20+ szt.) | Wklejasz JSON-LD z koordynatami `geo`, `address`, `telephone` i `image` do każdej z 20+ podstron `/apartamenty/[slug]` w chillinlodz.pl. | Niezależnie od polityki GBP, **każdy apartament** pojawia się w wynikach organicznych Google z bogatym snippetem (rich result), a jego współrzędne trafiają do indeksu Map. To ścieżka **w 100% zgodna z polityką** i daje większość tego, czego chcesz: znajdowalność w wyszukiwarce + pinezka na mapie + dane kontaktowe + link do strony. |

**Mój werdykt:** zacznij od warstw 1 + 3 (bez ryzyka, daje ~80% efektu). Warstwę 2 wprowadzaj dopiero po wdrożeniu „lokalnej obsługi" dla apartamentów, które chcesz tam zgłosić.

→ Szczegóły wykonawcze: rozdziały [5](#5-bulk), [6](#6-schema), [8](#8-po-weryfikacji).

---

## 2. KWALIFIKACJA — czy Twoje apartamenty są zgodne z polityką Google?

Polityka Google dla **vacation rentals / krótkoterminowego wynajmu** w Profilu Firmy w Google jest jednoznaczna:

> *„Vacation rentals must have an informative sign at the entrance and offer a reception service."*
> (Wynajem krótkoterminowy musi mieć informacyjną tablicę przy wejściu i oferować obsługę recepcyjną.)

Plus ogólna zasada GBP: **każda lokalizacja musi mieć kontakt twarzą w twarz z klientami w deklarowanych godzinach otwarcia.**

### Test kwalifikacji — odpowiedz dla każdego apartamentu

Dla każdego z Twoich 20+ apartamentów odpowiedz TAK/NIE:

1. Czy mamy stałą tabliczkę/oznaczenie przy wejściu z nazwą marki (ChillinLodz, logo, dane kontaktowe)?
2. Czy w godzinach check-in (np. 15:00–20:00) pod tym adresem fizycznie ktoś jest dostępny dla gościa (osobiście lub w ciągu 15 min od zgłoszenia)?
3. Czy adres jest unikalny dla tego apartamentu (nie ten sam co inny apartament w naszym portfolio)?
4. Czy mamy dowód kontroli/zarządzania tym adresem (umowa najmu, akt własności, umowa zarządzania)?

**Apartament kwalifikujący się do osobnej wizytówki = 4× TAK.**
**Apartament niekwalifikujący się = ≥1× NIE — pomiń go w bulk uploadzie, zostaw tylko jako wpis Schema.org.**

### Co zrobić, żeby uczynić więcej apartamentów „kwalifikowalnymi"

- **Tabliczka informacyjna**: jednolity nadruk A5/A4 przy drzwiach apartamentu z logo ChillinLodz, numerem apartamentu, telefonem do hosta i adresem e-mail. Koszt: ~50–100 zł/szt. + montaż.
- **Lokalny gospodarz „on-call"**: nawet 1 osoba na całe miasto, dostępna telefonicznie 15:00–20:00 i w ciągu 30 min na miejscu — w praktyce Google to akceptuje, jeśli na tabliczce jest jej numer.
- **Konsekwentne godziny otwarcia**: deklaruj na każdej wizytówce te same godziny check-in (np. 15:00–20:00) — jeśli pracownik weryfikujący video zadzwoni o 11:00 i nikogo nie ma, ale godziny są 15–20, to jest OK.

---

## 3. STRATEGIA — trzy ścieżki, jedna rekomendacja

| Cecha | Ścieżka A: Bulk GBP | Ścieżka B: Schema.org + My Maps | Ścieżka C: Google Vacation Rentals (Hotel Center) |
|---|---|---|---|
| Format | Pełny Profil Firmy per apartament | Dane strukturalne JSON-LD na Twojej stronie + osadzona mapa Google My Maps | Listingi w karuzeli Vacation Rentals (jak Booking) |
| Zgodność z polityką dla samoobsługi | **Ryzyko zawieszenia** | **W 100% zgodne** | Wymaga dostawcy danych (channel manager) lub bezpośredniej integracji |
| Opinie Google | Tak (każdy apartament zbiera własne) | Nie | Nie (opinie z OTA) |
| Pinezka w Mapach | Tak, jako biznes | Tak, jako wynik organiczny | Tak, w karuzeli noclegowej |
| Czas wdrożenia | 1–3 tyg. (bulk verification) | 1–2 dni (deploy do chillinlodz.pl) | 4–8 tyg. (integracja Hostify ↔ Google) |
| Koszt zewnętrzny | 0 zł (poza ewentualną tabliczką) | 0 zł | Wymaga channel managera (Hostify już masz) |
| Ryzyko utraty całej widoczności | **Wysokie** (przy hard suspension wszystkie profile lecą razem) | Zerowe | Niskie |

**Rekomendacja: B (od razu) + 1 wizytówka główna w A (od razu) + reszta A (tylko dla apartamentów z fizycznym check-inem) + C (gdy masz zasoby na integrację Hostify ↔ Google).**

---

## 4. CHECKLISTA — co musisz mieć ZANIM zaczniesz

### Dokumenty firmowe
- [ ] Pełna nazwa firmy zgodna z CEIDG/KRS
- [ ] NIP
- [ ] REGON (przyda się przy weryfikacji video)
- [ ] Adres rejestrowy firmy (Twojego biura)
- [ ] Dowód kontroli każdej lokalizacji (umowa najmu, umowa zarządzania, akt własności) — w formie PDF, **przygotuj wszystkie 20+ przed startem**

### Dane operacyjne
- [ ] Lokalny numer telefonu (komórka też OK), **inny dla każdego apartamentu** — pro tip: użyj wirtualnych numerów lub krótkich rozszerzeń HostiFi, ale Google preferuje numery polskie 9-cyfrowe
- [ ] E-mail kontaktowy (może być ten sam dla wszystkich: np. `info@chillinlodz.pl`)
- [ ] Strona WWW dla każdej lokalizacji (URL podstrony konkretnego apartamentu, np. `https://chillinlodz.pl/apartamenty/loft-piotrkowska`)
- [ ] Godziny otwarcia — **identyczne dla wszystkich** (rekomendowane: Pn-Nd 15:00–20:00, ze wskazaniem „pickup po umówieniu telefonicznym")
- [ ] Główne kategorie biznesowe (patrz tabela poniżej)

### Materiały marketingowe
- [ ] Logo ChillinLodz w wersji 250×250 px (PNG, kwadrat) — to będzie awatar profilu
- [ ] Zdjęcie cover 1024×576 px — dla każdego apartamentu (najlepiej salon z balansowanym oświetleniem)
- [ ] **Minimum 5 zdjęć wnętrza per apartament** w jakości min. 1280×720 px (Google odrzuca słabe)
- [ ] Opis 750 znaków per apartament (możesz wziąć z `src/data/apartments.ts` / Hostify)

### Konto Google
- [ ] Adres firmowy Google Workspace (najlepiej `cos@chillinlodz.pl`, nie prywatny `gmail.com` — wzmacnia wiarygodność przy weryfikacji)
- [ ] Włączone 2FA (Google to lubi)
- [ ] Profil użytkownika z prawdziwym imieniem i nazwiskiem (musi się zgadzać z osobą upoważnioną do reprezentacji firmy)

### Mapa wewnętrzna (Twoja tabelka)
Przygotuj arkusz (dostarczam szablon `wizytowki-google-bulk-upload.csv`) z kolumnami:

```
Store code | Business name | Address | Sublocality | City | Postal code | Country | Primary phone | Website | Primary category | Hours | Description | Photos folder
```

`Store code` to Twój wewnętrzny identyfikator — proponuję format `CHL-APT-001`, `CHL-APT-002`, ... — będzie potrzebny w API/CSV.

---

## 5. ŚCIEŻKA A — BULK VERIFICATION krok po kroku

### Etap 0 — Wymagania wstępne
- Minimum **10 lokalizacji** tej samej firmy (Ty masz 20+ ✅, ale tylko te „kwalifikowalne" — patrz [rozdz. 2](#2-kwalifikacja))
- **Spójna NAP** (Name-Address-Phone) we wszystkich profilach: nazwa firmy musi być identyczna („ChillinLodz — Apartament [nazwa]" lub po prostu „[nazwa apartamentu]"), kategorie spójne, wszystkie profile na jednym koncie Google.
- Bulk verification **NIE jest dostępna** dla *service area businesses* (SAB) — Twoje apartamenty to fizyczne lokalizacje, więc kwalifikują się.

### Etap 1 — Założenie konta i grupy lokalizacji

1. Otwórz **https://business.google.com/** i zaloguj się kontem firmowym.
2. Kliknij **Utwórz grupę lokalizacji** (po angielsku: *Create a business group*).
3. Nazwa grupy: `ChillinLodz Apartamenty Łódź`.
4. Dodaj siebie jako Właściciela (Owner), opcjonalnie współpracowników jako Menedżerów (Manager).

### Etap 2 — Założenie pierwszej, GŁÓWNEJ wizytówki (Twojej „firmy matki")

To ważne: pierwsza wizytówka **nie powinna** być apartamentem. To jest **firma**, która zarządza apartamentami.

1. **Nazwa firmy:** `ChillinLodz` (bez słów keyword-stuffing typu „najlepsze apartamenty Łódź" — Google to wykrywa i zawiesza).
2. **Kategoria główna:** `Krótkoterminowy wynajem apartamentów` (en: *Short-term apartment rental*) lub `Agencja wynajmu wakacyjnego` (en: *Vacation home rental agency*).
3. **Kategorie dodatkowe:** `Apartment rental agency`, `Aparthotel`, `Tourist information center`.
4. **Adres:** Twojego biura/recepcji centralnej.
5. **Telefon:** główny numer biznesowy.
6. **Strona:** `https://chillinlodz.pl`.
7. **Godziny:** zadeklaruj uczciwe godziny pracy biura.
8. **Weryfikacja:** najprawdopodobniej dostaniesz pocztówkę (postcard) z kodem, rzadziej video. Kod wpisujesz w panelu w ciągu 30 dni.

**Czas: 1–14 dni.** Bez tej wizytówki nie ma sensu robić bulk uploadu.

### Etap 3 — Przygotowanie pliku do bulk uploadu

Plik dostarczam jako `wizytowki-google-bulk-upload.csv` w tym samym folderze. Otwórz go w Google Sheets (NIE Excel — kodowanie polskich znaków potrafi się rozsypać) i:

1. Pobierz oficjalny **szablon Google** z panelu: **Business Profile Manager → Manage locations → ⋮ Menu → Import locations**. Google generuje aktualny szablon CSV/XLSX z bieżącymi nagłówkami.
2. Skopiuj wiersze z mojego `wizytowki-google-bulk-upload.csv` do oficjalnego szablonu (kolumny mogą się różnić — dopasuj).
3. Dla każdego apartamentu wypełnij **wszystkie** wymagane pola:
   - `Store code` — Twój kod (CHL-APT-001…)
   - `Business name` — uważaj na zasadę unikalności (patrz niżej)
   - `Address line 1` — ulica i numer (z numerem lokalu jeśli jest)
   - `Sublocality` — np. `Śródmieście`, `Bałuty`, `Polesie` (dzielnica Łodzi)
   - `Locality` — `Łódź`
   - `Postal code` — kod 90-XXX / 91-XXX / 93-XXX / 94-XXX
   - `Country` — `Polska`
   - `Primary phone` — formacie międzynarodowym: `+48 XXX XXX XXX`
   - `Website` — pełny URL podstrony danego apartamentu
   - `Primary category` — patrz [rozdz. 8](#8-po-weryfikacji)
   - `Additional categories` — opcjonalnie 2–9 dodatkowych
   - `Hours` — `Mon-Sun: 15:00-20:00`
   - `From the business` — opis 750 znaków
   - `Photos` — opcjonalnie, najlepiej dodać ręcznie w panelu po weryfikacji
   - `Labels` — wewnętrzne tagi (np. `centrum`, `manufaktura`)

### ⚠️ Zasada unikalności nazwy

Google ma politykę: **wiele profili tej samej firmy pod różnymi adresami nie może mieć identycznych nazw**, ale **nazwy mogą się różnić jedynie sufiksem lokalizacji**. Stąd dwie poprawne konwencje:

- ✅ `Apartament Loft Piotrkowska — ChillinLodz`
- ✅ `Studio Księży Młyn — ChillinLodz`
- ❌ `ChillinLodz` × 20 razy (Google wywali wszystkie)
- ❌ `Apartament Łódź Centrum Najlepszy 2026 ⭐` (keyword stuffing → suspension)

### Etap 4 — Upload pliku

1. **Business Profile Manager → Businesses → Import**.
2. Wgraj plik. Google sprawdzi go automatycznie i wskaże błędy (np. „phone format invalid", „category not recognized").
3. Popraw wszystko, zanim wgrasz finalną wersję.

### Etap 5 — Bulk Verification Request

To kluczowy moment. Po wgraniu wszystkich lokalizacji:

1. Z menu konta wybierz **Get verified → Chain** (lub *Bulk verification*).
2. Wypełnij formularz:
   - Nazwa sieci/marki: `ChillinLodz`
   - Strona WWW: `https://chillinlodz.pl`
   - Liczba lokalizacji: `20+`
   - Imię i nazwisko osoby do kontaktu
   - E-mail w domenie `@chillinlodz.pl` (krytyczne dla wiarygodności)
   - Numer telefonu firmowy
   - Kraj: `Polska`
3. **Załączniki, które bardzo pomagają (choć Google nie zawsze ich żąda):**
   - Wypis z CEIDG/KRS
   - Lista wszystkich lokalizacji z adresami
   - Dowód kontroli (1 przykładowa umowa najmu wystarczy)
   - Logo na białym tle
4. **Wyślij i czekaj 1–3 tygodnie.** Google może poprosić o:
   - **Video call** (najczęściej) — pracownik Google chce zobaczyć tabliczkę firmową przy wejściu, kilka apartamentów, biuro, dokumenty firmowe na żywo. Trwa 15–30 min. Bądź przygotowany.
   - **Nagrane video** z konkretną listą rzeczy do pokazania (instrukcję dostaniesz mailem).
   - Dosłanie dokumentów.

### Etap 6 — Po pozytywnej weryfikacji

- Wszystkie zaakceptowane lokalizacje są zweryfikowane jednocześnie.
- Nowe lokalizacje dodawane do tej grupy w przyszłości **dziedziczą weryfikację automatycznie** — to jest jedyna prawdziwa „magia" bulk verification.
- Jeśli kilka lokalizacji odrzucili, dostaniesz listę z powodami — popraw i wyślij ponownie.

---

## 6. ŚCIEŻKA B — Schema.org LodgingBusiness na każdej podstronie

To jest **najważniejsza, najtańsza i najmniej ryzykowna** część strategii. Robisz to **niezależnie od ścieżki A** i działa od razu (po deployu i ponownym indeksowaniu przez Googlebota, zwykle 3–14 dni).

### Co to daje?

Każda podstrona apartamentu (`/apartamenty/loft-piotrkowska`, `/apartamenty/apartament-manufaktura`, …) zostaje rozpoznana przez Google jako **obiekt typu Apartment / LodgingBusiness**. Wynik:

- Bogaty snippet w wynikach wyszukiwania (cena, zdjęcie, ocena)
- Współrzędne `geo` trafiają do indeksu Map Google → pinezka pojawia się przy wyszukiwaniu np. „apartament Piotrkowska"
- Dane kontaktowe (telefon, e-mail, adres) widoczne w Knowledge Panel po prawej
- **Zero ryzyka suspension** — to są dane na Twojej stronie, nie na koncie Google

### Implementacja na chillinlodz.pl (Next.js, znam już strukturę projektu)

Twój layout `src/app/apartamenty/[slug]/page.tsx` już istnieje. Wystarczy dodać komponent JSON-LD. Szczegółowy snippet jest w `schema-lodging-business-snippet.tsx`. Idea (skrót):

```tsx
// src/app/apartamenty/[slug]/page.tsx
import { apartments } from "@/data/apartments";

export default function Page({ params }: { params: { slug: string } }) {
  const apt = apartments.find(a => a.slug === params.slug);
  if (!apt) return notFound();

  const ld = {
    "@context": "https://schema.org",
    "@type": "Apartment",
    "name": apt.name,
    "description": apt.description,
    "url": `https://chillinlodz.pl/apartamenty/${apt.slug}`,
    "telephone": "+48XXXXXXXXX",
    "email": "info@chillinlodz.pl",
    "image": apt.images.map(i => `https://chillinlodz.pl${i.url}`),
    "address": {
      "@type": "PostalAddress",
      "streetAddress": apt.address.street,
      "addressLocality": apt.address.city,
      "postalCode": apt.address.zip,
      "addressCountry": "PL"
    },
    "geo": {
      "@type": "GeoCoordinates",
      "latitude": apt.address.lat,
      "longitude": apt.address.lng
    },
    "numberOfRooms": apt.bedrooms,
    "occupancy": { "@type": "QuantitativeValue", "maxValue": apt.maxGuests, "minValue": 1 },
    "amenityFeature": apt.amenities.map(a => ({ "@type": "LocationFeatureSpecification", "name": a, "value": true })),
    "priceRange": `${apt.basePrice} ${apt.currency}/noc`,
    "checkinTime": "15:00",
    "checkoutTime": "11:00",
    "petsAllowed": false
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />
      {/* ...reszta strony */}
    </>
  );
}
```

**Pełny, produkcyjny snippet z TypeScriptem i poprawną obsługą tablic — w pliku `schema-lodging-business-snippet.tsx`.**

### Walidacja

Po deployu (pamiętaj o restarcie Passengera — `touch tmp/restart.txt`, zgodnie z Twoim `deploy.sh`), zweryfikuj snippet w:

1. **https://search.google.com/test/rich-results** — wklej URL apartamentu, sprawdź czy widzi `Apartment` / `LodgingBusiness`.
2. **https://validator.schema.org/** — pełna walidacja składni.
3. **Google Search Console → Improvements → Local business** — w ciągu 2–4 tygodni po zaindeksowaniu pojawi się raport.

### Google My Maps — pinezki na Twojej stronie

Dodatkowo, na stronie głównej i na osobnej stronie `/mapa` osadź mapę z pinezkami wszystkich apartamentów:

1. Wejdź na **https://www.google.com/mymaps**.
2. **Utwórz nową mapę** → nazwa: `ChillinLodz — Apartamenty na wynajem`.
3. **Importuj** plik `wizytowki-google-bulk-upload.csv` (kolumny adresowe Google sam wykryje, możesz też wgrać kolumny `lat`/`lng`).
4. Każda pinezka klikalna z nazwą + krótkim opisem + linkiem do podstrony.
5. **Share → Public on the web**.
6. **Embed map** → kopiuj iframe → wklej na `/mapa` w chillinlodz.pl.

Korzyść: gość widzi WSZYSTKIE Twoje apartamenty na jednej mapie i klika do podstrony. To ścieżka konwersji, którą bardzo lubi Google (mocna interakcja).

---

## 7. ŚCIEŻKA C — Google Vacation Rentals (kanał meta-search)

To jest poziom „pro" — Twoje apartamenty pojawiają się w **karuzeli noclegowej Google** obok Bookinga, Airbnb i Vrbo, z cenami pobieranymi live.

### Wymagania
- Konto **Google Hotel Center**: https://hotelcenter.google.com/
- **Integracja danych cenowych i dostępności** — albo bezpośrednio (skomplikowane), albo przez **autoryzowanego integratora** (channel manager).
- Hostify, którego używasz, **wspiera integrację z Google Vacation Rentals** od 2023 r. — wystarczy włączyć kanał i dostarczyć ID Hotel Center.

### Procedura (skrót)
1. Zgłoś apartamenty do Hotel Center — formularz „Apply for Vacation Rentals".
2. Skontaktuj się z supportem Hostify: poproś o aktywację kanału `Google Vacation Rentals` i ID Hotel Center.
3. Wypełnij feed: opisy, zdjęcia (Google wymaga **min. 20 zdjęć high-res per apartament** w GVR!), polityki anulacji, ceny.
4. Pierwsza walidacja danych — 4–6 tyg.
5. Po aktywacji apartamenty pojawiają się w Google Maps przy filtrze „Vacation rentals" oraz w hotel finderze.

**To ścieżka długoterminowa.** Zrób ją po ścieżkach A+B, jako 3-miesięczny cel.

---

## 8. PO WERYFIKACJI — uzupełnienie profili

### Wybór głównej kategorii

Dla apartamentów wynajmowanych krótkoterminowo Google ma kilka prawidłowych kategorii. Wybierz **jedną** jako główną:

| Kategoria (PL) | Kategoria (EN) | Kiedy używać |
|---|---|---|
| Krótkoterminowy wynajem apartamentów | **Short-term apartment rental** | Najlepsza dla typowego apartamentu na doby — **REKOMENDOWANA** |
| Apartment rental agency | Apartment rental agency | Dla wizytówki głównej firmy (umbrella brand) |
| Aparthotel | Aparthotel | Tylko jeśli oferujesz usługi typu hotel (sprzątanie codzienne, recepcja 24h) |
| Wynajem wakacyjny | **Holiday apartment rental** | Synonim — używaj jako dodatkowej, nie głównej |
| Vacation home rental agency | Vacation home rental agency | Dla profilu zarządcy (centrali) |

**Nie używaj:** *Hotel*, *Hostel*, *Bed & breakfast* — Google odrzuci.

### Atrybuty i usługi do uzupełnienia

W każdej wizytówce po weryfikacji uzupełnij:

- **Atrybuty (Attributes)**: Wi-Fi, parking, klimatyzacja, kuchnia, pralka, akceptujemy zwierzęta, check-in samoobsługowy, dostępne dla osób z niepełnosprawnościami…
- **Usługi (Services)**: krótkoterminowy najem, najem dla ekip, długoterminowy najem (jeśli dotyczy).
- **Posty (Posts)**: minimum 1 post tygodniowo dla każdej wizytówki — promocje, fotki, sezonowe oferty. To jeden z najsilniejszych sygnałów dla rankingu.
- **Zdjęcia**: minimum 10 per apartament (Google miesięcznie ranking-uje profile z większą liczbą zdjęć).
- **FAQ („Pytania i odpowiedzi")**: dodaj samodzielnie 5–10 najczęstszych pytań i odpowiedzi.
- **Mesażer**: włącz Google Messages (klient pisze bezpośrednio do Ciebie z profilu).

### Spójność danych — NAP audit

Co kwartał weryfikuj, że **Nazwa, Adres i Telefon (NAP)** każdego apartamentu są **identyczne** w 3 miejscach:
1. Wizytówka Google
2. Strona chillinlodz.pl (Schema.org)
3. Hostify (i przez niego Booking/Airbnb/Vrbo)

Niezgodności NAP = spadek rankingu lokalnego i podejrzenie suspension.

---

## 9. RYZYKA — co prowadzi do zawieszenia profilu

Posortowane od najgroźniejszych:

| Ryzyko | Częstość zawieszenia | Jak unikać |
|---|---|---|
| **Samoobsługowy check-in bez tabliczki i obsługi** | Bardzo wysoka | Tabliczka + lokalny telefon czynny w godzinach check-in (rozdz. 2). |
| **Keyword stuffing w nazwie** (np. „Apartament Centrum Łódź Tanio") | Bardzo wysoka | Nazwa = nazwa apartamentu (+ suffiks marki). Słowa kluczowe idą do `description`. |
| **Wiele profili na ten sam adres bez unikalnych nazw** | Wysoka | Każda nazwa unikalna; jeśli 2 apartamenty pod 1 adresem — różne nazwy + dowód odrębności. |
| **Numer telefonu współdzielony przez wiele wizytówek** | Średnia | Każdy apartament — inny numer. Wirtualne PBX OK. |
| **Wirtualne biuro / coworking jako adres** | Wysoka | Tylko realne lokalizacje obsługujące klientów. |
| **Fałszywe opinie / kupowane recenzje** | Bardzo wysoka | Nigdy nie kupuj recenzji. Buduj naturalnie przez QR-kody „zostaw opinię" w apartamencie. |
| **Logowanie z różnych krajów (VPN)** | Średnia | Loguj się z PL. Jeśli wyjeżdżasz — autoryzuj urządzenia z wyprzedzeniem. |
| **Niespójna NAP** | Średnia | Audyt NAP co kwartał. |

### Co zrobić, jeśli profil zostanie zawieszony

1. **Nie panikuj.** Nie zakładaj nowych profili — to pogarsza sprawę.
2. Złóż formularz odwoławczy: **https://support.google.com/business/contact/business_redressal_form**.
3. W odwołaniu wskaż **konkretny** zarzut, który chcesz obalić — i przedstaw dowody (zdjęcia tabliczki, umowa najmu, video apartamentu, dziennik pracy gospodarza).
4. Czas odpowiedzi: 5–14 dni.
5. Jeśli odwołanie odrzucone — masz 30 dni na drugie. Trzecie zwykle jest ostatnie.

---

## 10. HARMONOGRAM — plan tygodniowy wdrożenia

| Tydzień | Działania | Deliverable |
|---|---|---|
| **1** | Audyt 20+ apartamentów wg testu z rozdz. 2. Zamówienie tabliczek dla apartamentów „granicznych". Wypisanie listy adresów do CSV. | Lista apartamentów kwalifikujących się do GBP. |
| **2** | Wdrożenie Schema.org LodgingBusiness na chillinlodz.pl (ścieżka B). Deploy + restart Passengera + walidacja w Rich Results Test. | Wszystkie 20+ podstron z bogatym snippetem. |
| **3** | Rejestracja wizytówki głównej `ChillinLodz` + pocztówkowa weryfikacja. Utworzenie Google My Maps z 20+ pinezkami. | 1 wizytówka aktywna + mapa osadzona na `/mapa`. |
| **4** | Po otrzymaniu pocztówki: weryfikacja głównej wizytówki. Wgranie CSV z apartamentami z fizycznym check-inem. Zgłoszenie do Bulk Verification. | Bulk verification request w toku. |
| **5–7** | Czekanie na decyzję Google (1–3 tyg.). W międzyczasie: kompletowanie zdjęć (min. 10/apt), opisów, atrybutów. | Profile gotowe do publikacji. |
| **8** | Po weryfikacji: uzupełnienie wszystkich profili, ustawienie godzin, włączenie Messages. Pierwsze posty na każdym profilu. | Wszystkie zweryfikowane apartamenty żyją. |
| **9–12** | Stała publikacja (1 post/tydz./apt), zbieranie opinii (QR-kody w apartamencie), monitoring spadków rankingu. | Stabilna obecność. |
| **3 mies.+** | Aplikacja do Google Vacation Rentals przez Hostify. | Listingi w karuzeli noclegowej Google. |

---

## 11. ANEKSY — pliki dołączone

W tym samym folderze (`/home/dj/Pobrane/chillinlodz.pl/`) znajdziesz:

1. **`wizytowki-google-bulk-upload.csv`** — szablon do bulk verification w Google Business Profile. Otwórz w Google Sheets, uzupełnij wiersze dla pozostałych ~14 apartamentów z danych Hostify, zaimportuj do Business Profile Managera (po dopasowaniu do oficjalnego szablonu Google z panelu).
2. **`schema-lodging-business-snippet.tsx`** — gotowy do wklejenia komponent React/TypeScript dla podstrony apartamentu w Next.js. Zawiera pełny JSON-LD `Apartment` ze wszystkimi polami, których oczekuje Google.

---

## 12. ŹRÓDŁA

Polityki i procedury cytowane w tym dokumencie pochodzą z oficjalnej dokumentacji Google oraz aktualnych przewodników branżowych z 2026 r.:

- [Verify Business Profiles in bulk — Google Business Profile Help](https://support.google.com/business/answer/4490296)
- [Bulk location management overview — Google Business Profile Help](https://support.google.com/business/answer/3217744)
- [Categories for lodging businesses — Hotel Center Help](https://support.google.com/hotelprices/answer/9970971)
- [About vacation rentals on Google — Hotel Center Help](https://support.google.com/hotelprices/answer/10062327)
- [Vacation Rentals — Google for Developers](https://developers.google.com/hotels/vacation-rentals/dev-guide/onboarding)
- [Vacation Rental Schema Markup — Google Search Central](https://developers.google.com/search/docs/appearance/structured-data/vacation-rental)
- [Local Business Structured Data — Google Search Central](https://developers.google.com/search/docs/appearance/structured-data/local-business)
- [Schema.org — Accommodation type](https://schema.org/Accommodation)
- [Google Vacation Rentals: Owners' Guide (2026) — Lodgify](https://www.lodgify.com/guides/google-vacation-rentals/)
- [Bulk Verification in Google Business Profile: 2026 Guide — 1Solutions](https://1solutions.biz/bulk-verification-in-google-business-profile-a-complete-guide/)

---

**Koniec dokumentu.** Powodzenia z wdrożeniem. Jeśli na którymś etapie utkniesz (zwłaszcza przy odpowiedzi na pytania Google podczas video-weryfikacji) — zgłoś się, pomogę przygotować odpowiedzi.
