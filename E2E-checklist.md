# E2E Test Checklist — Stripe Test Mode (chillinlodz.pl)

Ręczna ścieżka testowa pokrywająca cały booking flow w trybie testowym Stripe.
Rób ją po każdym większym deployu i przed przełączeniem na live keys.

> **Wymagania:**
> - `STRIPE_SECRET_KEY=sk_test_...` w `.env.local`
> - `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_...` w `.env.local`
> - `STRIPE_WEBHOOK_SECRET=whsec_...` (z trybu testowego)
> - Webhook w Stripe Dashboard skierowany na `https://chillinlodz.pl/api/booking/webhook-stripe`

---

## ✅ TEST 1 — Happy path (płatność udana)

**Kroki:**

1. Wejdź na `https://chillinlodz.pl/`
2. W SearchBar wybierz daty:
   - Zameldowanie: dzisiaj + 7 dni
   - Wymeldowanie: dzisiaj + 10 dni
   - Goście: 2
3. Kliknij **Szukaj**
4. **OCZEKUJ:** wczyta się `/apartamenty?checkin=...&checkout=...&guests=2` z chip-rowem aktywnych filtrów i listą tylko dostępnych apartamentów

5. Kliknij dowolny apartament
6. **OCZEKUJ:** strona apartamentu z BookingWidgetem już z wybranymi datami i 2 gośćmi (kalendarz podświetlony)

7. Kliknij **"Zarezerwuj"** (lub odpowiednik)
8. **OCZEKUJ:** strona `/rezerwacja/<slug>?checkin=...&checkout=...&guests=2`

9. Wypełnij formularz:
   - Imię: Jan
   - Nazwisko: Testowy
   - Email: **podaj swój prawdziwy email** (otrzymasz potwierdzenie Stripe)
   - Telefon: 600 000 000
   - Akceptacja regulaminu: ✓

10. Kliknij **"Przejdź do płatności testowej"**
11. **OCZEKUJ:** pojawi się Stripe PaymentElement (zakładki: Karta / BLIK / Apple Pay / itp.)

12. W zakładce Karta wpisz:
    - Numer: `4242 4242 4242 4242`
    - Data: `12/30`
    - CVC: `123`
    - Kod pocztowy: `90-001` (jeśli wymaga)

13. Kliknij **"Zapłać X PLN [TEST]"**
14. **OCZEKUJ:** spinner "Przetwarzanie płatności…", potem redirect na `/rezerwacja/sukces?listing=<slug>&payment_intent=pi_xxx&payment_intent_client_secret=...&redirect_status=succeeded`

**Co MUSI być widoczne na stronie sukcesu:**
- ✅ Zielony check + nagłówek "Dziękujemy, Jan!" (imię z PI metadata)
- ✅ Email gdzie poszło potwierdzenie
- ✅ Banner "TEST MODE — Twoja karta nie została obciążona"
- ✅ Karta "Szczegóły rezerwacji" z nazwą apartamentu, datami, liczbą gości i emailem
- ✅ Kwota "Zapłacono: X PLN"
- ✅ Sekcja "Co dalej?" z 3 krokami
- ✅ Numer transakcji `pi_xxxxx`
- ✅ Przyciski "Wróć do strony głównej" + "Kontakt"

**Co MUSI być w logach (vh.pl: tail logu Passengera):**
- ✅ `[stripe-webhook] received: payment_intent.succeeded (evt_xxx)`
- ✅ `[stripe-webhook] TEST MODE — skipping Hostify reservation for PI pi_xxx`
- ✅ `[stripe-webhook] would have created: listing=... dates=...→... guests=2 name="Jan Testowy" email=... amount=X PLN`

**Co MUSI być w Stripe Dashboard:**
- ✅ Payments → znaleźć transakcję pi_xxx ze statusem "Succeeded"
- ✅ W metadata: `site=chillinlodz.pl`, `listing_id=...`, `checkin=...`, `checkout=...`, `guest_email=...`
- ✅ Webhooks → Logs → Event payment_intent.succeeded → status 200

**Co NIE może się stać:**
- ❌ Rezerwacja w Hostify (sprawdź panel Hostify — tryb testowy NIE tworzy rezerwacji)
- ❌ Webhook 500 errors
- ❌ Gość obciążony prawdziwą kartą (jeśli przypadkiem masz live keys — STOP, sprawdź .env)

---

## ✅ TEST 2 — Karta odrzucona (declined)

**Kroki:**

1. Powtórz kroki 1-11 z TEST 1
2. W zakładce Karta wpisz:
   - Numer: `4000 0000 0000 0002` (Stripe test card — generic decline)
   - Data: `12/30`, CVC: `123`
3. Kliknij **"Zapłać"**

**OCZEKUJ:**
- ❌ NIE redirect na sukces
- ✅ W formularzu pojawia się czerwony alert "Your card was declined" (lub podobnie)
- ✅ Można poprawić numer karty i spróbować ponownie

---

## ✅ TEST 3 — 3D Secure (uwierzytelnienie banku)

**Kroki:**

1. Powtórz kroki 1-11 z TEST 1
2. Wpisz kartę 3DS:
   - Numer: `4000 0027 6000 3184` (Stripe test card — wymaga 3DS auth)
   - Data: `12/30`, CVC: `123`
3. Kliknij **"Zapłać"**

