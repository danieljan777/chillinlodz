#!/usr/bin/env node
/**
 * Multi-Unit — automatyzacja grup przez Hostify Custom Fields API.
 *
 * Kontekst: api-rms (Platform API) NIE ma natywnego multi-unit (brak
 * is_multi_unit/available_units/quantity — zweryfikowane 2026-06-10). Grupy
 * prowadzimy więc jako CUSTOM FIELDS na listingach, a strona auto-wykrywa je
 * z `custom_fields`. Dzięki temu nowa grupa = otagowanie listingów, bez zmian
 * w kodzie i bez deployu.
 *
 * Ten skrypt:
 *   1. Zapewnia istnienie dwóch pól (ref=listing, type=text):
 *        mu_group  — klucz grupy, np. "diasfera"
 *        mu_role   — "leader" albo "unit"
 *      (GET /custom_fields → jeśli brak i --apply: POST /custom_fields)
 *   2. Taguje listingi grupy (POST /custom_fields/set_values):
 *        mu_group=<group> na wszystkich (leader + units)
 *        mu_role=leader   na leaderze
 *        mu_role=unit     na pozostałych
 *
 * BEZPIECZEŃSTWO: domyślnie DRY-RUN (nic nie zapisuje, tylko pokazuje plan).
 * Zapis dopiero z flagą --apply. Operacje są idempotentne (pole tworzone tylko
 * gdy brak; set_values nadpisuje wartość tym samym, co bez szkody).
 *
 * Użycie:
 *   # podgląd (nic nie zapisuje):
 *   node scripts/multi-unit-fields.mjs \
 *     --group diasfera --leader 700069036 \
 *     --units 700069025,700069027,700069029,700069031,700069034,700069038
 *
 *   # wykonanie:
 *   node scripts/multi-unit-fields.mjs --group diasfera --leader 700069036 \
 *     --units 700069025,700069027,700069029,700069031,700069034,700069038 --apply
 *
 * Czyta HOSTIFY_API_KEY + HOSTIFY_API_URL z .env.local (jak pozostałe skrypty).
 * Na vh.pl: `source ~/nodevenv/chillinlodz/24/bin/activate` przed `node`.
 *
 * Exit: 0 = OK, 1 = błąd konfiguracji / API.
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
    console.warn(`[mu-fields] Nie mogę odczytać .env.local: ${e.message}`);
  }
  return env;
}

const fileEnv = loadEnvLocal();
const API_KEY = process.env.HOSTIFY_API_KEY || fileEnv.HOSTIFY_API_KEY || "";
let API_URL =
  process.env.HOSTIFY_API_URL ||
  fileEnv.HOSTIFY_API_URL ||
  "https://api-rms.hostify.com";

if (!API_KEY) {
  console.error("✗ Brak HOSTIFY_API_KEY (ani env, ani .env.local). Przerwane.");
  process.exit(1);
}

// ── Parsowanie argumentów ─────────────────────────────────────────
const argv = process.argv.slice(2);
const flags = {};
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith("--")) {
    const key = argv[i].slice(2);
    const hasVal = argv[i + 1] && !argv[i + 1].startsWith("--");
    flags[key] = hasVal ? argv[++i] : "true";
  }
}
if (flags.base) API_URL = flags.base;

const GROUP = flags.group;
const LEADER = flags.leader;
const UNITS = (flags.units || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const APPLY = flags.apply === "true" || flags.apply === true;

if (!GROUP || !LEADER || UNITS.length === 0) {
  console.error(
    "✗ Wymagane: --group <klucz> --leader <id> --units <id,id,...>\n" +
      "  Przykład: --group diasfera --leader 700069036 --units 700069025,700069027,...",
  );
  process.exit(1);
}
if (UNITS.includes(LEADER)) {
  console.error(
    `✗ Leader ${LEADER} nie może być też na liście --units. Usuń go z --units.`,
  );
  process.exit(1);
}

const ALL_IDS = [LEADER, ...UNITS].map((s) => Number(s));
const LEADER_ID = Number(LEADER);
const UNIT_IDS = UNITS.map((s) => Number(s));

// Definicje pól, których potrzebujemy.
const FIELDS = [
  { name: "mu_group", type: "text", purpose: "klucz grupy (np. diasfera)" },
  { name: "mu_role", type: "text", purpose: "leader | unit" },
];

// ── Klient HTTP ───────────────────────────────────────────────────
async function hostify(method, endpoint, body) {
  const url = endpoint.startsWith("http") ? endpoint : `${API_URL}${endpoint}`;
  const res = await fetch(url, {
    method,
    headers: {
      "x-api-key": API_KEY,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { _raw: text.slice(0, 400) };
  }
  return { ok: res.ok, status: res.status, json };
}

/** Z odpowiedzi GET /custom_fields wyłuskaj tablicę pól (różne możliwe klucze). */
function extractFieldList(json) {
  if (Array.isArray(json)) return json;
  for (const k of ["custom_fields", "customFields", "fields", "data"]) {
    if (Array.isArray(json?.[k])) return json[k];
  }
  return [];
}

