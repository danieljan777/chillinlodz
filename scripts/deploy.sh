#!/usr/bin/env bash
#
# Deploy chillinlodz na vh.pl — GIT PULL based (od 2026-05-26).
#
# Wersja 2 — migracja z rsync-based na git pull-based deploy.
# Repo: https://github.com/danieljan777/chillinlodz
# Branch produkcyjny: main
#
# ============================================================================
# WORKFLOW (jak to działa)
# ============================================================================
# 1. LOKALNIE:  TypeScript check (pre-flight — łapie błędy przed deployem)
# 2. LOKALNIE:  Auto-push lokalnych commit-ów (jeśli local ahead of origin)
# 3. ZDALNIE:   Pre-flight .htaccess check (KRYTYCZNE — patrz lekcja 2026-05-26)
# 4. ZDALNIE:   git fetch + reset --hard origin/main (atomic update kodu)
# 5. ZDALNIE:   Conditional npm install (tylko jeśli package.json zmieniony)
# 6. ZDALNIE:   rm -rf .next + npm run build (świeży build)
# 7. ZDALNIE:   init-db (idempotentne migracje schemy SQLite) + restart Passenger
#
# Brak rsync, brak --filter='protect', brak --exclude — gitignore robi to za nas.
# .htaccess, .env.local, node_modules, .next, data/ są w .gitignore więc
# git pull / reset --hard ich NIE tyka.
#
# ============================================================================
# ZALETY vs poprzedni rsync-based deploy
# ============================================================================
#   ✅ Atomic — albo wszystko, albo nic (jeden git reset zamiast wielu rsync)
#   ✅ Audit history — każdy deploy ma git commit hash w logach
#   ✅ Easy rollback — git checkout <previous-commit> + ponowny build
#   ✅ Brak prompt hasła (alias `vhpl` z ~/.ssh/config + pubkey auth)
#   ✅ Szybsze — transfer tylko diff, nie cały src/
#   ✅ Mniej skomplikowane — brak masywnej listy --exclude/--protect
#
# ============================================================================
# KLUCZOWE UWAGI Z PAMIĘCI (lessons learned poprzednich deploy-ów)
# ============================================================================
# 1. .htaccess NIE jest auto-regenerowany przez CloudLinux Restart App.
#    Pre-flight check w Kroku 3 — jeśli brakuje, skrypt FAILS.
#    Patrz pamięć: feedback_vhpl_rsync_htaccess.md
#
# 2. .env.local + .htaccess MUSZĄ być w .gitignore — inaczej git pull
#    je nadpisze lub usunie. Sprawdzone 2026-05-26 — są w gitignore.
#
# 3. vh.pl Node Selector wymaga `source ~/nodevenv/<app>/<ver>/bin/activate`
#    PRZED `npm`/`node` w non-interactive SSH commands. Skrypt to robi.
#
# 4. NEXT_PUBLIC_* env vars są wbudowywane w bundle przy build —
#    zmiana w .env.local wymaga rm -rf .next + npm run build (skrypt to robi).
#
# Idempotent — bezpieczne do wielokrotnego uruchomienia.
#
# ============================================================================
# UŻYCIE
# ============================================================================
#   bash scripts/deploy.sh            # deploy main branch
#   bash scripts/deploy.sh dev        # deploy dev branch (jeśli istnieje)
#
# ROLLBACK (jeśli coś nie tak):
#   ssh vhpl "cd /home/vh15563/chillinlodz && git reset --hard HEAD@{1}"
#   bash scripts/deploy.sh
#
# ============================================================================

set -euo pipefail

# ============================================================================
# KONFIGURACJA
# ============================================================================

BRANCH="${1:-main}"

# SSH alias z ~/.ssh/config — bez prompta hasła (pubkey auth od 2026-05-26)
VH_SSH="vhpl"

# Ścieżki na vh.pl
VH_APP_PATH="/home/vh15563/chillinlodz"
VH_DB_PATH="/home/vh15563/data/chillinlodz.db"
VH_NODE_ACTIVATE="/home/vh15563/nodevenv/chillinlodz/24/bin/activate"

# Lokalnie
LOCAL_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "${LOCAL_DIR}"

# Kolory output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

step() {
  echo ""
  echo -e "${CYAN}═══════════════════════════════════════════════════════════${NC}"
  echo -e "${CYAN}▶ $1${NC}"
  echo -e "${CYAN}═══════════════════════════════════════════════════════════${NC}"
}

ok() { echo -e "${GREEN}✓ $1${NC}"; }
warn() { echo -e "${YELLOW}⚠ $1${NC}"; }
fail() { echo -e "${RED}✗ $1${NC}"; exit 1; }

# ============================================================================
# 1/6  Pre-flight LOKALNE: TypeScript + verify katalog
# ============================================================================

step "1/6  Pre-flight LOKALNE: TypeScript + verify katalog"

# 1a. Verify katalog
if [ ! -f "package.json" ] || ! grep -q '"name": *"chillinlodz"' package.json; then
  fail "Nie jesteśmy w katalogu chillinlodz. Uruchom z folderu chillinlodz.pl/"
