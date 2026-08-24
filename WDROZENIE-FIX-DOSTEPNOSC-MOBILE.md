# Fix: „Brak dostępnych apartamentów" przy pierwszym wyszukaniu

**Data diagnozy:** 2026-08-24
**Dotyczy:** `/apartamenty?checkin=…&checkout=…&guests=…`
**Objaw zgłoszony:** na telefonie pierwsze wyszukanie pokazuje, że nie ma żadnego
wolnego apartamentu; drugie wyszukanie tych samych dat pokazuje wyniki
poprawnie. Na komputerze problem nie występuje.

---

## 1. Co się faktycznie działo

Wyszukiwarka dat jest w 100% server-side (React Server Component
`src/app/apartamenty/page.tsx`). W kodzie **nie ma żadnej gałęzi zależnej od
urządzenia** — brak `middleware.ts`, brak detekcji `user-agent`, brak logiki
`isMobile` po stronie serwera. Sprawdzone. Czyli różnica „telefon vs komputer"
nie bierze się z urządzenia, tylko ze **stanu cache i obciążenia serwera**
w momencie żądania.

### Łańcuch przyczynowy

1. `page.tsx` odpalało `Promise.all` po **wszystkich** apartamentach → ok. 26
   równoległych `GET /calendar` do Hostify, plus dodatkowe dla grup Multi-Unit
   (Diasfera 3 jednostki + Pietryna 2) → realnie ~31 połączeń naraz.
2. Do tego `getListings()` przy zimnym cache robi **2 żądania na apartament**
   (`/listings/{id}` + roczny `/calendar?per_page=500`) → kolejne ~52.
   Razem do **~85 równoległych połączeń** z jednego procesu Node na
   współdzielonym hostingu vh.pl (CloudLinux + Passenger).
3. Hostify część z nich odrzucał / obcinał (rate limit, timeout).
4. `getCalendar()` łapał wyjątek i zwracał **pustą tablicę**.
5. `getStayInfo()` / `isAvailable()` tłumaczyły „pusty kalendarz" na
   **„termin zajęty"** — apartament po cichu wypadał z listy.
6. Gdy padły wszystkie zapytania → `filtered.length === 0` →
   **„Brak dostępnych apartamentów dla wybranych terminów"**.
7. Drugie wyszukanie działało, bo udane odpowiedzi leżały już w Data Cache
   Next.js (`next: { revalidate: 300 }`) i do Hostify szło znacznie mniej
   zapytań.

### Dowód (pomiar na produkcji, 2026-08-24)

Ten sam URL, trzy żądania pod rząd, `cache: 'no-store'`:

| Próba | Czas | Liczba kart apartamentów |
|-------|------|--------------------------|
| 1     | 1410 ms | **13** |
| 2     | 1371 ms | **25** |
| 3     | 111 ms  | **25** (pełny cache) |

Drugi pomiar, inne daty:

| Próba | Czas | Liczba kart |
|-------|------|-------------|
| 1     | 1444 ms | **21** |
| 2     | 835 ms  | **23** |
| 3     | 186 ms  | **23** |

We wcześniejszej serii (najzimniejszy cache) pierwsze **dwa** żądania zwróciły
stronę 50 KB z komunikatem „Brak dostępnych apartamentów", a dopiero kolejne
— pełne 418 KB i „22 z 26 apartamentów pasuje".

**Wniosek:** liczba wyników rosła z każdą kolejną identyczną próbą. Wyniki
dostępności były niedeterministyczne i systematycznie zaniżane — dokładnie
zgłoszony objaw, w skrajnej postaci dający zero wyników.

### Dlaczego objaw widać głównie na telefonie

Trzy czynniki, które nakładają się właśnie na mobile:

- **Brak `loading.tsx`** — po tapnięciu „Szukaj" ekran zamierał na kilka
  sekund bez żadnej informacji zwrotnej. Gość uznawał, że tap nie zadziałał,
  i klikał drugi raz. To „drugie szukanie", które „działa", to często po
  prostu drugi tap w tę samą rzecz.
