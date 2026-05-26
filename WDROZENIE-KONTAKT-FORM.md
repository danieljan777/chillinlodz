# Wdrożenie formularza kontaktowego na vh.pl

> Czas wdrożenia: ~20–30 minut. Wymaga konfiguracji Resend (jednorazowo,
> dotyczy też przyszłych maili transakcyjnych — voucher / reset hasła).

---

## Co dostarcza ta paczka

Działający formularz na `https://chillinlodz.pl/kontakt`:

- Walidacja po stronie serwera (długość, format email, whitelist tematów).
- Mail wysyłany na `CONTACT_TO` (domyślnie `kontakt@chillinlodz.pl`).
- Temat maila: `[Kontakt – {temat}] {Imię Nazwisko}` — łatwy filtr w skrzynce.
- Reply-To = email gościa → admin klika „Odpowiedz" i pisze wprost do niego.
- Honeypot (ukryte pole `company`) — odsiewa proste boty.
- Rate-limit 5 wiadomości / 10 min per IP — chroni przed spamem.
- Stany formularza: loading, success, error z `aria-live` (dostępność).
- Anty-double-submit, licznik znaków, walidacja HTML5 + serwer.

## Co jest w paczce `kontakt-form.zip`

```
src/lib/email.ts                       (nadpisany — dodano sendContactEmail + replyTo w sendMail)
src/components/ContactForm.tsx         (nowy — client-side formularz)
src/app/kontakt/page.tsx               (nadpisany — renderuje ContactForm)
src/app/api/contact/route.ts           (nowy — POST endpoint z walidacją + rate-limit)
.env.local.example                     (nadpisany — dodano RESEND_API_KEY, EMAIL_FROM, CONTACT_TO)
```

Plik `.env.local` na vh.pl NIE jest nadpisywany — zmienne dodajesz ręcznie
w KROKU 1 poniżej.

---

## KROK 1 — Skonfiguruj Resend (jednorazowo, ~15 min)

> Jeśli masz już Resend skonfigurowany pod chillinlodz.pl (z voucher systemu),
> przejdź od razu do KROKU 2.

1. Wejdź na https://resend.com → załóż konto (free tier: 3 000 maili/mies., wystarczy).
2. **API Keys** → **Create API Key** → nazwa np. `chillinlodz-prod` →
   skopiuj klucz `re_...` w bezpieczne miejsce (pokazuje się tylko raz).
3. **Domains** → **Add Domain** → `chillinlodz.pl` → Resend wyświetli rekordy
   DNS (SPF, DKIM, opcjonalnie MX).
4. W panelu vh.pl (cPanel → **Domains** → **Zone Editor** dla
   `chillinlodz.pl`) dodaj wszystkie rekordy z Resend:
   - TXT (SPF) — np. `v=spf1 include:amazonses.com ~all`
   - TXT (DKIM) — z hostem typu `resend._domainkey`
   - (opcjonalnie MX) — tylko jeśli Resend pokaże; nie nadpisuj swoich istniejących MX!
5. Wróć do Resend → **Domains** → kliknij **Verify** przy `chillinlodz.pl`.
   Propagacja DNS może zająć od 5 minut do 1 godziny. Status musi być
   zielony (`Verified`).
6. **WAŻNE — adres `From`:** musi być w domenie `chillinlodz.pl`.
   Polecam `noreply@chillinlodz.pl` (NIE musisz tworzyć takiej skrzynki
   w cPanel — Resend wysyła z dowolnego adresu w zweryfikowanej domenie).
   Nie używaj `kontakt@` jako From — tam mają trafiać odpowiedzi, więc to
   adres odbiorcy.

## KROK 2 — Upewnij się, że `kontakt@chillinlodz.pl` istnieje i działa

> Bez tego maile dojdą do Resend, ale nie będziesz miał gdzie ich odczytać.

W cPanel vh.pl → **Email** → **Email Accounts**:

1. Sprawdź, czy `kontakt@chillinlodz.pl` jest na liście jako skrzynka pocztowa
   ALBO alias przekierowujący gdzieś indziej (np. na `danieljan1983@gmail.com`).
2. Jeśli nie ma — utwórz **Email Account** (`kontakt`, hasło, quota wg uznania)
   lub **Forwarder** (przekierowanie na adres, który czytasz na co dzień).
3. Wyślij sobie testowego maila ręcznie z innej skrzynki, żeby potwierdzić
   że trafia → to wyeliminuje problemy DNS-owe MX zanim podepniemy formularz.

## KROK 3 — Wgraj paczkę `kontakt-form.zip` na vh.pl

Wariant A — przez **File Manager** (cPanel):

1. cPanel → **Files** → **File Manager** → przejdź do `~/chillinlodz/` (czyli
   katalogu aplikacji, tego samego co w `WDROZENIE-VH-PL.md`).
