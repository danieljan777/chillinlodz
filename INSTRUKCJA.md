# Chill In Łódź — Instrukcja uruchomienia

## 1. Wymagania

- **Node.js** 18.17+ (zalecany 20 LTS) — https://nodejs.org/
- **npm** 9+ (instaluje się z Node.js)
- **Git** (opcjonalnie, do wersjonowania)

## 2. Instalacja

Otwórz terminal w folderze projektu (`chillinlodz.pl`) i uruchom:

```bash
npm install
```

To zainstaluje Next.js, React, Tailwind CSS i wszystkie zależności.

## 3. Konfiguracja Hostify

Skopiuj plik z przykładowymi zmiennymi środowiskowymi:

```bash
cp .env.local.example .env.local
```

Edytuj `.env.local` i uzupełnij:

```env
HOSTIFY_API_URL=https://go.hostify.pl/api
HOSTIFY_API_KEY=twój_klucz_api
```

Klucz API znajdziesz w panelu Hostify:
**go.hostify.pl → Ustawienia → API → Wygeneruj klucz API**

Dopóki klucz nie jest skonfigurowany, strona używa przykładowych danych z `src/data/apartments.ts`.

## 4. Uruchomienie (tryb deweloperski)

```bash
npm run dev
```

Strona będzie dostępna pod: **http://localhost:3000**

## 5. Build produkcyjny

```bash
npm run build
npm start
```

## 6. Deployment na serwer

### Opcja A: Vercel (najprostsza)

1. Wrzuć kod na GitHub
2. Połącz repo z https://vercel.com
3. Vercel automatycznie zbuduje i wdroży stronę
4. Podepnij domenę `chillinlodz.pl` w ustawieniach Vercel

### Opcja B: Twój serwer (Node.js + Nginx)

1. Na serwerze zainstaluj Node.js 20 LTS
2. Sklonuj projekt i zainstaluj zależności:
   ```bash
   npm install
   npm run build
   ```
3. Uruchom z PM2:
   ```bash
   npm install -g pm2
   pm2 start npm --name "chillinlodz" -- start
   pm2 save
   pm2 startup
   ```
4. Skonfiguruj Nginx jako reverse proxy:
   ```nginx
   server {
       listen 80;
       server_name chillinlodz.pl www.chillinlodz.pl;

       location / {
           proxy_pass http://127.0.0.1:3000;
           proxy_http_version 1.1;
           proxy_set_header Upgrade $http_upgrade;
           proxy_set_header Connection 'upgrade';
           proxy_set_header Host $host;
           proxy_set_header X-Real-IP $remote_addr;
           proxy_cache_bypass $http_upgrade;
       }
   }
   ```
5. Dodaj SSL z Let's Encrypt:
   ```bash
   sudo certbot --nginx -d chillinlodz.pl -d www.chillinlodz.pl
   ```

### Opcja C: Twój serwer (Laragon / Apache)

Jeśli używasz Laragon, możesz skorzystać z opcji B (PM2 + Nginx) równolegle — Laragon może obsługiwać inne projekty PHP, a Next.js będzie działał jako osobny proces na porcie 3000.

## 7. Co trzeba jeszcze zrobić

### Priorytet 1 — Przed uruchomieniem:
- [ ] Uzupełnij klucz API Hostify w `.env.local`
- [ ] Dodaj prawdziwe zdjęcia apartamentów do `public/images/apartments/`
- [ ] Dodaj zdjęcie hero do `public/images/hero.jpg` (1920x1080 min.)
- [ ] Uzupełnij numer telefonu w Header, Footer i na stronie Kontakt
- [ ] Uzupełnij NIP firmy w Footer
- [ ] Dodaj logo w wersji SVG (lepsze skalowanie) — `public/images/logo.svg`
- [ ] Zaktualizuj dane apartamentów w `src/data/apartments.ts` (lub podłącz API Hostify)
- [ ] Ustaw prawdziwe linki social media (Instagram, Facebook) w Footer

### Priorytet 2 — Integracja Hostify:
- [ ] Podłącz Hostify API — odkomentuj wywołania w `src/lib/hostify.ts`
- [ ] Dostosuj mapowanie pól API do interfejsu `Listing`
- [ ] Skonfiguruj booking URL-e dla każdego apartamentu
- [ ] Przetestuj kalendarz dostępności i ceny

### Priorytet 3 — Rozbudowa:
- [ ] Dodaj Google Maps API key i zintegruj mapy
- [ ] Dodaj Google Analytics / Tag Manager
- [ ] Stwórz stronę polityki prywatności i regulaminu
- [ ] Dodaj sekcję blogową (SEO content marketing)
- [ ] Dodaj obsługę formularza kontaktowego (API Route + email)
- [ ] Dodaj wersję angielską (i18n)
- [ ] Dodaj favicon i PWA manifest
- [ ] Zintegruj Google Search Console po wdrożeniu

## 8. Struktura projektu

```
chillinlodz.pl/
├── public/
│   └── images/           ← zdjęcia, logo, hero
├── src/
│   ├── app/
│   │   ├── layout.tsx    ← główny layout + SEO globalne
│   │   ├── page.tsx      ← strona główna
│   │   ├── globals.css   ← design system + Tailwind
│   │   ├── sitemap.ts    ← automatyczny sitemap.xml
│   │   ├── robots.ts     ← robots.txt
│   │   ├── not-found.tsx ← strona 404
│   │   ├── apartamenty/
│   │   │   ├── page.tsx  ← lista apartamentów
│   │   │   └── [slug]/
│   │   │       └── page.tsx ← szczegóły apartamentu
│   │   ├── kontakt/
│   │   │   └── page.tsx
│   │   └── o-nas/
│   │       └── page.tsx
│   ├── components/
│   │   ├── Header.tsx
│   │   ├── Footer.tsx
│   │   ├── SearchBar.tsx
│   │   ├── ApartmentCard.tsx
│   │   └── BookingWidget.tsx
│   ├── data/
│   │   └── apartments.ts ← dane lokalne (fallback)
│   └── lib/
│       └── hostify.ts    ← moduł integracji z Hostify API
├── package.json
├── tsconfig.json
├── next.config.ts
├── postcss.config.mjs
├── .env.local.example
└── .gitignore
```