/** Znajdź ID pola po nazwie (case-insensitive). */
function findFieldId(list, name) {
  const hit = list.find(
    (f) => String(f?.name ?? "").toLowerCase() === name.toLowerCase(),
  );
  return hit ? (hit.id ?? hit.custom_field_id ?? null) : null;
}

async function main() {
  console.log(`Hostify endpoint : ${API_URL}`);
  console.log(`Tryb             : ${APPLY ? "APPLY (zapis)" : "DRY-RUN (podgląd)"}`);
  console.log(`Grupa            : ${GROUP}`);
  console.log(`Leader           : ${LEADER_ID}`);
  console.log(`Units            : ${UNIT_IDS.join(", ")}`);

  // 1) Pobierz istniejące pola.
  const listResp = await hostify("GET", "/custom_fields");
  if (!listResp.ok) {
    console.error(
      `✗ GET /custom_fields → HTTP ${listResp.status}: ${JSON.stringify(listResp.json).slice(0, 200)}`,
    );
    process.exit(1);
  }
  const existing = extractFieldList(listResp.json);
  console.log(`\nIstniejące custom fields: ${existing.length}`);
  for (const f of existing) {
    console.log(`  • [${f.id ?? "?"}] ${f.name ?? "?"} (ref=${f.ref ?? "?"}, type=${f.type ?? "?"})`);
  }

  // 2) Zapewnij oba pola.
  const fieldIds = {};
  for (const def of FIELDS) {
    let id = findFieldId(existing, def.name);
    if (id) {
      console.log(`\n✓ Pole „${def.name}" już istnieje (id=${id}).`);
    } else if (!APPLY) {
      console.log(`\n[dry-run] Utworzyłbym pole „${def.name}" → POST /custom_fields {ref:"listing", name:"${def.name}", type:"${def.type}"}`);
    } else {
      console.log(`\n→ Tworzę pole „${def.name}" (${def.purpose})...`);
      const created = await hostify("POST", "/custom_fields", {
        ref: "listing",
        name: def.name,
        type: def.type,
      });
      if (!created.ok || created.json?.success === false) {
        console.error(`✗ Nie udało się utworzyć „${def.name}": HTTP ${created.status} ${JSON.stringify(created.json).slice(0, 200)}`);
        process.exit(1);
      }
      // Pobierz id z odpowiedzi albo ponownie z listy.
      id =
        created.json?.custom_field?.id ??
        created.json?.id ??
        findFieldId(extractFieldList((await hostify("GET", "/custom_fields")).json), def.name);
      if (!id) {
        console.error(`✗ Utworzono „${def.name}", ale nie odczytałem jego id. Sprawdź panel.`);
        process.exit(1);
      }
      console.log(`  ✓ utworzone, id=${id}`);
    }
    fieldIds[def.name] = id;
  }

  // 3) Zaplanuj przypisania wartości.
  const assignments = [
    { field: "mu_group", value: GROUP, listing_ids: ALL_IDS },
    { field: "mu_role", value: "leader", listing_ids: [LEADER_ID] },
    { field: "mu_role", value: "unit", listing_ids: UNIT_IDS },
  ];

  console.log(`\n── Przypisania wartości ──`);
  for (const a of assignments) {
    const fid = fieldIds[a.field];
    const label = `${a.field}=${a.value} → listingi [${a.listing_ids.join(", ")}]`;
    if (!APPLY) {
      console.log(`[dry-run] ${label}  (POST /custom_fields/set_values custom_field_id=${fid ?? "<nowe>"} )`);
      continue;
    }
    if (!fid) {
      console.error(`✗ Brak id pola ${a.field} — nie mogę ustawić wartości.`);
      process.exit(1);
    }
    const r = await hostify("POST", "/custom_fields/set_values", {
      custom_field_id: fid,
      value: a.value,
      listing_ids: a.listing_ids,
    });
    if (!r.ok || r.json?.success === false) {
      console.error(`✗ set_values nie powiodło się dla ${label}: HTTP ${r.status} ${JSON.stringify(r.json).slice(0, 200)}`);
      process.exit(1);
    }
    console.log(`  ✓ ${label}`);
  }

  if (!APPLY) {
    console.log(`\nDRY-RUN — NIC nie zapisano. Dodaj --apply żeby wykonać.`);
  } else {
    console.log(`\n✓ Gotowe. Teraz odpal sondę, by zobaczyć kształt custom_fields na listingu:`);
    console.log(`  node scripts/diagnose-multi-unit.mjs ${LEADER} ${UNITS.join(" ")} --checkin 2026-09-15 --checkout 2026-09-18 --guests 2`);
    console.log(`  (interesuje nas pole „custom_fields" w sekcji 2 i 5 — na jego podstawie domknę auto-wykrywanie grup w getListings()).`);
  }
}

main().catch((e) => {
  console.error("✗ Skrypt padł:", e);
  process.exit(1);
});