fi
ok "Katalog chillinlodz potwierdzony"

# 1b. Verify .env.local lokalnie (info, nie blocker)
if [ ! -f ".env.local" ]; then
  warn ".env.local nie istnieje lokalnie (deploy zadziała, ale lokalny dev nie)"
fi

# 1c. TypeScript check (PIPESTATUS — chronimy się przed fałszywym alarmem pipefail)
echo "TypeScript check..."
npx tsc --noEmit -p tsconfig.json 2>&1 | tee /tmp/tsc-chillin-output.log >/dev/null
TSC_EXIT=${PIPESTATUS[0]}
if [ "$TSC_EXIT" -eq 0 ] && ! grep -q "error TS" /tmp/tsc-chillin-output.log; then
  ok "TypeScript zero errors"
else
  echo ""
  grep "error TS" /tmp/tsc-chillin-output.log | head -20
  fail "TypeScript ma błędy — napraw przed deploy"
fi

# 1d. Uncommitted changes — warning, nie blocker (Daniel decyduje)
if [ -n "$(git status --porcelain)" ]; then
  warn "Masz uncommitted changes lokalnie:"
  git status --short
  echo ""
  warn "⚠ Te zmiany NIE pójdą na serwer (deploy używa origin/${BRANCH})"
  read -p "Kontynuować mimo to? (yes/no): " yn
  [ "$yn" = "yes" ] || fail "Anulowane — najpierw commit lub stash"
fi

# ============================================================================
# 2/6  Auto-push lokalnych commit-ów do origin
# ============================================================================

step "2/6  Auto-push lokalnych commit-ów do origin/${BRANCH}"

git fetch origin "$BRANCH" --quiet

LOCAL_HEAD=$(git rev-parse HEAD)
REMOTE_HEAD=$(git rev-parse "origin/${BRANCH}")

if [ "$LOCAL_HEAD" = "$REMOTE_HEAD" ]; then
  ok "Lokalny == origin/$BRANCH (nic do push)"
else
  AHEAD=$(git rev-list --count "origin/${BRANCH}..HEAD" 2>/dev/null || echo "0")
  BEHIND=$(git rev-list --count "HEAD..origin/${BRANCH}" 2>/dev/null || echo "0")

  if [ "$AHEAD" -gt 0 ] && [ "$BEHIND" -eq 0 ]; then
    warn "Lokalny jest do przodu o ${AHEAD} commit(ów). Pushuję..."
    git push origin "$BRANCH"
    ok "git push origin $BRANCH"
  elif [ "$BEHIND" -gt 0 ] && [ "$AHEAD" -eq 0 ]; then
    fail "Lokalny jest za ${BEHIND} commit(ami). Pullnij najpierw: git pull origin $BRANCH"
  else
    fail "Lokalny i origin/$BRANCH diverged (ahead=$AHEAD, behind=$BEHIND). Rozwiąż konflikt ręcznie."
  fi
fi

# ============================================================================
# 3/6  Pre-flight VH.PL: .htaccess check (KRYTYCZNE)
# ============================================================================

step "3/6  Pre-flight VH.PL: sprawdź .htaccess (KRYTYCZNE)"

# Lekcja 2026-05-26: .htaccess NIE jest auto-regenerowany przez CloudLinux
# Restart App. Jeśli brakuje, kolejny restart Passengera failuje (FileNotFoundError),
# a strona pokazuje "Index of /" lub 500.
# Patrz: feedback_vhpl_rsync_htaccess.md w pamięci długoterminowej.

HTACCESS_CHECK=$(ssh "${VH_SSH}" "test -f ${VH_APP_PATH}/.htaccess && echo 'OK' || echo 'MISSING'")

if [ "$HTACCESS_CHECK" = "MISSING" ]; then
  fail "BRAK .htaccess na vh.pl: ${VH_APP_PATH}/.htaccess
Strona po restart Passengera pokaże 'Index of /' lub 500.

Odtwórz ręcznie PRZED kolejnym deployem:
  ssh ${VH_SSH}
  cat > ${VH_APP_PATH}/.htaccess <<EOF2
# DO NOT REMOVE. CLOUDLINUX PASSENGER CONFIGURATION BEGIN
PassengerAppRoot \"${VH_APP_PATH}\"
PassengerBaseURI \"/\"
PassengerNodejs \"/home/vh15563/nodevenv/chillinlodz/24/bin/node\"
PassengerAppType node
PassengerStartupFile server.js
# DO NOT REMOVE. CLOUDLINUX PASSENGER CONFIGURATION END
EOF2

Następnie uruchom deploy ponownie.
"
fi
ok ".htaccess istnieje na vh.pl"

# Bonus: .env.local też sprawdź (deploy zadziała ale aplikacja będzie crashować bez sekretów)
ENV_CHECK=$(ssh "${VH_SSH}" "test -f ${VH_APP_PATH}/.env.local && echo 'OK' || echo 'MISSING'")
if [ "$ENV_CHECK" = "MISSING" ]; then
  fail "BRAK .env.local na vh.pl: ${VH_APP_PATH}/.env.local
