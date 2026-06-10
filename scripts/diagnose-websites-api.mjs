#!/usr/bin/env node
/**
 * Diagnoza Hostify WEBSITES API 3.1 — READ-ONLY.
 *
 * To OSOBNY produkt od Platform API (api-rms, x-api-key). Websites API:
 *   - host:  https://api.hostify.com/websites/v3.1
 *   - auth:  Authorization: Bearer <WEBSITES_API_KEY>
 *   - pola:  is_multi_unit, total_units, available_units (na listingach),
 *            multi_unit_mode (w ustawieniach strony).
 *
 * Cel: sprawdzić EMPIRYCZNIE, co Websites API zwraca dla naszego konta —
 * zanim zdecydujemy, czy podmienić nasze self-computed liczenie dostępności
 * (Platform API, skan kalendarzy) na natywne `available_units`. Skrypt NIE
 * tworzy rezerwacji — same GET-y.
 *
 * Klucz: wygeneruj Websites API key w Hostify (Developer Portal / ustawienia
 * strony), wstaw do .env.local jako HOSTIFY_WEBSITES_API_KEY albo podaj --key.
 *
 * Użycie:
 *   node scripts/diagnose-websites-api.mjs <LEADING_ID> [UNIT_ID...] \
 *        --checkin 2026-09-15 --checkout 2026-09-18 --guests 5
 *   # opcjonalnie: --key <KEY>  --base https://api.hostify.com/websites/v3.1
 *
 * Exit: 0 = OK, 1 = błąd konfiguracji / sieci.
 */

import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const PROJECT_DIR = dirname(dirname(__filename));

function loadEnvLocal() {
  const envPath = resolve(PROJECT_DIR, ".env.local");
  const env = {};
  try {
    const content = readFileSync(envPath, "utf8");
    for (const line of content.split("\n")) {
      const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
      if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  } catch (e) {
    console.warn(`[ws] Nie mogę odczytać .env.local: ${e.message}`);
  }
  return env;
}

// ── argumenty ────────────────────────────────────────────────────
const argv = process.argv.slice(2);
const positional = [];
const flags = {};
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith("--")) {
    const key = argv[i].slice(2);
    const hasVal = argv[i + 1] && !argv[i + 1].startsWith("--");
    flags[key] = hasVal ? argv[++i] : "true";
  } else positional.push(argv[i]);
}

const fileEnv = loadEnvLocal();
const KEY =
  flags.key ||
  process.env.HOSTIFY_WEBSITES_API_KEY ||
  fileEnv.HOSTIFY_WEBSITES_API_KEY ||
  "";
// Host potwierdzony: go-pmsapi/websites/v3.1 (zwraca czysty błąd API). Zostaje
// pytanie o AUTORYZACJĘ — Hostify twierdzi „ten sam klucz co API", a przykład
// pokazywał Bearer; Platform key jako Bearer dał „Invalid access token".
// Dlatego próbujemy kilku schematów auth na potwierdzonym hoście.
const CANDIDATE_BASES = flags.base
  ? [flags.base]
  : [
      "https://go-pmsapi.hostify.com/websites/v3.1",
      "https://go-pmsapi.hostify.com",
    ];
let BASE = CANDIDATE_BASES[0];

const AUTH_SCHEMES = [
  { name: "Bearer", make: (k) => ({ Authorization: `Bearer ${k}` }) },
  { name: "x-api-key", make: (k) => ({ "x-api-key": k }) },
  { name: "token-raw", make: (k) => ({ Authorization: k }) },
];
let AUTH = AUTH_SCHEMES[0];
const leadingId = positional[0] || null;
const unitIds = positional.slice(1);
const checkin = flags.checkin || null;
const checkout = flags.checkout || null;
const guests = flags.guests || "2";

if (!KEY) {
  console.error(
    "✗ Brak Websites API key. Dodaj HOSTIFY_WEBSITES_API_KEY do .env.local albo --key <KEY>.",
  );
  process.exit(1);
}

const MU_RE =
  /multi.?unit|is_multi|total_units|available_units|free_units|units_available|multi_unit_mode|\bquantity\b|confirmation_code|sibling/i;

async function wsGet(path, params, baseOverride, authOverride) {
  const b = baseOverride || BASE;
  const auth = authOverride || AUTH;
  const url = new URL(path.startsWith("http") ? path : `${b}${path}`);
  if (params)
    for (const [k, v] of Object.entries(params))
      url.searchParams.set(k, String(v));
  let res, text;
  try {
    res = await fetch(url.toString(), {
      headers: {
        ...auth.make(KEY),
        Accept: "application/json",
        "Content-Type": "application/json",
      },
    });
    text = await res.text();
  } catch (e) {
    return { ok: false, status: 0, json: { _err: e.message }, url: url.toString() };
  }
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { _raw: text.slice(0, 300) };
  }
  return { ok: res.ok, status: res.status, json, url: url.toString() };
}

function scanKeys(obj, path = "", hits = []) {
  if (obj === null || typeof obj !== "object") return hits;
  for (const [k, v] of Object.entries(obj)) {
    const p = path ? `${path}.${k}` : k;
    if (MU_RE.test(k)) {
      const prev =
        v !== null && typeof v === "object"
          ? `<${Array.isArray(v) ? "array[" + v.length + "]" : "object"}>`
          : JSON.stringify(v);
      hits.push(`${p} = ${prev}`);
    }
    if (v && typeof v === "object" && !Array.isArray(v)) scanKeys(v, p, hits);
    else if (Array.isArray(v) && v.length && typeof v[0] === "object")
      scanKeys(v[0], `${p}[0]`, hits);
  }
  return hits;
}