**OCZEKUJ:**
- ✅ Otwiera się modal 3DS od Stripe
- ✅ Klikasz "Complete" → redirect na `/rezerwacja/sukces?...&redirect_status=succeeded`
- ✅ Pełne podsumowanie jak w TEST 1

---

## ✅ TEST 4 — 3D Secure FAILED

**Kroki:**

1. Wpisz kartę: `4000 0000 0000 9995` (insufficient funds — fails after 3DS)
2. Stripe próbuje, potem zwraca error

**OCZEKUJ:**
- ❌ NIE redirect na sukces (error inline w formularzu)
- ✅ Komunikat o niewystarczających środkach
- ✅ Można spróbować inną kartą

---

## ✅ TEST 5 — Multi-brand isolation

**Cel:** sprawdzić że webhook chillinlodz.pl IGNORUJE płatności z pietryny.

**Kroki:**

1. Otwórz Stripe Dashboard → Webhooks → endpoint chillinlodz.pl
2. Kliknij **"Send test webhook"** → wybierz `payment_intent.succeeded`
3. **OCZEKUJ w logach:**
   - `[stripe-webhook] received: payment_intent.succeeded (evt_test_xxx)`
   - `[stripe-webhook] PI pi_xxx has no listing_id metadata — skipping (likely test/dashboard event)`
   - HTTP 200, NIE 500

4. Zarezerwuj coś przez **pietrynaapartments.pl** w trybie testowym
5. **OCZEKUJ w logach chillinlodz.pl:**
   - `[stripe-webhook] received: payment_intent.succeeded (evt_xxx)`
   - `[stripe-webhook] PI pi_xxx from site=pietrynaapartments.pl — skipping (this webhook handles chillinlodz.pl)`
   - HTTP 200

---

## ✅ TEST 6 — Stale URL z pieczykami

**Cel:** sprawdzić że URL bez listing_id (np. ktoś wkleił pi_xxx do URL ręcznie) nie psuje strony.

**Kroki:**

1. Wejdź ręcznie na `/rezerwacja/sukces?payment_intent=pi_invalid_id&redirect_status=succeeded`

**OCZEKUJ:**
- ✅ Strona renderuje się bez crasha
- ✅ Pokazuje generyczny "Rezerwacja potwierdzona!" (bez szczegółów apartamentu)
- ✅ Numer transakcji widoczny u dołu

---

## ✅ TEST 7 — Mobile UX (smartphone)

Powtórz TEST 1 na telefonie:

- ✅ SearchBar: kalendarz pokazuje 1 miesiąc (nie 2)
- ✅ Goście: stepper +/- działa dotykiem
- ✅ Strona apartamentu: BookingWidget czytelny
- ✅ Checkout: formularz nie psuje się przy klawiaturze
- ✅ Stripe PaymentElement w tabach reaguje na touch
- ✅ Sukces page: CTA stackują się pionowo (nie poziomo)

---

## 🚀 Przed przełączeniem na LIVE

Gdy wszystkie powyższe testy przejdą w trybie testowym:

1. W Stripe Dashboard przełącz toggle z "Test mode" na "Live mode"
2. Wygeneruj nowe klucze: `pk_live_...` i `sk_live_...`
3. Skonfiguruj NOWY webhook na live mode → URL `https://chillinlodz.pl/api/booking/webhook-stripe`
4. Skopiuj nowy `whsec_...` z live webhooka
5. Zaktualizuj `.env.local`:
   ```
   STRIPE_SECRET_KEY=sk_live_...
   NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_live_...
   STRIPE_WEBHOOK_SECRET=whsec_... (live)
   ```
6. `npm run build` + restart Passengera
7. **WAŻNE:** TEST MODE guard w webhooku automatycznie się wyłączy (bo `sk_live_` nie zaczyna się od `sk_test_`) — od teraz każda płatność tworzy PRAWDZIWĄ rezerwację w Hostify
8. Zrób JEDEN test na własnej karcie z mikropłatnością (np. 1 PLN, jeśli da się ustawić, albo na dzień nockowy z najtańszym apartamentem). Sprawdź:
   - ✅ Faktyczna rezerwacja w Hostify
   - ✅ Webhook 200 OK
   - ✅ Email z potwierdzeniem
   - ✅ Strona sukcesu — bez bannera "TEST MODE"
9. Anuluj testową rezerwację w Hostify → zrób refund w Stripe Dashboard
10. **Idziesz live** ✅

---

## Co debugować, gdy coś nie działa

| Symptom | Najczęstsza przyczyna | Co sprawdzić |
|---|---|---|
| Webhook 500 | Brak `STRIPE_WEBHOOK_SECRET` | `cat .env.local \| grep WEBHOOK` |
| Webhook "signature verification failed" | Webhook secret z nie-tej marki/trybu | Stripe Dashboard → Webhooks → ten konkretny endpoint → "Reveal signing secret" |
| Sukces page bez szczegółów | Brak `STRIPE_SECRET_KEY` lub PI z innej marki | Logi: `[sukces] STRIPE_SECRET_KEY missing` lub `from site=...` |
| "TEST MODE — skipping Hostify" przy LIVE | Wrong env vars | `echo $STRIPE_SECRET_KEY \| head -c 8` powinno być `sk_live_` |
| Hostify nie zarezerwowane mimo LIVE | Sprawdź logi `[stripe-webhook] reservation creation failed` | API key, listing_id, format dat |

---

**Ostatnio zaktualizowano:** 2026-05-05