2. Kliknij **Upload** → wybierz `kontakt-form.zip` → poczekaj na 100%.
3. Wróć do `~/chillinlodz/`, kliknij prawym na zip → **Extract** → potwierdź
   nadpisywanie (5 plików).
4. Po rozpakowaniu usuń `kontakt-form.zip` (już niepotrzebny).

Wariant B — przez SSH:

```bash
ssh USER@vh15563.vh.net.pl
cd ~/chillinlodz
# (wgraj wcześniej zip przez scp lub File Manager, potem:)
unzip -o kontakt-form.zip
rm kontakt-form.zip
```

Sprawdź, że pliki na miejscu:

```bash
ls -l ~/chillinlodz/src/lib/email.ts \
      ~/chillinlodz/src/components/ContactForm.tsx \
      ~/chillinlodz/src/app/kontakt/page.tsx \
      ~/chillinlodz/src/app/api/contact/route.ts
```

## KROK 4 — Dodaj zmienne środowiskowe do `.env.local`

W File Manager otwórz `~/chillinlodz/.env.local` → **Edit** lub przez SSH:

```bash
nano ~/chillinlodz/.env.local
```

Dopisz na końcu (pamiętaj o znaku `<` i `>` wokół adresu z nazwą):

```env
# ─── Resend (transactional email) ─────────────
RESEND_API_KEY=re_XXXXXXXXXXXXXXXXXXXXXXXXXX
EMAIL_FROM=Chill In Łódź <noreply@chillinlodz.pl>

# ─── Formularz kontaktowy ─────────────────────
CONTACT_TO=kontakt@chillinlodz.pl
```

Podmień:
- `re_XXX...` → klucz z KROKU 1 punkt 2.
- `noreply@chillinlodz.pl` → adres w zweryfikowanej domenie (NIE musi
  istnieć jako skrzynka, ale domena MUSI być zweryfikowana w Resend).
- `kontakt@chillinlodz.pl` → adres, na który chcesz dostawać formularze.

Zapisz: `Ctrl+O` → Enter → `Ctrl+X`.

## KROK 5 — Rebuild + restart aplikacji

W cPanel → **Terminal** (sekcja **Advanced**) wklej:

```bash
source /home/USER/nodevenv/chillinlodz/20/bin/activate \
  && cd ~/chillinlodz \
  && unset NODE_ENV \
  && npm run build
```

> Podmień `USER` na swój login cPanel. Jeśli wybrałeś wersję Node 24 (Cockpit),
> podmień `20` na `24`.

Build potrwa 2–5 minut. Powinieneś zobaczyć w tabelce tras m.in.:
- `λ /kontakt` (renderowane SSR z client component)
- `ƒ /api/contact` (Route Handler)

Brak ostrzeżeń ESLint przy `app/api/contact/route.ts` ani `kontakt/page.tsx`.

Następnie:

cPanel → **Setup Node.js App** → **Restart** przy aplikacji `chillinlodz`.

## KROK 6 — Test ręczny (smoke test)

### 6.1. Happy path

1. Otwórz `https://chillinlodz.pl/kontakt` w przeglądarce.
2. Wypełnij:
   - Imię i nazwisko: `Test Wdrożenia`
   - Email: **twój prawdziwy email** (sprawdzisz Reply-To)
   - Temat: `Rezerwacja`
   - Wiadomość: dowolny tekst min. 10 znaków
3. Kliknij **Wyślij wiadomość**.

**Powinno się stać:**
- Przycisk zmienia się na „Wysyłanie…" ze spinerem.
- Po ~1–2 s pojawia się zielony baner: *„Dziękujemy — Twoja wiadomość została wysłana…"*.
- Pola formularza się czyszczą.

**W skrzynce `kontakt@chillinlodz.pl`:**
- Mail z tematem: `[Kontakt – Rezerwacja] Test Wdrożenia`
- Nadawca: `Chill In Łódź <noreply@chillinlodz.pl>` (lub cokolwiek ustawiłeś w `EMAIL_FROM`).
- W kliencie pocztowym **Odpowiedz** kieruje na **Twój** email (Reply-To), NIE na noreply.
- W stopce maila widać: IP nadawcy + User-Agent (audyt).

### 6.2. Walidacja (negatywny test)

1. Spróbuj wysłać z pustym imieniem → przeglądarka zablokuje (HTML5 `required`).
2. Wyłącz JavaScript w przeglądarce, spróbuj wysłać POST przez `curl`:
   ```bash
   curl -X POST https://chillinlodz.pl/api/contact \
     -H "Content-Type: application/json" \
     -d '{"name":"x","email":"zly","subject":"Inny","message":"krótkie"}'
   ```
   Każde z tych pól osobno → odpowiedź 400 z polskim komunikatem.

