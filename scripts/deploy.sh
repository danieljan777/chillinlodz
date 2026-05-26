#!/usr/bin/env bash
#
# Deploy chillinlodz na vh.pl (CloudLinux + Passenger).
#
# Sub-faza #52 — Stripe TEST → LIVE switch (+ przyszłe deploye chillin'a).
#
# ============================================================================
# CO ROBI TEN SKRYPT (krok po kroku)
# ============================================================================
# 1. Lokalnie:    TypeScript check (szybki pre-flight — łapie błędy przed wysyłką)
# 2. Zdalnie:     rsync kodu źródłowego (BEZ .next/ — build odbywa się na vh.pl!)
#                   Chronione (--filter='protect'):
#                   - .env.local       (prod creds — LIVE Stripe keys etc.)
#                   - .htaccess        (Passenger config, vh.pl auto-gen)
#                   - node_modules     (instalowane osobno przez npm install)
#                   - data/            (produkcyjna baza SQLite — NIE zerujemy!)
#                   - tmp/             (Passenger trigger files)
# 3. Zdalnie:     `npm install --omit=dev` (świeże deps z package.json)
# 4. Zdalnie:     `rm -rf .next/ && npm run build` (REMOTE BUILD na serwerze)
# 5. Zdalnie:     `DB_PATH=... node scripts/init-db.mjs` (migracje schemy)
# 6. Zdalnie:     `touch tmp/restart.txt` (Passenger reload)
#
# DLACZEGO BUILD NA VH.PL (nie lokalnie):
#   - Eliminuje problemy z różnicą wersji Node między local i produkcją
#   - Native bindings (better-sqlite3) kompilowane dla właściwej platformy
#   - Jedno środowisko Node (vh.pl Node Selector) zamiast dwóch
#
# Idempotent — bezpieczne do wielokrotnego uruchomienia.
#
# ============================================================================
# UWAGI Z PAMIĘCI POPRZEDNICH DEPLOY'ÓW (#48H rollercoaster + pietryna #53)
# ============================================================================
# 1. NIGDY nie usuwamy .env.local — różny per środowisko (LIVE Stripe keys!)
# 2. NIGDY nie usuwamy .htaccess — vh.pl auto-generuje Passenger config, bez
#    tego strona pokazuje "Index of /"
# 3. NIGDY nie usuwamy node_modules — npm install osobno na serwerze (Node
#    Selector ma własną wersję node + binaries skompilowane native)
# 4. NIGDY nie usuwamy data/ — produkcyjna baza SQLite (klienci, rezerwacje)
# 5. typescript MUSI być w `dependencies` (nie devDependencies)
# 6. vh.pl Node Selector wymaga `source ~/nodevenv/<app>/<ver>/bin/activate`
#    PRZED `npm`/`node` w non-interactive SSH commands
# 7. NIE używamy `grep -q` w pipe z `set -o pipefail` — fałszywy alarm.
#    Używamy `${PIPESTATUS[0]}` żeby sprawdzić exit code głównej komendy.
# 8. .next/ NIE jest syncowany — rm -rf .next/ + npm run build wykonywane zdalnie
#
# ============================================================================
# KONFIGURACJA — zmień jeśli ścieżki vh.pl są inne
# ============================================================================

set -euo pipefail

# SSH connection
VH_USER="vh15563"
VH_HOST="v104.vh.net.pl"
VH_SSH="${VH_USER}@${VH_HOST}"

# Ścieżki na vh.pl — potwierdzone przez Daniela 2026-05-21.
# UWAGA: folder bez sufiksu .pl, baza nazwą chillinlodz.db.
VH_APP_PATH="/home/${VH_USER}/chillinlodz"
VH_DB_PATH="/home/${VH_USER}/data/chillinlodz.db"

# CloudLinux Node Selector — Node 24.x (zmień przy upgrade).
VH_NODE_ACTIVATE="/home/${VH_USER}/nodevenv/chillinlodz/24/bin/activate"

# Lokalnie
LOCAL_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "${LOCAL_DIR}"

# Kolory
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
# 1. PRE-FLIGHT CHECKS LOKALNE (TypeScript)
# ============================================================================

step "1/5  Pre-flight checks lokalne (TypeScript)"

if [ ! -f "package.json" ] || ! grep -q '"name": *"chillinlodz"' package.json; then
  fail "Nie jesteśmy w katalogu chillinlodz. Uruchom z folderu chillinlodz.pl/"
fi
ok "Katalog chillinlodz potwierdzony"

if [ ! -f ".env.local" ]; then
  warn ".env.local nie istnieje lokalnie (deploy zadziała, ale lokalny dev nie)"
fi

# TypeScript check — PIPESTATUS żeby uniknąć fałszywych alarmów z pipefail.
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