function section(t) {
  console.log("\n" + "═".repeat(72) + `\n  ${t}\n` + "═".repeat(72));
}

function report(label, r) {
  const hits = scanKeys(r.json);
  console.log(`\n${label}`);
  console.log(`  → ${r.url}`);
  console.log(`  HTTP ${r.status}${r.ok ? "" : "  ✗"}`);
  if (!r.ok) {
    console.log(`  body: ${JSON.stringify(r.json).slice(0, 240)}`);
    return;
  }
  const topKeys = Object.keys(r.json).sort().join(", ");
  console.log(`  top-level klucze: ${topKeys.slice(0, 240)}`);
  if (hits.length) {
    console.log(`  POLA MULTI-UNIT:`);
    for (const h of hits) console.log(`     ${h}`);
  } else {
    console.log(`  (brak pól multi-unit w odpowiedzi)`);
  }
}

async function main() {
  console.log(`Kandydaci bazy    : ${CANDIDATE_BASES.join("  |  ")}`);
  console.log(`Klucz             : ${KEY.slice(0, 4)}… (${KEY.length} znaków)`);
  if (leadingId) console.log(`Leading listing   : ${leadingId}`);
  if (unitIds.length) console.log(`Units             : ${unitIds.join(", ")}`);
  if (checkin && checkout)
    console.log(`Termin testowy    : ${checkin} → ${checkout} (${guests} gości)`);

  // 0) Discovery — host + schemat autoryzacji (macierz base × auth).
  section("0) Discovery — host + schemat autoryzacji");
  let found = false;
  const probePath = leadingId ? `/listings/${leadingId}` : "/listings";
  for (const cand of CANDIDATE_BASES) {
    for (const scheme of AUTH_SCHEMES) {
      const r = await wsGet(probePath, undefined, cand, scheme);
      const snip = r.ok ? "" : ` ${JSON.stringify(r.json).slice(0, 70)}`;
      console.log(
        `  ${r.ok ? "✓" : "·"} [${scheme.name.padEnd(10)}] ${cand}${probePath} → HTTP ${r.status}${snip}`,
      );
      if (r.ok && !found) {
        BASE = cand;
        AUTH = scheme;
        found = true;
      }
    }
  }
  console.log(
    found
      ? `\n✓ Używam: ${BASE}  [auth: ${AUTH.name}]`
      : `\n⚠ Żaden host+auth nie dał 200. Upewnij się, że klucz jest skopiowany W CAŁOŚCI z Settings (czasem .env.local ma skrócony token bez sufiksu -account_id-user_id).`,
  );

  // 1) Lista listingów (w multi-unit mode powinny być TYLKO leaderzy + available_units).
  section("1) GET /listings — lista (multi-unit mode → tylko leaderzy?)");
  report("LISTA", await wsGet("/listings"));

  // 2) Ustawienia strony — multi_unit_mode (próbujemy kilku ścieżek).
  section("2) Ustawienia strony — szukamy multi_unit_mode");
  for (const ep of ["/settings", "/website", "/website/settings", "/config"]) {
    report(`SETTINGS ${ep}`, await wsGet(ep));
  }

  // 3) Detal leadera BEZ dat — is_multi_unit / total_units / available_units.
  if (leadingId) {
    section(`3) GET /listings/${leadingId} — BEZ dat`);
    report("LEADER (bez dat)", await wsGet(`/listings/${leadingId}`));
  }

  // 4) Detal leadera Z datami — czy available_units reaguje na termin?
  if (leadingId && checkin && checkout) {
    section(`4) GET /listings/${leadingId} — Z datami (czy available_units się zmienia?)`);
    report(
      "LEADER (z datami, params na listingu)",
      await wsGet(`/listings/${leadingId}`, {
        start_date: checkin,
        end_date: checkout,
        guests,
      }),
    );
    // Alternatywne nazwy parametrów dat.
    report(
      "LEADER (checkin/checkout)",
      await wsGet(`/listings/${leadingId}`, {
        checkin,
        checkout,
        guests,
      }),
    );
  }

  // 5) Wyszukiwanie z datami — available_units per listing dla terminu.
  if (checkin && checkout) {
    section("5) Wyszukiwanie z datami — available_units dla terminu");
    for (const ep of ["/search", "/listings/search", "/availability"]) {
      report(
        `SEARCH ${ep}`,
        await wsGet(ep, { start_date: checkin, end_date: checkout, guests }),
      );
    }
    report(
      "LISTA z datami (/listings?start_date…)",
      await wsGet("/listings", {
        start_date: checkin,
        end_date: checkout,
        guests,
      }),
    );
  }

  // 6) Jednostki — kontrola każdej.
  if (unitIds.length) {
    section(`6) Jednostki (${unitIds.length})`);
    for (const uid of unitIds) {
      report(`UNIT ${uid}`, await wsGet(`/listings/${uid}`));
    }
  }

  // 7) Rezerwacje — NIE wykonujemy POST.
  section("7) POST /reservations z quantity — test RĘCZNY (skrypt NIC nie tworzy)");
  console.log(
    `Jeśli sekcje wyżej pokażą natywne available_units + multi_unit_mode, to\n` +
      `osobno (świadomie) można przetestować POST /reservations z 'quantity' na\n` +
      `dalekim terminie i anulować. Tego NIE robimy automatycznie.`,
  );

  console.log(`\n✓ Diagnoza Websites API zakończona. Wklej mi cały output.`);
}

main().catch((e) => {
  console.error("✗ Diagnoza padła:", e);
  process.exit(1);
});