### 6.3. Rate limit

1. Wyślij 5 wiadomości pod rząd z tego samego IP.
2. 6. próba w tym samym oknie 10 min → 429 + komunikat *„Wysłano zbyt wiele wiadomości…"*.

### 6.4. Honeypot

1. W DevTools znajdź ukryte pole `<input name="company">` (jest poza ekranem, `left: -10000px`).
2. Wpisz tam cokolwiek przez konsolę:
   ```js
   document.querySelector('input[name="company"]').value = 'spambot';
   ```
3. Wyślij formularz.
4. **Po stronie klienta:** widzisz zielony „sukces" (udajemy, że poszło).
5. **Skrzynka:** NIE dostaje maila.
6. **Logi Passengera:** linia `[contact] honeypot tripped, ip=..., dropping silently`.

### 6.5. Brak `RESEND_API_KEY` — fallback (debug, opcjonalnie)

Jeśli chcesz przetestować bez wysyłki: zakomentuj `RESEND_API_KEY=` w
`.env.local`, zrestartuj aplikację. Formularz wciąż zwróci 200, a w logach
pojawi się:

```
[email] RESEND_API_KEY missing — would have sent: [Kontakt – ...] → kontakt@chillinlodz.pl
[contact] sent: subject="..." from="..." ip=...
```

Nie zostawiaj tego w produkcji — to tylko do testu kanału, gdy DNS Resend
jeszcze propaguje.

## KROK 7 — Co sprawdzić w logach

cPanel → **File Manager** → `~/chillinlodz.log` (lub jak nazwałeś log
Passengera w „Setup Node.js App"). Ostatnie wpisy:

| Symptom | Linia w logu | Znaczenie |
|---|---|---|
| Sukces | `[contact] sent: subject="..." from="..." ip=...` | Mail oddany do Resend |
| Resend padł | `[email] Resend 4xx: ...` lub `[email] Resend 5xx: ...` | Sprawdź klucz, sprawdź czy domena verified |
| Brak klucza | `[email] RESEND_API_KEY missing — would have sent: ...` | Dodaj klucz do `.env.local` i restart |
| Bot | `[contact] honeypot tripped, ip=...` | Ignorowane — działa zgodnie z planem |
| Spam | `429` w odpowiedzi HTTP | Ktoś próbuje >5/10 min — działa zgodnie z planem |

## Troubleshooting

### "Email nie dochodzi, a sukces na stronie się pokazuje"

1. Sprawdź log Passengera — czy jest `[contact] sent` czy `[email] RESEND ...`?
2. Resend → **Logs** → sprawdź, czy mail został wysłany. Jeśli tak,
   ale nie dotarł — sprawdź folder Spam w `kontakt@chillinlodz.pl`.
3. Sprawdź, czy domena ma status **Verified** w Resend → Domains.
4. Sprawdź MX dla `chillinlodz.pl` (`dig MX chillinlodz.pl`) — czy
   wskazuje na serwer vh.pl, na którym jest skrzynka `kontakt@`.

### "Resend zwraca 403 / 422"

- 403 → niepoprawny `RESEND_API_KEY`. Wygeneruj nowy.
- 422 → najczęściej `EMAIL_FROM` używa domeny niezweryfikowanej. Sprawdź
  Resend → Domains.

### "Po wysłaniu strona pokazuje 'Wystąpił błąd serwera'"

Sprawdź log Passengera (`~/chillinlodz.log`) — pełen stack trace będzie tam.
Najczęściej przyczyna: brak `RESEND_API_KEY` + zła konfiguracja DNS.

### "Build padł z błędem TypeScript"

Sprawdź, czy w `~/chillinlodz/src/lib/email.ts` jest na końcu funkcja
`sendContactEmail` (linia ~1100+). Jeśli nie — paczka rozpakowała się
do złego folderu. Powtórz KROK 3.

---

## Co dalej (opcjonalne)

- **reCAPTCHA / Cloudflare Turnstile** — gdy honeypot zacznie przepuszczać
  bardziej zaawansowane boty (zwykle po kilku tygodniach indeksowania
  formularza). Dorabia się to do `/api/contact` w 30 minut.
- **Webhook do Slacka** — kopia każdego zgłoszenia w Slack/Discord, żeby
  reagować szybciej niż przez mail.
- **Auto-reply do gościa** — drugi mail z `sendMail()` na adres nadawcy,
  potwierdzający przyjęcie zgłoszenia (analogicznie do
  `sendBookingConfirmationEmail`).
- **Zapis do bazy SQLite** — odbywa się przez kolejny endpoint, na bazie
  istniejącej infrastruktury z voucher systemu (`src/lib/db.ts`).

Daj znać, którą z tych ścieżek chcesz pociągnąć — wszystkie są ~30–60 min
roboty.