# ============================================================================
# 2. RSYNC — wyślij KOD ŹRÓDŁOWY na vh.pl (BEZ .next/)
# ============================================================================
#
# UWAGA: .next/ jest celowo wykluczone z wysyłki — build odbywa się na vh.pl.
# --filter='protect ...' = NIE usuwaj tych plików na serwerze (z --delete)
# --exclude='.next/'     = pomiń cały folder .next/ przy wysyłce (lokalny build
#                          nie jest potrzebny — zostanie zbudowany zdalnie)

step "2/5  rsync — wysyłka kodu źródłowego (BEZ .next/)"
warn "Wpisz hasło SSH gdy zapyta..."

rsync -avz --delete \
  --filter='protect .env.local' \
  --filter='protect .htaccess' \
  --filter='protect /node_modules' \
  --filter='protect /data/' \
  --filter='protect /tmp/' \
  --exclude='.git/' \
  --exclude='.gitignore' \
  --exclude='.next/' \
  --exclude='node_modules/' \
  --exclude='data/' \
  --exclude='tmp/' \
  --exclude='.claude/' \
  --exclude='_deploys/' \
  --exclude='_legacy-wordpress/' \
  --exclude='_uploads/' \
  --exclude='docs/' \
  --exclude='*.zip' \
  --exclude='stderr.log' \
  --exclude='zip-readme.txt' \
  --exclude='.env*' \
  --exclude='.DS_Store' \
  --exclude='*.tsbuildinfo' \
  --exclude='next-env.d.ts' \
  "./" "${VH_SSH}:${VH_APP_PATH}/"

ok "Rsync zakończony"

# ============================================================================
# 3. NPM INSTALL na vh.pl
# ============================================================================

step "3/5  npm install --omit=dev na vh.pl"
warn "Wpisz hasło SSH ponownie..."

ssh "${VH_SSH}" "set -e; source ${VH_NODE_ACTIVATE} && cd ${VH_APP_PATH} && npm install --omit=dev --no-audit --no-fund 2>&1 | tail -20"
SSH_EXIT=$?

if [ "$SSH_EXIT" -ne 0 ]; then
  fail "npm install failed (ssh exit=$SSH_EXIT)"
fi
ok "npm install zakończony"

# ============================================================================
# 4. REMOTE BUILD na vh.pl (rm -rf .next/ + npm run build)
# ============================================================================
#
# Build odbywa się NA SERWERZE (nie lokalnie) — eliminuje problemy z różnicą
# wersji Node i native bindings (better-sqlite3 kompilowany dla właściwej platformy).
# `rm -rf .next/` przed buildem = clean build, bez resztek z poprzedniego deployu.

step "4/5  Remote build na vh.pl (rm -rf .next/ + npm run build)"
warn "Build może trwać 2-5 minut — poczekaj..."
warn "Wpisz hasło SSH ponownie..."

ssh "${VH_SSH}" "set -e; source ${VH_NODE_ACTIVATE} && cd ${VH_APP_PATH} && rm -rf .next/ && npm run build"
SSH_EXIT=$?

if [ "$SSH_EXIT" -ne 0 ]; then
  echo ""
  echo "Sprawdź logi na serwerze:"
  echo "  ssh ${VH_SSH} 'tail -50 ~/${VH_APP_PATH#/home/${VH_USER}/}/stderr.log 2>/dev/null'"
  fail "Remote build failed (ssh exit=$SSH_EXIT)"
fi
ok "Remote build zakończony"

# ============================================================================
# 5. INIT-DB + RESTART PASSENGER na vh.pl
# ============================================================================

step "5/5  init-db + restart Passenger"
warn "Wpisz hasło SSH ostatni raz..."

ssh "${VH_SSH}" "
  set -e
  source ${VH_NODE_ACTIVATE}
  cd ${VH_APP_PATH}
  DB_PATH='${VH_DB_PATH}' node scripts/init-db.mjs && echo '✓ init-db OK'
  mkdir -p tmp && touch tmp/restart.txt && echo '✓ Passenger restart triggered'
"
SSH_EXIT=$?

if [ "$SSH_EXIT" -ne 0 ]; then
  fail "init-db lub restart failed (ssh exit=$SSH_EXIT)"
fi

# ============================================================================
# DONE
# ============================================================================

echo ""
echo -e "${GREEN}═══════════════════════════════════════════════════════════${NC}"
echo -e "${GREEN}  ✓ DEPLOY SUCCESS (remote build na vh.pl)                  ${NC}"
echo -e "${GREEN}═══════════════════════════════════════════════════════════${NC}"
echo ""
echo "Sprawdź na żywo:"
echo "  → https://chillinlodz.pl/"
echo "  → https://chillinlodz.pl/apartamenty"
echo "  → https://chillinlodz.pl/login (po Voucher #11)"
echo "  → https://chillinlodz.pl/konto (po zalogowaniu)"
echo ""
echo "W razie problemów (np. 503) sprawdź logi Passenger:"
echo "  ssh ${VH_SSH} 'tail -50 ~/chillinlodz/stderr.log 2>/dev/null'"
echo ""
