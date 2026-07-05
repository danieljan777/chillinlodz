# Ściągawka: praca na dwóch komputerach (git)

Repo: `git@github.com:danieljan777/chillinlodz.git` · gałąź: `main`

**Zasada nadrzędna:** GitHub jest zawsze prawdą. `pull` na starcie, `push` na końcu — zanim wstaniesz od komputera.

---

## Codzienny rytm pracy

### ▶ Gdy SIADASZ do pracy (na dowolnym komputerze)

```bash
cd chillinlodz
git pull
```

Ściąga wszystko, co zrobiłeś ostatnio na drugim komputerze.

### ⏹ Gdy KOŃCZYSZ pracę (zanim wstaniesz)

```bash
git add -A
git commit -m "krótki opis co zmieniłeś"
git push
```

Wysyła zmiany na GitHub, żeby drugi komputer je pobrał przez `git pull`.

---

## Jednorazowa konfiguracja NOWEGO komputera

Robisz to tylko raz na komputerze, który nie jest jeszcze skonfigurowany.

### 1. Klucz SSH (repo używa `git@github.com`)

```bash
ssh-keygen -t ed25519 -C "danieljan1983@gmail.com"
```

Enter × 3. Potem pokaż klucz publiczny:

```bash
cat ~/.ssh/id_ed25519.pub
```

Skopiuj całą linię → GitHub: **Settings → SSH and GPG keys → New SSH key** → wklej.

Sprawdź połączenie (powinno napisać „Hi danieljan777!"):

```bash
ssh -T git@github.com
```

### 2. Sklonuj projekt

```bash
git clone git@github.com:danieljan777/chillinlodz.git
cd chillinlodz
```

### 3. Zainstaluj zależności

```bash
npm install
```

### 4. Skopiuj pliki `.env` / `.env.local` RĘCZNIE

⚠️ Te pliki są celowo poza gitem (hasła, klucze), więc `git clone` ich NIE przynosi.
Przenieś je z pierwszego komputera (pendrive / menedżer haseł). Bez nich projekt lokalnie nie ruszy.

---

## Co synchronizuje git, a co NIE

| Synchronizuje git ✅ | NIE synchronizuje git ❌ |
|---|---|
| Kod (`.ts`, `.tsx`, config) | `node_modules` (odtwarzasz przez `npm install`) |
| Struktura projektu, historia zmian | `.env` / `.env.local` (kopiujesz ręcznie) |
| | Baza produkcyjna SQLite na vh.pl (`/home/USER/data/`) |
| | Build / `dist` |

---

## Uwaga: dwa oddzielne przepływy

- **git** = kod między laptopem ↔ desktopem (`pull` / `push`)
- **deploy** = kod na produkcję → `scripts/deploy.sh` (Node 24, restart przez `touch tmp/restart.txt`)

To NIE to samo. Baza produkcyjna żyje tylko na serwerze i git jej nie dotyka.

---

## Gdy coś pójdzie nie tak

**`git pull` krzyczy, że masz lokalne zmiany:** zapisz je najpierw commitem, potem pull:
```bash
git add -A && git commit -m "wip" && git pull
```

**Konflikt (rzadko, gdy zapomniałeś pull na starcie):** git oznaczy sporne miejsca w plikach `<<<<<<<`. Popraw ręcznie, potem:
```bash
git add -A && git commit -m "rozwiązany konflikt" && git push
```

**Chcesz zobaczyć stan przed pracą:**
```bash
git status        # co jest zmienione
git log --oneline -5   # ostatnie 5 commitów
```