- **Inny zestaw wariantów obrazków** — telefon pobiera `/_next/image`
  w innych szerokościach niż desktop, więc trafia w osobny, zimny cache.
  Ten sam proces Node przekodowuje wtedy ~150 plików do AVIF (to jest już
  opisane w komentarzu w `next.config.ts`) — dokładnie wtedy, gdy równolegle
  lecą zapytania do Hostify. Na współdzielonym hostingu to wystarczy, żeby
  część z nich padła.
- **Wolniejsze łącze** — dłuższe okno, w którym żądania mogą się nie zmieścić
  w limicie.

Na komputerze problemu nie widać, bo przy pracy nad stroną cache jest
praktycznie zawsze ciepły.

---

## 2. Co zostało zmienione

### `src/lib/hostify.ts`

| Zmiana | Po co |
|--------|-------|
| **Semafor** ograniczający równoległość do Hostify (domyślnie 6 połączeń) | Koniec z 85 połączeniami naraz — to była bezpośrednia przyczyna odrzuceń |
| **Ponowienia z backoffem** (domyślnie 3 próby: 300 / 600 / 1200 ms + jitter) dla 408, 425, 429, 500, 502, 503, 504 i błędów sieci | Pojedynczy chwilowy błąd nie kasuje już apartamentu z wyników |
| **Twardy timeout** żądania (domyślnie 10 s, `AbortSignal.timeout`) | Zawieszone połączenie nie blokuje slotu w puli w nieskończoność |
| Klasa **`HostifyError`** z polem `retryable` | 401/403/404 nie są ponawiane — nie ma sensu |
| **`per_page: 400`** w zapytaniach o kalendarz | Hostify domyślnie zwraca 20 dni. Bez tego **pobyt dłuższy niż 20 nocy zawsze wychodził jako niedostępny** — osobny, ukryty do tej pory błąd |
| Nowe `getCalendarOrThrow()` | Wariant, który nie zamiata błędu pod dywan |
| Nowe **`lookupStay()`** i **`lookupGroupAvailability()`** | Zwracają trzeci stan: `unknown` („nie udało się sprawdzić") obok „wolne" i „zajęte" |

**Ważne:** stare `getCalendar()`, `isAvailable()`, `getStayInfo()` i
`getGroupAvailability()` zostały **bez zmian w zachowaniu** (błąd → „zajęte").
Tak ma być: ścieżka rezerwacji (`create-checkout-session`, webhook Stripe,
`check-early-late`, oferty) musi być fail-closed, żeby nie sprzedać zajętego
terminu. Zmiana dotyczy wyłącznie listy apartamentów.

### `src/app/apartamenty/page.tsx`

Apartament o **nieznanej** dostępności **zostaje na liście** (bez ceny za
pobyt) zamiast po cichu znikać. Chowamy tylko te, dla których Hostify
odpowiedział i termin faktycznie jest zajęty. Liczba takich apartamentów jest
przekazywana do klienta jako `unknownAvailabilityCount`.

### `src/components/ApartamentyClient.tsx`

Bursztynowy baner nad listą: „Dla N apartamentów nie udało się teraz
potwierdzić dostępności — pokazujemy je bez ceny za pobyt…". Gość widzi
prawdę zamiast pustej strony.

### `src/app/apartamenty/loading.tsx` (nowy plik)

Skeleton całej trasy. Po tapnięciu „Szukaj" natychmiast pojawia się nagłówek
i szkielet kart. Siatka ma te same klasy co `ApartmentsView`, więc nie ma
skoku layoutu (CLS), gdy wejdą prawdziwe karty.

### `eslint.config.mjs` — poprawka niezależna od tego błędu

`npm run lint` zwracał 7 błędów `no-assign-module-variable` z plików
`.next/server/webpack-runtime.js` i `.next/static/chunks/webpack.js`, czyli
z **wygenerowanego builda Webpacka**, a nie z naszego kodu.

Przyczyna: flat config ESLint 9 ignoruje domyślnie tylko `node_modules/`
i `.git/`. Pliku `.eslintignore` już się nie używa, a `eslint-config-next`
nie dokłada własnych wykluczeń — więc `eslint .` wchodził do `.next/`.

Dodane globalne `ignores`: `.next/**`, `out/**`, `build/**`, `coverage/**`,
`tmp/**`, `next-env.d.ts`. Po zmianie `npm run lint` przechodzi czysto
(exit 0, zero komunikatów).

Ta usterka istniała wcześniej i nie ma związku z wyszukiwarką — była tylko
niewidoczna, dopóki `npm run lint` nie został uruchomiony po zbudowaniu
projektu.

---

## 3. Nowe zmienne środowiskowe (opcjonalne)

Wszystkie mają sensowne wartości domyślne — **nie musisz nic dodawać**.
Są po to, żeby dostroić zachowanie bez ponownego deployu.

```bash
# .env.local  (opcjonalnie)
HOSTIFY_MAX_CONCURRENCY=6     # równoległe połączenia do Hostify (domyślnie 6)
HOSTIFY_TIMEOUT_MS=10000      # timeout żądania w ms; 0 = wyłącz AbortSignal
HOSTIFY_MAX_RETRIES=3         # liczba ponowień (domyślnie 3)
```

Kiedy je ruszyć:

- Hostify dalej zwraca 429 → zmniejsz `HOSTIFY_MAX_CONCURRENCY` do 4 lub 3.
- Pierwsze wejście jest zauważalnie wolniejsze niż wcześniej → podnieś do 8.
- Gdyby okazało się, że `AbortSignal` psuje cache Next.js (patrz punkt 5,
  test C) → ustaw `HOSTIFY_TIMEOUT_MS=0`; limit równoległości i ponowienia
  dalej działają.

---

## 4. Wdrożenie krok po kroku

### Etap A — na Twoim komputerze

```bash
cd ~/Pobrane/chillinlodz.pl

# 1. Zobacz co dokładnie się zmieniło
git status
git diff

# 2. Kontrola jakości (obie komendy MUSZĄ przejść bez błędu)
npx tsc --noEmit     # sprawdzone: 0 błędów
npm run lint         # sprawdzone: exit 0 (po poprawce eslint.config.mjs)

# 3. Build produkcyjny — najważniejszy test przed wysyłką
npm run build

# 4. Test lokalny
npm start
```

Otwórz `http://localhost:3000/apartamenty` i wykonaj testy z punktu 5.

### Etap B — commit i wysyłka

```bash
git add src/lib/hostify.ts \
        src/app/apartamenty/page.tsx \
        src/app/apartamenty/loading.tsx \
        src/components/ApartamentyClient.tsx \
        eslint.config.mjs \
        WDROZENIE-FIX-DOSTEPNOSC-MOBILE.md

git commit -m "fix(availability): limit rownoleglosci + retry Hostify; nie chowaj apartamentu gdy dostepnosc nieznana

Przyczyna: Promise.all po wszystkich apartamentach robil ~85 rownoleglych
zapytan do Hostify. Odrzucone zapytania konczyly sie pusta tablica z
getCalendar, a getStayInfo tlumaczyl to na 'termin zajety' - przy zimnym
cache znikaly WSZYSTKIE apartamenty i strona pokazywala 'Brak dostepnych
apartamentow'. Drugie wyszukanie dzialalo z Data Cache.

- semafor (6 polaczen), retry z backoffem, timeout 10s w hostifyGet
- per_page=400 w /calendar (pobyty >20 nocy byly zawsze 'zajete')
- lookupStay/lookupGroupAvailability ze stanem 'unknown'
- apartament o nieznanej dostepnosci zostaje na liscie, bez ceny pobytu
- baner ostrzegawczy zamiast pustej strony
- loading.tsx: skeleton zamiast zamrozonego ekranu po tapnieciu Szukaj

Sciezka rezerwacji (isAvailable/getGroupAvailability) bez zmian - dalej
fail-closed."

git push origin main
```

### Etap C — na serwerze vh.pl (cPanel)

1. **Terminal cPanel** → wejdź do katalogu aplikacji:
   ```bash
   cd ~/chillinlodz
   git pull origin main
   ```
2. Aktywuj środowisko Node (przycisk „Enter to the virtual environment"
   w *Setup Node.js App* kopiuje gotową komendę `source …/activate`).
3. Zależności się nie zmieniły, ale dla pewności:
   ```bash
   npm install
   ```
4. Build:
   ```bash
   npm run build
   ```
5. **Setup Node.js App → Restart.**
   (Restart jest konieczny — semafor to stan w pamięci procesu.)

> **Uwaga o cache:** `npm run build` **nie kasuje** `.next/cache`, więc cache
> obrazków przetrwa deploy — zgodnie z tym, co ustaliłeś przy poprawce
> `minimumCacheTTL`. Nie usuwaj katalogu `.next/cache` ręcznie.

---

## 5. Jak sprawdzić, że naprawione

### Test A — powtarzalność wyników (najważniejszy)

Wybierz **daty, których jeszcze nie testowałeś** (żeby cache był zimny),
otwórz konsolę przeglądarki na `https://chillinlodz.pl` i wklej:

```js
async function probe(ci, co) {
  const t0 = performance.now();
  const r = await fetch(`/apartamenty?checkin=${ci}&checkout=${co}&guests=2`, { cache: 'no-store' });
  const html = await r.text();
  return {
    ms: Math.round(performance.now() - t0),
    karty: (html.match(/href="\/apartamenty\/[a-z0-9-]+\?/g) || []).length,
    brakDostepnych: html.includes('Brak dost'),
    banerOstrzegawczy: html.includes('nie udało się teraz potwierdzić'),
  };
}
for (const i of [1, 2, 3]) console.log(i, await probe('2027-03-09', '2027-03-12'));
```

**Oczekiwany wynik:** liczba `karty` **identyczna** we wszystkich trzech
próbach. Przed poprawką rosła (13 → 25 → 25).

### Test B — telefon

Na telefonie, na świeżych datach:

1. Tapnij „Szukaj" → **od razu** pojawia się skeleton (nie zamrożony ekran).
2. Wyniki pokazują się za pierwszym razem.
3. Jeśli Hostify chwilowo nie odpowie — zamiast „Brak dostępnych" widzisz
   bursztynowy baner i apartamenty bez ceny za pobyt.

### Test C — czy cache Next.js dalej działa

W teście A trzecia próba powinna być **wyraźnie szybsza** (rząd 100–300 ms).
Jeśli wszystkie trzy trwają podobnie długo, to znaczy, że `AbortSignal`
wyłączył Data Cache — wtedy ustaw `HOSTIFY_TIMEOUT_MS=0` w `.env.local`
i zrestartuj aplikację.

### Test D — długi pobyt (osobny naprawiony błąd)

Wyszukaj pobyt **dłuższy niż 20 nocy** (np. 2027-04-01 → 2027-05-05).
Przed poprawką wychodziło zero wyników zawsze. Teraz powinny być wyniki.

### Test E — rezerwacja nadal działa

Przejdź pełną ścieżkę: karta apartamentu → wybór dat → przycisk rezerwacji →
Stripe Checkout (tryb testowy). Ścieżka rezerwacji nie była zmieniana, ale to
jest kod pieniędzy — sprawdź.

---

## 6. Wycofanie zmian

```bash
cd ~/Pobrane/chillinlodz.pl
git checkout -- src/lib/hostify.ts \
                src/app/apartamenty/page.tsx \
                src/components/ApartamentyClient.tsx
rm src/app/apartamenty/loading.tsx
```

Po wypchnięciu na serwer: `git revert <hash>` + `npm run build` + Restart.

---

## 7. Sprzątanie po diagnozie

Podczas analizy powstały katalogi w gitignorowanym `tmp/` — możesz je usunąć:

```bash
rm -rf ~/Pobrane/chillinlodz.pl/tmp/typecheck
rm -rf ~/Pobrane/chillinlodz.pl/tmp/stale-git-locks
rm -f  ~/Pobrane/chillinlodz.pl/tmp/eslint.log ~/Pobrane/chillinlodz.pl/tmp/eslint.exit
```

---

## 8. Co warto zrobić dalej (kolejność wg zwrotu z inwestycji)

1. **Cron rozgrzewający cache (15 min pracy, duży efekt).**
   W cPanel → Cron Jobs, co 4 minuty:
   ```
   */4 * * * * curl -s -o /dev/null https://chillinlodz.pl/apartamenty
   ```
   `getListings()` (te ~52 żądania) będzie wtedy praktycznie zawsze ciepłe
   i pierwsze wejście gościa nie będzie za to płacić.

2. **Rozdzielić czasy życia cache.** Dane apartamentów (`/listings/{id}`:
   nazwa, zdjęcia, udogodnienia) zmieniają się rzadko — spokojnie 30–60 min.
   Kalendarz musi zostać na 5 min. Dziś wszystko ma sztywne `revalidate: 300`
   w `hostifyGet`; wystarczy dodać parametr `revalidate` do tej funkcji.

3. **Monitoring zamiast `console.warn`.** Dziś ostrzeżenia lecą do logów
   Passengera, których nikt nie czyta. Minimalna wersja: licznik nieudanych
   zapytań Hostify + mail, gdy w ciągu godziny przekroczy próg.
   `src/lib/notifications` już istnieje.

4. **`error.tsx` dla `/apartamenty`.** Gdy `getListings()` padnie całkiem,
   dziś jest fallback do `src/data/apartments`. Warto pokazać gościowi
   jawny komunikat i przycisk „Spróbuj ponownie".

5. **Sprawdzić, czy Hostify ma zbiorczy endpoint kalendarza**
   (jeden request na wiele `listing_id`). Jeśli tak — zamiast 26 żądań
   byłoby jedno i cały ten problem znika u źródła. Do potwierdzenia
   w dokumentacji `us.hostify.com/docs`.

6. **Konsolidacja duplikatu.** `ApartmentsBrowser.tsx` i
   `ApartamentyClient.tsx` mają skopiowaną tę samą logikę filtrów
   (`matches`, `matchesPrice`, `sortApartments`, listy słów kluczowych).
   `ApartmentsBrowser` nie jest już nigdzie importowany — do usunięcia albo
   do wyciągnięcia wspólnej logiki do `src/lib/apartment-filters.ts`.
   Dziś zmiana filtra trzeba pamiętać, żeby zrobić w dwóch miejscach.

---

## 9. Weryfikacja wykonana przed oddaniem

| Sprawdzenie | Wynik |
|---|---|
| `npx tsc --noEmit` (Node 22, tsconfig projektu) | ✅ 0 błędów |
| `npm run lint` (`eslint . --max-warnings=0`, cały projekt) | ✅ exit 0, 0 komunikatów |
| Reprodukcja błędu na produkcji | ✅ potwierdzona pomiarem (13 → 25 → 25 kart) |
| Ścieżka rezerwacji nietknięta | ✅ `isAvailable` / `getGroupAvailability` bez zmian |
| `npm run build` | ⏳ **do wykonania przez Ciebie** (środowisko diagnostyczne nie ma dostępu do sieci, więc build sięgający Hostify nie przejdzie) |
