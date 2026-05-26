# Cockpit — multi-brand admin panel

Panel administracyjny dla **Chill In Łódź** + **Pietryna Apartments**.
Standalone Next.js app, hostowana na własnej subdomenie (np. `cockpit.chillinlodz.pl`).

## Co potrafi (MVP — etap 1)

- 🔐 Logowanie z hasłem + 2FA TOTP (Google Authenticator)
- 🔄 Multi-brand — przełącznik między markami w pasku górnym
- 👥 Pobranie wszystkich klientów z Hostify (po wszystkich rezerwacjach)
- 🧹 Deduplikacja po telefonie / emailu
- 📊 Statystyki: ilu klientów ma polską komórkę, email, oba, ilu wraca
- 📱 Walidacja polskich numerów (PL mobile vs zagranica vs stacjonarne)
- 💰 Kalkulator kosztów SMS (przy 0.10 zł / SMS)
- 📥 Eksport do CSV (z filtrem: wszyscy / SMS-owalni / z emailem / oba)

## Stack

- Next.js 15 (App Router)
- TypeScript
- Tailwind CSS 4
- SQLite (better-sqlite3) — audit log + przyszły SMS log
- bcryptjs — hasło admina
- jsonwebtoken — sesja w cookie
- otplib + qrcode — TOTP 2FA

## Setup pierwszy raz

### 1. Instalacja zależności

```bash
cd cockpit
npm install --include=dev
```

### 2. Konfiguracja `.env.local`

```bash
cp .env.local.example .env.local
nano .env.local
```

Wymagane:

```env
DB_PATH=/home/USER/cockpit-data/cockpit.db
AUTH_SECRET=$(openssl rand -base64 48)

# Wygenerujemy w kroku 3:
ADMIN_EMAIL=
ADMIN_PASSWORD_HASH=
ADMIN_TOTP_SECRET=

# Multi-brand:
BRAND_CHILLIN_NAME=Chill In Łódź
BRAND_CHILLIN_HOSTIFY_KEY=ieqgLb7Z6rC9CSs72Qs4GTLiYekIR51C
BRAND_CHILLIN_SITE_URL=https://chillinlodz.pl

BRAND_PIETRYNA_NAME=Pietryna Apartments
BRAND_PIETRYNA_HOSTIFY_KEY=API_KEY_PIETRYNY
BRAND_PIETRYNA_SITE_URL=https://pietrynaapartments.pl
```

Wygeneruj `AUTH_SECRET`:
```bash
openssl rand -base64 48
```

### 3. Setup admina (interaktywnie)

```bash
node scripts/admin-setup.mjs
```

Skrypt:
1. Zapyta o email (np. `daniel@chillinlodz.pl`)
2. Zapyta o hasło (min. 12 znaków, ukryte)
3. Wygeneruje TOTP secret + pokaże QR code w terminalu
4. Poprosi o zeskanowanie QR aplikacją Google Authenticator
5. Poprosi o wpisanie 6-cyfrowego kodu jako weryfikację
6. Wypisze 3 wartości do skopiowania do `.env.local`

Skopiuj te trzy linie do `.env.local`:

```env
ADMIN_EMAIL=daniel@chillinlodz.pl
ADMIN_PASSWORD_HASH='$2a$10$...'
ADMIN_TOTP_SECRET=ABCDEFG...
```

### 4. Inicjalizacja DB

```bash
mkdir -p ~/cockpit-data
node scripts/init-db.mjs
```

### 5. Build + start

```bash
npm run build
npm start
```

Lub w dev:

```bash
npm run dev
# → http://localhost:3001
```

## Deploy na vh.pl

### Subdomena

cPanel → Subdomains → Add `cockpit.chillinlodz.pl` →
Document Root: `/home/USER/cockpit/` (folder z tą aplikacją)

### Node.js App

cPanel → Setup Node.js App → Create Application:
- Node version: **24.14.1** (lub najnowszy stable)
- Application root: `/home/USER/cockpit`
- Application URL: `cockpit.chillinlodz.pl`
- Startup file: `server.js` (zostawiamy puste albo `server.js`)

Po stworzeniu cPanel pokaże komendę aktywacji virtualenv. Aktywuj i:

```bash
cd ~/cockpit
NODE_ENV=development npm install
node scripts/admin-setup.mjs
node scripts/init-db.mjs
npm run build
```

Restart aplikacji w cPanel.

### Uwaga o better-sqlite3

Tak jak przy chillinlodz.pl, prebuilt binary może nie istnieć dla
Node 24 — wtedy:

```bash
cd ~/cockpit/node_modules/better-sqlite3
npx node-gyp rebuild --release
```

(potrzebny Python3 + gcc — już są na vh.pl, sprawdziliśmy)

## Architektura

```
cockpit/
├── scripts/
│   ├── init-db.mjs          # Tabele audit_log, sms_log
│   └── admin-setup.mjs      # Generator credentialsi
├── src/
│   ├── app/
│   │   ├── login/           # Krok 1 — email + hasło
│   │   ├── 2fa/             # Krok 2 — TOTP code
│   │   ├── klienci/         # Główny dashboard
│   │   └── api/
│   │       ├── auth/        # login, verify-2fa, logout
│   │       └── customers/export/  # CSV eksport
│   ├── components/
│   │   ├── LoginForm.tsx
│   │   ├── TwoFactorForm.tsx
│   │   ├── DashboardHeader.tsx (brand switcher)
│   │   └── CustomerTable.tsx (tabela + filtry + szukaj + paginacja)
│   └── lib/
│       ├── auth.ts          # JWT cookies (pre_2fa + session)
│       ├── totp.ts          # TOTP weryfikacja
│       ├── brands.ts        # Multi-brand config z env
│       ├── hostify.ts       # API client (per brand)
│       ├── customers.ts     # Agregacja + dedupe + statystyki
│       └── phone.ts         # PL phone normalize + validate
```

## Bezpieczeństwo

- Cookie `admin_token` — HttpOnly, Secure (HTTPS), SameSite=Lax
- Sesja wygasa po 8h (regulowane w lib/auth.ts: `SESSION_MAX_AGE`)
- TOTP — kod 6 cyfr, ważny 30s ±30s drift
- Brute force — TODO etap 2: rate limit (np. 5 prób/15 min)
- robots.txt — `Disallow: /` (zero indexowania)

## Roadmap

**Etap 2 — wysyłka SMS**
- Integracja SMSAPI (Polska) lub Twilio
- Bulk send z rate limit (max 50 SMS/min)
- Tabela `sms_log` (już przygotowana w schemacie)
- Tracking delivered/failed
- Anti-double-send: nie wysyłamy ponownie do tego samego numeru w ramach kampanii

**Etap 3 — kampania marketingowa**
- Edytor szablonu SMS
- A/B test (2 warianty wiadomości)
- Statystyki konwersji (ilu zarejestrowało konto po SMS)
- Powiązanie z voucher_code w chillinlodz/pietryna DB

**Etap 4 — więcej dashboardu**
- Wykresy: rezerwacje miesięcznie
- Top apartamenty (wynajmowane najczęściej)
- Konwersja: gość → konto → ponowna rezerwacja
- ROI kampanii SMS
