# Wdrożenie zmiany w stopce chillinlodz.pl

> Czas wdrożenia: ~5 minut (1 plik). Wymaga rebuild + restart aplikacji
> w cPanel, inaczej Passenger nie podchwyci zmiany.

---

## Co się zmienia

**Sekcja KONTAKT** (rozszerzona + reorder):

| przed | po |
|---|---|
| +48 539 997 995 | Chill In Łódź sp. z o.o. |
| kontakt@chillinlodz.pl | NIP: 727-289-52-10 |
| Łódź, Polska | ul. Zygmunta Lorentza 4 lok. 19 |
| | 91-083 Łódź |
| | +48 539 997 995 |
| | kontakt@chillinlodz.pl |

Kolejność: najpierw dane rejestrowe (firma → NIP → adres), potem kanały
kontaktu (telefon → email). Adres rozbity na dwie linie — ulica + numer
na pierwszej, kod pocztowy + miasto na drugiej (`<br />` w obrębie tego
samego `<li>`).

CSS list **bez zmian** względem oryginału — `space-y-3` zachowane na
wszystkich trzech `<ul>` (Nawigacja, Kontakt, Informacje), żeby gap
między wierszami był taki sam, jak był przed dzisiejszymi zmianami.

**Sekcja INFORMACJE** (skrócona — czysto prawna):

| przed | po |
|---|---|
| Chill In Łódź sp. z o.o. | Polityka prywatności |
| NIP: 727-289-52-10 | Regulamin |
| Polityka prywatności | Ustawienia cookies |
| Regulamin | |
| Ustawienia cookies | |

Bottom-bar (copyright + social linki) bez zmian.

## Co jest w paczce `footer-update.zip`

```
src/components/Footer.tsx   (nadpisany)
```

To jeden plik. Inne pliki (kontakt, polityka, regulamin, email) nie są ruszane.

---

## KROK 1 — Wgraj `footer-update.zip` na vh.pl

W cPanel → **File Manager** → przejdź do `~/chillinlodz/`:

1. Kliknij **Upload** → wybierz `footer-update.zip` → poczekaj na 100%.
2. Wróć do `~/chillinlodz/`, kliknij prawym na zip → **Extract** → potwierdź
   nadpisywanie pliku `src/components/Footer.tsx`.
3. Usuń `footer-update.zip` z serwera (już niepotrzebny).

Albo przez SSH:

```bash
cd ~/chillinlodz
unzip -o footer-update.zip
rm footer-update.zip
```

## KROK 2 — Rebuild

W cPanel → **Terminal** wklej (podmień `USER` na swój login cPanel,
ewentualnie `20` na inną wersję Node):

```bash
source /home/USER/nodevenv/chillinlodz/20/bin/activate \
  && cd ~/chillinlodz \
  && unset NODE_ENV \
  && npm run build
```

Trwa ~2–3 minuty. Powinien zakończyć się „✓ Compiled successfully".

## KROK 3 — Restart aplikacji

cPanel → **Setup Node.js App** → przycisk **Restart** przy aplikacji
`chillinlodz`.

> **Bez tego kroku zmiana nie wejdzie.** Phusion Passenger trzyma stary
> bundle w pamięci aż do restartu — same nowe pliki na FTP nie wystarczą.

## KROK 4 — Weryfikacja

1. Otwórz `https://chillinlodz.pl/` w trybie incognito (omija cache).
2. Przewiń do stopki.
3. Sprawdź:
   - **Kontakt** w kolejności:
     1. Chill In Łódź sp. z o.o.
     2. NIP: 727-289-52-10
     3. ul. Zygmunta Lorentza 4 lok. 19
     4. 91-083 Łódź (na osobnej linii, tuż pod ulicą — bez gapu między 3 i 4)
     5. +48 539 997 995
     6. kontakt@chillinlodz.pl
   - **Informacje** mają wyłącznie 3 linki: Polityka prywatności,
     Regulamin, Ustawienia cookies.
4. Sprawdź też ten sam widok na **mobile** (DevTools → toggle device toolbar):
   - Kolumny stopki układają się jedna pod drugą (grid `md:grid-cols-4`
     zwija się do 1 kolumny pod 768px).
   - Pięć linii w sekcji Kontakt nie psuje proporcji — jest tylko trochę
     dłuższa kolumna niż przedtem.

Jeśli widzisz stary footer (z „Łódź, Polska" lub z nazwą spółki + NIP
w Informacjach) — to znaczy, że albo:

- przeglądarka pokazuje cache (Ctrl+Shift+R, twardy reload), **albo**
- restart Passengera nie wszedł — wróć do KROKU 3 i sprawdź log
  `~/chillinlodz.log`, czy nie ma błędu startu.
