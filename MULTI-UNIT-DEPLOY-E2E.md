# Multi-Unit (Diasfera + Pietryna) — Deploy + E2E

**Stan:** feature kompletny za flagą `MULTI_UNIT_ENABLED=true` (`src/lib/multi-unit.ts`).
`tsc` + ESLint czyste. Ścieżka pojedynczych apartamentów **bez zmian**.

## Co wchodzi po deployu
- **Lista / mapa / wyszukiwarka:** tylko **leaderzy** grup — Diasfera **205D3 = `700069029`**, Pietryna **P103A = `700052613`**. Ukryte: jednostki Diasfery (`700069031`, `700069034`) + 4 „offline" studia (`700069025/027/036/038`) + Pietryna P103B (`700052615`).
- **Strona leadera:** gość podaje **liczbę osób** → system dobiera liczbę studiów (`ceil(osoby / pojemność)`), pokazuje „**dostępność: X z N**", cena × liczba studiów.
- **Wyszukiwarka:** filtr po gościach liczy **efektywną pojemność** leadera = liczba_jednostek × `maxGuests` (np. 7 osób → Diasfera nadal się pokazuje). Z datami sprawdza dostępność całej grupy.
- **Checkout + Stripe:** cena × liczba studiów, walidacja `quantity ≤ wolne` server-side; `quantity` w metadanych.
- **Webhook:** po płatności **N rezerwacji** na N wolnych jednostek (leader-first), podział gości i kwoty (suma == `totalGr`), wspólny `bookingId` w nocie każdej rezerwacji.
- **Early/late check-in:** wyłączony dla grup (v1).

## 1. Prerekwizyty w Hostify (PRZED deployem)
- [ ] Ujednolicić **cenę** na wszystkich jednostkach Diasfery (leader `700069029` + jednostki) — ta sama realna stawka. Leader wyznacza cenę dla całej grupy.
- [ ] Sprawdzić, że jednostki Diasfery **przyjmują rezerwacje** (jeśli `is_listed=0`, Hostify może odrzucić `POST /reservations` — patrz „Znane ograniczenia").

## 2. Deploy
```
cd /home/dj/Pobrane/chillinlodz.pl
git status
git add -A
git commit -m "Multi-Unit Diasfera+Pietryna: ukrycie jednostek, rezerwacja sterowana gosc'mi, cena xN, N rezerwacji, wyszukiwarka"
bash scripts/deploy.sh
```
`deploy.sh` = pre-flight `tsc` → push → remote `reset --hard` → `npm run build` → restart.

## 3. Test E2E (real 2 zł + refund)
Na vh.pl w `~/chillinlodz/.env.local` dodaj na czas testu i zrestartuj:
```
STRIPE_LIVE_TEST_PRICE_PLN=2
```
Potem na żywej stronie:
1. `/apartamenty` → tylko **1** kafelek „Chill in Łódź – Modern Studio" (leader) i **1** Pietryna. Wyszukaj **7 gości** → Diasfera się pokazuje.
2. Wejdź w Diasferę → daty + np. **5 gości** → „**2 studia**", „dostępność: X z 3", cena ×2.
3. „Zarezerwuj" → checkout: „2 studia", cena ×2 → zapłać **2 zł** (BLIK/karta).
   - Uwaga: nasz sidebar pokaże realne ~×2, ale Stripe pobierze **2 zł** (to override testowy).
4. Sprawdź:
   - [ ] mail potwierdzenia (z dopiskiem „— 2 studia"),
   - [ ] **2 rezerwacje** w Hostify na 2 jednostkach, nota `Multi-Unit CHILL-2026-… (studio 1/2, 2/2)`, podzieleni goście, `total_price` ~1 zł każda,
   - [ ] tabela `bookings`: `hostify_id` = „id1,id2".
5. Refund w cockpicie (pełny) → mail refundowy. Następnie **ręcznie anuluj** te 2 rezerwacje w Hostify (znajdziesz po wspólnym `bookingId` w nocie).

## 4. Po teście
- [ ] Usuń `STRIPE_LIVE_TEST_PRICE_PLN` z `.env.local` + restart (realne ceny wracają).

## 5. Znane ograniczenia v1
- Anulacja N rezerwacji rodzeństwa jest **ręczna** (Faza E — automatyzacja w cockpicie — TODO).
- Early/late check-in niedostępny dla grup.
- Dostępność liczona po naszej stronie (skan kalendarzy). Native `available_units` z Websites API **odłożone** — auth jest OK (`x-api-key` na `api-rms.hostify.com/websitesv3` → 200; `/settings` i `/top_listings` zwracają czysty JSON), ale endpointy dostępności padają po stronie Hostify (Elasticsearch): `/listings_price` + `/listings_available` → `index_not_found_exception: no such index [xweb_availability_pricing-v4-]`, `/listings_view/{id}` → `parsing_exception ... stay_integrations_peta` (null w filtrze), a `multi_unit_mode` w `/settings` = `null`. To setup po stronie Hostify (sprawa supportu), NIE nasz kod. Re-sprawdzone 2026-06-10 sondą `scripts/diagnose-websites-api.mjs` — stan bez zmian.
- Jeśli jednostka `is_listed=0` i Hostify odrzuci rezerwację → alert „HOSTIFY FAIL" (tworzymy ile się da + woła o ręczną naprawę). Rozwiązanie: opublikować jednostki w Hostify.

## 6. Rollback
Wyłącz flagę i redeploy:
```
# src/lib/multi-unit.ts:  export const MULTI_UNIT_ENABLED = false;
git commit -am "rollback multi-unit (flaga off)"
bash scripts/deploy.sh
```
Szybki rollback kodu: `ssh vhpl "cd ~/chillinlodz && git reset --hard HEAD@{1}"` → `bash scripts/deploy.sh`.
