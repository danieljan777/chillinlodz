# Wdrożenie chillinlodz.pl na vh.pl (cPanel + Node.js Selector)

> Krok po kroku. Każdy etap zajmuje ~2-5 minut. Cały deployment ~30 min.

---

## Co będziesz potrzebował

- Login do panelu cPanel vh.pl (już masz — `vh15563.vh.net.pl:2083`)
- Klucz API z Hostify (już masz)
- Plik `chillinlodz-deploy.zip` (już przygotowany w folderze projektu)
- Domena `chillinlodz.pl` skierowana na serwery vh.pl (sprawdzimy)

---

## KROK 1 — Wpisz klucz Hostify do `.env.local`

Zanim wgrasz plik na serwer, otwórz lokalnie plik **`.env.local`** w folderze projektu (zwykłym edytorem tekstu — Notatnik, VS Code, cokolwiek) i podmień linijkę:

```
HOSTIFY_API_KEY=WSTAW_TUTAJ_SWOJ_KLUCZ_API
```

…na faktyczny klucz, np.:

```
HOSTIFY_API_KEY=hk_live_xxxxxxxxxxxxxxxxxxxxxxxx
```

Zapisz. **Po tej zmianie wygeneruj zip ponownie** (albo daj znać, to przygotuję świeży).

> Alternatywa: możesz wpisać klucz dopiero na serwerze (po wgraniu) — pokażę jak w Kroku 5b.

---

## KROK 2 — Sprawdź, czy domena chillinlodz.pl jest podpięta do vh.pl

W cPanel:
1. Wejdź w **Domains** → **Domains** (lub **Aliases / Addon Domains**).
2. Sprawdź, czy `chillinlodz.pl` jest na liście jako **Main Domain** lub **Addon Domain**.

Jeśli **nie ma** — najpierw dodaj jako Addon Domain:
- Domain: `chillinlodz.pl`
- Document Root: zostaw domyślne (cPanel zaproponuje `chillinlodz.pl` lub `public_html/chillinlodz.pl`)

Jeśli domena jest zarejestrowana u **innego rejestratora** niż vh.pl, musisz w panelu rejestratora ustawić serwery DNS vh.pl (zwykle `dns1.vh.pl`, `dns2.vh.pl` — ale potwierdź w mailu od vh.pl). Propagacja DNS trwa do 24h.

---

## KROK 3 — Wgraj `chillinlodz-deploy.zip` na serwer

W cPanel:
1. Wejdź w **Files** → **File Manager**.
2. Przejdź do katalogu domowego (zwykle `/home/USER/`).
3. Stwórz nowy folder o nazwie **`chillinlodz`** (przycisk **+ Folder** w lewym górnym rogu).
4. Wejdź do `chillinlodz/`.
5. Kliknij **Upload** (góra okna) → wybierz `chillinlodz-deploy.zip` → poczekaj na 100%.
6. Wróć do `chillinlodz/`, kliknij prawym na zip → **Extract** → potwierdź.
7. Po rozpakowaniu możesz usunąć `chillinlodz-deploy.zip`.

Powinieneś teraz mieć w `~/chillinlodz/` pliki: `package.json`, `server.js`, `next.config.ts`, foldery `src/`, `public/`, plik `.env.local` itd.

---

## KROK 4 — Skonfiguruj aplikację Node.js w cPanel

1. W cPanel wpisz w wyszukiwarce: **Setup Node.js App** (albo wejdź w sekcję **Software** → **Setup Node.js App**).
2. Kliknij **+ CREATE APPLICATION**.
3. Wypełnij:
   - **Node.js version:** najnowsza dostępna **20.x** (wymagane min. 18.17)
   - **Application mode:** `Production`
   - **Application root:** `chillinlodz` (sam katalog, bez `/home/USER/`)
   - **Application URL:** wybierz z listy `chillinlodz.pl` (jeśli domena podpięta — Krok 2)
   - **Application startup file:** `server.js`
   - **Passenger log file:** zostaw domyślne (np. `chillinlodz.log`)
4. Kliknij **CREATE**.

Aplikacja zostanie utworzona, ale **jeszcze nie działa** — nie ma zainstalowanych zależności.

---

## KROK 5 — Zainstaluj zależności i zbuduj projekt

### 5a. Instalacja pakietów (przez panel)

Na ekranie aplikacji (gdzie pokazuje się jej status) kliknij przycisk **Run NPM Install**.

To potrwa **3-8 minut** — panel zainstaluje Next.js, React, Tailwind i wszystkie zależności (~300 MB w `node_modules/`). Pojawi się komunikat „NPM install completed successfully".

