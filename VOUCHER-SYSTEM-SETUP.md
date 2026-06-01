# System voucherów / kont klienta — instrukcja wdrożenia

Pierwsze wdrożenie wymaga kilku kroków po stronie hostingu. Czasoprzecięcie ~30 min.

## Co jest w paczce

- `scripts/init-db.mjs` — skrypt inicjalizujący tabele SQLite
- `src/lib/db.ts` — singleton połączenia DB
- `src/lib/auth.ts` — sesje przez JWT cookie + bcrypt
- `src/lib/voucher.ts` — generowanie i walidacja voucherów
- `src/lib/email.ts` — Resend (welcome email)
- `src/app/api/auth/{register,login,logout}/route.ts` — auth endpoints
- `src/app/api/voucher/validate/route.ts` — walidacja vouchera
- `src/app/{login,rejestracja}/page.tsx` — strony auth
- `src/app/konto/{page,vouchers/page,rezerwacje/page}.tsx` — panel klienta
- `src/components/{AuthForms,UserMenu}.tsx` — formularze + dropdown
- Modyfikacje: `Header`, `CheckoutForm`, `create-checkout-session`, `webhook-stripe`, `layout`, `robots`, `package.json`, `/rezerwacja/[slug]/page.tsx`

## Krok 1 — zmienne środowiskowe (.env.local)

Dodaj na końcu istniejącego `.env.local` na vh.pl:

```bash
# ── Voucher system ──────────────────────────────────────────────────

# Ścieżka do pliku SQLite (POZA katalogiem public_html — bezpieczeństwo)
DB_PATH=/home/USER/data/chillinlodz.db

# Sekret do podpisu JWT — wygeneruj losowy 48+ znaków
# Komenda: openssl rand -base64 48
AUTH_SECRET=WSTAW_TUTAJ_DLUGI_LOSOWY_CIAG_MIN_32_ZNAKI_BO_INACZEJ_NIE_DZIALA

# ── Resend (email transakcyjny) ─────────────────────────────────────

# Klucz z resend.com → API Keys → Create API Key
RESEND_API_KEY=re_XXXXXXXXXX

# Adres "From" — domena MUSI być zweryfikowana w Resend!
EMAIL_FROM=Chill In Łódź <noreply@chillinlodz.pl>
```

**Wygeneruj AUTH_SECRET:**
```bash
openssl rand -base64 48
```
Skopiuj wynik do `AUTH_SECRET=`.

**Konfiguracja Resend (jednorazowo, ~10 min):**
1. Wejdź na resend.com, załóż konto (free)
2. Settings → API Keys → Create API Key → skopiuj `re_…` do `RESEND_API_KEY`
3. Settings → Domains → Add Domain → `chillinlodz.pl`
4. Skopiuj rekordy DNS (SPF, DKIM, MX) i wstaw w panelu DNS vh.pl
5. Wróć do Resend → kliknij **Verify** przy domenie
6. Po zielonym statusie domena działa
7. Ustaw `EMAIL_FROM=Chill In Łódź <noreply@chillinlodz.pl>`

**Co jeśli nie zdążysz skonfigurować Resend?**
Bez `RESEND_API_KEY` system nadal działa — welcome email po prostu loguje się do konsoli zamiast wysyłać. Klient widzi voucher w panelu `/konto/vouchers` od razu po rejestracji.

## Krok 2 — utworzenie folderu na bazę

```bash
ssh USER@vh.pl
mkdir -p /home/USER/data
chmod 700 /home/USER/data
```

`USER` to nazwa konta cPanel. Folder MUSI być POZA `public_html` żeby nikt nie mógł pobrać `chillinlodz.db` przez przeglądarkę.

## Krok 3 — wgranie paczki + npm install

1. Wgraj `voucher-system-mvp.zip` na vh.pl, wypakuj w katalogu projektu (nadpisuje 7 plików, dodaje 17 nowych)
2. Połącz się przez SSH:
   ```bash
   ssh USER@vh.pl
   cd public_html  # albo gdzie masz projekt
   npm install
   ```
3. **better-sqlite3** to natywny moduł — npm pobiera prebuilt binary dla Twojej wersji Node.
   Jeśli failuje (`gyp ERR!`), spróbuj:
   ```bash
   npm install --build-from-source=false
   ```
   Lub poproś vh.pl o włączenie build-essential w CloudLinux Node.js Selector.

## Krok 4 — inicjalizacja bazy

```bash
cd public_html
DB_PATH=/home/USER/data/chillinlodz.db node scripts/init-db.mjs
```

Wynik:
```
[init-db] Created directory: /home/USER/data
[init-db] Opening database at: /home/USER/data/chillinlodz.db
[init-db] Schema verified. Tables:
  - users
  - vouchers
[init-db] Current state: 0 users, 0 vouchers
[init-db] Done.
```

Plik `chillinlodz.db` jest teraz utworzony. Skrypt jest idempotentny — przy ponownym uruchomieniu nic nie zniszczy.

## Krok 5 — build + restart

```bash
npm run build
```

Restart Phusion Passenger (Application Manager w cPanel → Restart).

## Krok 6 — testowanie