Skopiuj z lokalnego lub odtwórz ręcznie przed deployem."
fi
ok ".env.local istnieje na vh.pl"

# ============================================================================
# 4/6  Remote git pull (atomic update kodu)
# ============================================================================

step "4/6  Remote: git fetch + reset --hard origin/$BRANCH"

ssh "${VH_SSH}" bash <<EOF
set -euo pipefail
cd ${VH_APP_PATH}

echo "Aktualny commit:"
git log -1 --oneline

echo ""
echo "git fetch..."
git fetch origin

echo "git reset --hard origin/${BRANCH}..."
git reset --hard origin/${BRANCH}

echo ""
echo "Po pull:"
git log -1 --oneline
EOF

ok "Remote git pull zakończony"

# ============================================================================
# 5/6  Remote: npm install (warunkowy) + npm run build
# ============================================================================

step "5/6  Remote: npm install (warunkowy) + npm run build"

# UWAGA: `set -eo pipefail` BEZ `-u` (nounset).
# CloudLinux Node Selector `activate` script (linia 78) odwołuje się do
# CL_VIRTUAL_ENV przed jej zdefiniowaniem — `set -u` by wybuchło z błędem
# "CL_VIRTUAL_ENV: unbound variable". To znany problem na vh.pl.
# Patrz pamięć: feedback_vhpl_node_selector_activate.md
ssh "${VH_SSH}" bash <<EOF
set -eo pipefail
source ${VH_NODE_ACTIVATE}
cd ${VH_APP_PATH}
unset NODE_ENV

# Sprawdź czy package.json lub package-lock.json zmieniał się w tym pull
# (HEAD@{1} = poprzedni stan przed reset --hard)
if git diff 'HEAD@{1}' HEAD --name-only 2>/dev/null | grep -qE '^package(-lock)?\.json\$'; then
  echo "📦 package.json/lock zmienił się — npm install..."
  npm install --omit=dev --no-audit --no-fund 2>&1 | tail -10
else
  echo "📦 package.json bez zmian, pomijam npm install"
fi

echo ""
echo "🔨 Build (rm -rf .next + npm run build)..."

# Zachowaj cache zoptymalizowanych obrazow przez czas builda.
# Bez tego kazdy deploy kasuje .next/cache/images i pierwsi odwiedzajacy
# czekaja, az serwer przekoduje od nowa ~150 zdjec pobranych z S3 Hostify.
rm -rf /tmp/next-image-cache
if [ -d .next/cache/images ]; then
  mv .next/cache/images /tmp/next-image-cache
  echo "📸 Zachowano cache obrazow: \$(du -sh /tmp/next-image-cache | cut -f1)"
fi

rm -rf .next/
npm run build 2>&1 | tail -15

if [ -d /tmp/next-image-cache ]; then
  mkdir -p .next/cache
  mv /tmp/next-image-cache .next/cache/images
  echo "📸 Przywrocono cache obrazow"
fi
EOF

ok "Remote build zakończony"

# ============================================================================
# 6/6  init-db + restart Passenger
# ============================================================================

step "6/6  init-db + restart Passenger"

ssh "${VH_SSH}" "
  set -e
  source ${VH_NODE_ACTIVATE}
  cd ${VH_APP_PATH}
  DB_PATH='${VH_DB_PATH}' node scripts/init-db.mjs && echo '✓ init-db OK'
  mkdir -p tmp && touch tmp/restart.txt && echo '✓ Passenger restart triggered'
"

# ============================================================================
# SUKCES
# ============================================================================

COMMIT_HASH=$(git log -1 --pretty=format:'%h')
COMMIT_MSG=$(git log -1 --pretty=format:'%s')

echo ""
echo -e "${GREEN}═══════════════════════════════════════════════════════════${NC}"
echo -e "${GREEN}  ✓ DEPLOY SUCCESS — git pull based                         ${NC}"
echo -e "${GREEN}═══════════════════════════════════════════════════════════${NC}"
echo ""
echo "Deployed commit: ${COMMIT_HASH} — ${COMMIT_MSG}"
echo ""
echo "Sprawdź na żywo:"
echo "  → https://chillinlodz.pl/"
echo "  → https://chillinlodz.pl/apartamenty"
echo "  → https://chillinlodz.pl/login (voucher panel)"
echo "  → https://chillinlodz.pl/konto (po zalogowaniu)"
echo ""
echo "ROLLBACK (jeśli coś nie tak):"
echo "  ssh ${VH_SSH} 'cd ${VH_APP_PATH} && git reset --hard HEAD@{1}'"
echo "  bash scripts/deploy.sh  # ponowny build z poprzedniego commit"
echo ""
echo "Historia deploys na vh.pl:"
echo "  ssh ${VH_SSH} 'cd ${VH_APP_PATH} && git log --oneline -10'"
echo ""
echo "Logi Passenger (w razie problemów):"
echo "  ssh ${VH_SSH} 'tail -50 ${VH_APP_PATH}/stderr.log 2>/dev/null'"
echo ""