### 5b. (Opcjonalnie) Wpisz klucz Hostify, jeśli pominąłeś Krok 1

W File Manager otwórz `~/chillinlodz/.env.local`, kliknij prawym → **Edit** → podmień placeholder na klucz → **Save Changes**.

### 5c. Build produkcyjny (przez Terminal cPanel)

W cPanel wpisz w wyszukiwarce: **Terminal** (jest w sekcji **Advanced**). Otwórz terminal i wklej:

```bash
source /home/USER/nodevenv/chillinlodz/20/bin/activate && cd ~/chillinlodz && npm run build
```

> Podmień `USER` na swój login w cPanel. Jeśli wybrałeś inną wersję Node niż 20, podmień `20` na właściwą.
> Komenda `source ... activate` aktywuje wirtualne środowisko Node które utworzył panel — bez tego `npm` może nie znaleźć właściwego node.

Build potrwa **2-5 minut**. Powinieneś zobaczyć tabelkę z trasami (`/`, `/apartamenty`, `/kontakt`, `/o-nas`) i komunikat „✓ Compiled successfully".

> ❗ Jeśli build padnie z powodu braku RAM (np. „JavaScript heap out of memory"), spróbuj:
> ```bash
> NODE_OPTIONS="--max-old-space-size=1024" npm run build
> ```

### 5d. Restart aplikacji

Wróć do **Setup Node.js App** → kliknij **RESTART** przy aplikacji `chillinlodz`.

---

## KROK 6 — Otwórz stronę

Wejdź w przeglądarce na **https://chillinlodz.pl** — powinna się załadować strona główna.

Jeśli zobaczysz błąd:
- **„Phusion Passenger error"** lub stack trace JS → otwórz log: w File Manager `~/chillinlodz.log` (ostatnie linie pokażą problem)
- **„502 Bad Gateway"** → poczekaj 30s i odśwież (Passenger jeszcze startuje), albo zrestartuj jeszcze raz aplikację
- **Strona z kafelkami vh.pl / Apache** → domena nie jest jeszcze podpięta do aplikacji Node (wróć do Kroku 4 i sprawdź pole **Application URL**)

---

## KROK 7 — SSL (HTTPS)

vh.pl zwykle automatycznie wystawia certyfikat **Let's Encrypt** dla podpiętych domen. Sprawdź:
1. cPanel → **Security** → **SSL/TLS Status**
2. Znajdź `chillinlodz.pl` na liście — powinien mieć ✅ AutoSSL.
3. Jeśli nie ma — zaznacz checkbox i kliknij **Run AutoSSL**.

Po wystawieniu (zwykle ~5 min) `https://chillinlodz.pl` zacznie działać. W razie potrzeby wymuś HTTPS przez przekierowanie:
- cPanel → **Domains** → **Domains** → przy `chillinlodz.pl` przełącz **Force HTTPS Redirect**.

---

## Aktualizacje w przyszłości

Kiedy wprowadzisz zmiany w kodzie (np. dodasz zdjęcia, zmienisz tekst):

**Wariant A — przez File Manager** (dla pojedynczych plików):
1. Edytujesz plik bezpośrednio przez File Manager.
2. cPanel → **Setup Node.js App** → **RESTART**.

**Wariant B — przez GitHub** (zalecane dla większych zmian):
- Wypchnij zmiany na GitHub.
- W cPanel → **Git Version Control** → wybierz repo → **Update from Remote** → **Deploy HEAD Commit**.
- Setup Node.js App → **RESTART**.

(Konfigurację Git zostawiam na osobny krok — daj znać, jeśli chcesz to teraz zrobić.)

---

## Co jeszcze trzeba zrobić **przed** publicznym ogłoszeniem strony

Z `INSTRUKCJA.md` (priorytet 1):
- [ ] Dodać prawdziwe zdjęcia apartamentów do `public/images/apartments/`
- [ ] Dodać zdjęcie hero do `public/images/hero.jpg` (1920×1080+)
- [ ] Wpisać prawdziwy numer telefonu (Header, Footer, Kontakt)
- [ ] Wpisać NIP firmy w Footer
- [ ] Podmienić logo na SVG (`public/images/logo.svg`)
- [ ] Zaktualizować dane apartamentów w `src/data/apartments.ts` (lub upewnić się, że Hostify zwraca poprawne dane)
- [ ] Wpisać linki Instagram/Facebook w Footer

Większość z tych rzeczy mogę pomóc Ci wprowadzić — wystarczy, że dasz mi materiały (zdjęcia, numer telefonu, NIP, linki social).