1. Wejdź na `https://chillinlodz.pl/`
2. W headerze powinien pojawić się przycisk **"Załóż konto -5%"** (po prawej, obok "Rezerwuj")
3. Klik → `/rejestracja` → wypełnij formularz → "Zarejestruj się i odbierz -5%"
4. Powinieneś być przekierowany na `/konto?welcome=1` z zielonym banerem
5. Kliknij "Moje vouchery" → zobaczysz aktywny `WELCOME-XXXXXX` na -5%
6. Sprawdź email — jeśli Resend skonfigurowany, dostaniesz mail z kodem

7. **Test pełnego flow rezerwacji z voucherem:**
   - Wybierz dowolny apartament → daty → wejdź na checkout
   - Sekcja "Voucher / kod rabatowy" powinna być WIDOCZNA i kod prefilowany
   - Klik "Zastosuj" → cena spada o 5%
   - Podsumowanie po prawej pokazuje linię "Voucher (-5%) -X PLN"
   - Klik "Przejdź do płatności" → karta `4242 4242 4242 4242` → success
   - Sprawdź `/konto/vouchers` — voucher powinien być teraz w sekcji "Wykorzystane"

## Krok 7 — sprawdź ochronę przed botami BCom

Otwórz w przeglądarce w trybie incognito (BEZ logowania):

```
https://chillinlodz.pl/rezerwacja/<dowolny-slug>?checkin=2026-08-01&checkout=2026-08-04&guests=2
```

W HTML strony NIE powinno być słowa "voucher" ani "rabat" ani "5%". Sekcja "Voucher / kod rabatowy" jest renderowana tylko gdy `currentUser !== null`. Boty BCom skanujące stronę zobaczą wyłącznie pełną cenę.

Sprawdź też `https://chillinlodz.pl/robots.txt` — powinno zawierać:
```
Disallow: /api/
Disallow: /konto/
Disallow: /login
Disallow: /rezerwacja/
```

## Backup bazy danych

```bash
# Codzienny backup (ustaw cron w cPanel)
cp /home/USER/data/chillinlodz.db /home/USER/backups/chillinlodz_$(date +%Y%m%d).db
```

Lub jednorazowo do pobrania na lokalny komputer:
```bash
scp USER@vh.pl:/home/USER/data/chillinlodz.db ~/Pobrane/chillinlodz_backup.db
```

Plik DB można otworzyć w **DB Browser for SQLite** (free, darmowy) — zobaczysz tabele, możesz ręcznie edytować rekordy.

## Troubleshooting

### "AUTH_SECRET missing or too short"
Sprawdź czy w `.env.local` jest `AUTH_SECRET=…` z minimum 32 znakami. Po dodaniu zmiennej: `npm run build` + restart.

### "better-sqlite3 binding not found"
```bash
cd public_html
rm -rf node_modules/better-sqlite3
npm install better-sqlite3 --build-from-source
```

### "EACCES: permission denied" przy zapisie do DB
```bash
chown -R USER:USER /home/USER/data
chmod 755 /home/USER/data
chmod 644 /home/USER/data/chillinlodz.db
```

### "RESEND_API_KEY missing"
Welcome email nie zostanie wysłany, ale rejestracja przejdzie — voucher będzie widoczny w panelu klienta. Skonfiguruj Resend gdy będziesz miał czas.

### Email nie dochodzi
1. Sprawdź folder spam
2. W Resend → Logs → zobacz czy mail został wysłany i odebrany
3. Sprawdź czy domena ma zielony status w Resend → Domains
4. Sprawdź `EMAIL_FROM` — domena musi być TA SAMA co w Resend Domains

### Voucher zastosowany się nie zapisuje jako "used"
W TEST MODE Stripe (sk_test_...) webhook od razu marka jako used.
Sprawdź logi Passengera: `[stripe-webhook] voucher WELCOME-XXX marked as used`.
Jeśli brakuje — sprawdź czy webhook w Stripe Dashboard (Developers → Webhooks) jest aktywny i `STRIPE_WEBHOOK_SECRET` w `.env.local` pasuje.

## Architektura — co i jak działa

**Niezalogowany gość** widzi:
- Pełne ceny wszędzie
- Header: "Zaloguj" + "Załóż konto -5%"
- Checkout: BEZ sekcji voucher (HTML SSR jej nie zawiera)

**Zalogowany klient** widzi dodatkowo:
- Header: avatar + dropdown "Moje konto / Rezerwacje / Vouchery / Wyloguj"
- Checkout: sekcja "Voucher / kod rabatowy" z prefillowanym kodem
- Po kliknięciu "Zastosuj" — server-side validate → cena spada → metadata zapisana w Stripe

**Bezpieczeństwo:**
- JWT w HttpOnly cookie (niedostępny z JS)
- Walidacja vouchera ZAWSZE server-side, w `create-checkout-session`
- Voucher przypisany do user_id — nie da się użyć cudzego kodu nawet po podsłuchaniu
- Po `payment_intent.succeeded` voucher idzie w `status='used'` — nie da się go użyć ponownie

**Multi-brand isolation:**
- DB per brand (osobny plik `chillinlodz.db` vs `pietrynaapartments.db`)
- Vouchery z chillin nie działają na pietrynie (różne bazy + różne sesje)

## Następne etapy

Po stabilizacji MVP rozważ:
- Hostify integracja w `/konto/rezerwacje` (pull rezerwacji po emailu)
- Edycja profilu (`/konto/dane`)
- Reset hasła (forgot password flow)
- Email weryfikacja (klik link → email_verified=1)
- Lojalność tier-y (5% → 10% po 3 pobytach)
- Email "Twój voucher wygasa za 7 dni"
- Voucher polecający (referral)
