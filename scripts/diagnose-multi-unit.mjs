#!/usr/bin/env node
/**
 * Diagnoza Multi-Unit (Hostify) — READ-ONLY.
 *
 * Cel: ustalić EMPIRYCZNIE, co `api-rms.hostify.com` faktycznie zwraca dla
 * NASZEGO klucza API po włączeniu Calendar Service v2 + Multi Unit i utworzeniu
 * property group w panelu Hostify.
 *
 * Dlaczego to konieczne: dokumentacja "Multi-Unit Rental Types" opisuje pola
 * (is_multi_unit / total_units / available_units / quantity) w kontekście
 * "Websites API 3.1" — czyli booking-engine Hostify / wtyczki WordPress.
 * chillinlodz.pl ma WŁASNY headless frontend (Next.js) i woła api-rms wprost.
 * Te pola mogą, ale NIE MUSZĄ być wystawione na tym samym endpoincie. Bez
 * empirycznej weryfikacji nie wolno pisać kodu checkout/webhook — bo gdyby
 * api-rms nie liczył wolnych jednostek, dostępność trzeba policzyć po naszej
 * stronie (skan kalendarzy sibling-listingów).
 *
 * Skrypt NIE tworzy żadnych rezerwacji i NIE modyfikuje niczego — same GET-y.
 *
 * Uruchomienie (lokalnie lub na vh.pl, najlepiej PO utworzeniu grupy):
 *   # 1) baseline — same listings, skan pól multi-unit (działa nawet przed grupą):
 *   node scripts/diagnose-multi-unit.mjs
 *
 *   # 2) pełna diagnoza grupy (leader + jednostki) z datami testowymi:
 *   node scripts/diagnose-multi-unit.mjs <LEADING_ID> <UNIT_ID> [UNIT_ID...] \
 *        --checkin 2026-09-15 --checkout 2026-09-18 --guests 2
 *
 * Czyta HOSTIFY_API_KEY + HOSTIFY_API_URL z .env.local (jak sync-hostify-cache.mjs).
 * Na vh.pl pamiętaj o `source ~/nodevenv/chillinlodz/24/bin/activate` przed `node`.
 *
 * Exit codes: 0 = OK, 1 = błąd konfiguracji / sieci.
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
    console.warn(`[diagnoza] Nie mogę odczytać .env.local: ${e.message}`);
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
const positional = [];
const flags = {};
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith("--")) {
    const key = argv[i].slice(2);
    const hasVal = argv[i + 1] && !argv[i + 1].startsWith("--");
    flags[key] = hasVal ? argv[++i] : "true";
  } else {
    positional.push(argv[i]);
  }
}
const leadingId = positional[0] || null;
const unitIds = positional.slice(1);
const checkin = flags.checkin || null;
const checkout = flags.checkout || null;
const guests = flags.guests || "2";
// --base <url> — wskaż INNY host (np. Websites API 3.1) zachowując ten sam klucz.
// Domyślnie celujemy w api-rms (PMS). Websites API ma własny host/ścieżki — gdy
// poznamy je z Developer Portalu, retargetujemy sondę bez zmian w kodzie.
if (flags.base) API_URL = flags.base;

// Pola-LICZNIKI jednostek z dokumentacji "Websites API 3.1" (booking-engine).
const COUNTER_RE =
  /multi.?unit|is_multi|total_units|available_units|free_units|units_available|num_units|unit_count|listing_group|property_group|group_id|\bquantity\b/i;
// Natywne prymitywy linkujące Hostify — tak grupa może się objawić na api-rms.
const LINK_RE = /parent_listing|master_calendar/i;

async function hostifyGet(endpoint, params) {
  const url = new URL(
    endpoint.startsWith("http") ? endpoint : `${API_URL}${endpoint}`,
  );
  if (params)
    for (const [k, v] of Object.entries(params))
      url.searchParams.set(k, String(v));
  const res = await fetch(url.toString(), {
    headers: {
      "x-api-key": API_KEY,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { _raw: text.slice(0, 500) };
  }
  return { ok: res.ok, status: res.status, json };
}

/** Wartości "puste" które ignorujemy przy prymitywach linkujących. */
function isTrivial(v) {
  return v === 0 || v === null || v === "" || v === false || v === "0";
}

/**
 * Rekurencyjnie zbiera interesujące pola: LICZNIKI jednostek (zawsze) oraz
 * prymitywy linkujące (tylko gdy mają NIEPUSTĄ wartość). Liczniki oznaczamy
 * sufiksem „⟵ COUNTER" żeby łatwo odróżnić je w raporcie.
 */
function scanKeys(obj, path = "", hits = []) {
  if (obj === null || typeof obj !== "object") return hits;
  for (const [k, v] of Object.entries(obj)) {
    const p = path ? `${path}.${k}` : k;
    const isCounter = COUNTER_RE.test(k);
    const isLink = LINK_RE.test(k) && !isTrivial(v);
    if (isCounter || isLink) {
      const preview =
        v !== null && typeof v === "object"
          ? `<${Array.isArray(v) ? "array[" + v.length + "]" : "object"}>`
          : JSON.stringify(v);
      hits.push(`${p} = ${preview}${isCounter ? "  ⟵ COUNTER" : ""}`);
    }
    if (v && typeof v === "object" && !Array.isArray(v)) scanKeys(v, p, hits);
    else if (Array.isArray(v) && v.length && typeof v[0] === "object")
      scanKeys(v[0], `${p}[0]`, hits);
  }
  return hits;
}

function section(title) {
  console.log("\n" + "═".repeat(72) + `\n  ${title}\n` + "═".repeat(72));
}

// Pola, których wartości chcemy widzieć WPROST — tak grupa multi-unit objawia
// się na DETALU listingu w Hostify. Po aktywacji grupy spodziewamy się:
//   is_leading_listing=1 na leaderze, listing_group_id=<id grupy> na wszystkich 7,
//   ewentualnie nowy wirtualny listing z is_multi_unit_virtual=1.
const KNOWN_MU_FIELDS = [
  "id",
  "name",
  "nickname",
  "is_listed",
  "listing_status",
  "is_leading_listing",
  "listing_group_id",
  "is_multi_unit_virtual",
  "is_unit_pricing_different",
  "inherit_parent_property",
  "unit",
  "meta_listing",
  "target_id",
  "parent_listing_id",
  "channel_listing_id",
  "master_calendar",
  "calendar_service",
  "person_capacity",
  "guests_included",
  // custom_fields — kandydat na konwencję automatycznego wykrywania grup
  // (np. mu_group=diasfera, mu_role=leader/unit) bez zmian w kodzie.
  "custom_fields",
];

function printKnownFields(listing, indent = "   ") {
  if (!listing) {
    console.log(`${indent}(brak obiektu listing w odpowiedzi)`);
    return;
  }
  for (const f of KNOWN_MU_FIELDS) {
    if (f in listing) console.log(`${indent}${f} = ${JSON.stringify(listing[f])}`);
  }
}

async function main() {
  console.log(`Hostify endpoint : ${API_URL}`);
  console.log(`Klucz API        : ${API_KEY.slice(0, 4)}… (${API_KEY.length} znaków)`);
  if (leadingId) console.log(`Leading listing  : ${leadingId}`);
  if (unitIds.length) console.log(`Unit listings    : ${unitIds.join(", ")}`);
  if (checkin && checkout) console.log(`Termin testowy   : ${checkin} → ${checkout} (${guests} gości)`);
  if (flags["group-id"]) console.log(`Group ID         : ${flags["group-id"]}`);

  // 1) Wszystkie listings — czy api-rms w ogóle wystawia pola multi-unit?
  section("1) GET /listings — skan pól multi-unit na wszystkich listingach");
  const listResp = await hostifyGet("/listings", { per_page: 50, page: 1 });
  if (!listResp.ok) {
    console.error(
      `✗ /listings → HTTP ${listResp.status}: ${JSON.stringify(listResp.json).slice(0, 300)}`,
    );
    process.exit(1);
  }
  const listings = listResp.json.listings || [];
  console.log(`Pobrano ${listings.length} listingów (total=${listResp.json.total ?? "?"}).`);
  if (listings[0]) {
    console.log(`\nWszystkie klucze pierwszego listingu:`);
    console.log("  " + Object.keys(listings[0]).sort().join(", "));
  }
  // Czy którykolwiek listing wystawia LICZNIK jednostek (pole z dokumentacji)?
  const counterListings = listings.filter((l) =>
    scanKeys(l).some((h) => h.includes("⟵ COUNTER")),
  );
  if (counterListings.length === 0) {
    console.log(`\n⚠ WYNIK: ŻADEN listing nie ma pola-LICZNIKA jednostek`);
    console.log(`  (is_multi_unit / total_units / available_units / quantity).`);
    console.log(`  → Jeśli tak samo będzie PO włączeniu Multi Unit, dostępność jednostek`);
    console.log(`    policzymy po NASZEJ stronie (skan kalendarzy sibling-listingów).`);
  } else {
    console.log(`\n✓ WYNIK: listingi z LICZNIKIEM jednostek: ${counterListings.length}`);
    for (const l of counterListings) {
      console.log(`  • [${l.id}] ${l.name || l.nickname || "?"}`);
      for (const hit of scanKeys(l)) console.log(`      ${hit}`);
    }
  }

  // Natywne prymitywy linkujące Hostify (parent_listing_id / master_calendar),
  // tylko niepuste. Tak grupa może objawić się na api-rms bez pól-liczników.
  const linked = listings
    .map((l) => ({
      l,
      hits: scanKeys(l).filter((h) => !h.includes("⟵ COUNTER")),
    }))
    .filter((x) => x.hits.length > 0);
  console.log(`\nPrymitywy linkujące (parent_listing_id / master_calendar), niepuste:`);
  if (linked.length === 0) {
    console.log(`  (brak — żaden listing nie ma parenta ani master_calendar)`);
  } else {
    for (const { l, hits } of linked)
      console.log(`  • [${l.id}] ${l.name || l.nickname || "?"} — ${hits.join("; ")}`);
  }

  // Klastry identycznych nazw — najlepsi kandydaci na grupę multi-unit.
  const byName = new Map();
  for (const l of listings) {
    const key = (l.name || l.nickname || "?").trim();
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key).push(l.id);
  }
  const clusters = [...byName.entries()].filter(([, ids]) => ids.length > 1);
  if (clusters.length) {
    console.log(`\nKlastry identycznych nazw (kandydaci na grupę multi-unit):`);
    for (const [name, ids] of clusters)
      console.log(`  • „${name}" ×${ids.length}: ${ids.join(", ")}`);
  }

  // 2) Detal leadera — pełen zestaw pól + rekurencyjny skan multi-unit.
  if (leadingId) {
    section(`2) GET /listings/${leadingId}?include_related_objects=1 — detal leadera`);
    const detail = await hostifyGet(`/listings/${leadingId}`, {
      include_related_objects: 1,
    });
    console.log(`HTTP ${detail.status}. Top-level klucze: ${Object.keys(detail.json).sort().join(", ")}`);
    if (detail.json.listing)
      console.log(`listing.* klucze: ${Object.keys(detail.json.listing).sort().join(", ")}`);
    const hits = scanKeys(detail.json);
    if (hits.length) {
      console.log(`Pola multi-unit (rekurencyjnie):`);
      for (const h of hits) console.log(`   ${h}`);
    } else {
      console.log(`⚠ Brak pól multi-unit w detalu leadera.`);
    }
    console.log(`\nZnane pola multi-unit (wartości na leaderze):`);
    printKnownFields(detail.json.listing);
  }

  // 3) Kalendarz leadera — czy dzień niesie licznik wolnych jednostek?
  if (leadingId && checkin && checkout) {
    section(`3) GET /calendar (leader ${leadingId}, ${checkin}→${checkout}) — licznik jednostek?`);
    const cal = await hostifyGet("/calendar", {
      listing_id: leadingId,
      start_date: checkin,
      end_date: checkout,
      per_page: 60,
    });
    console.log(`HTTP ${cal.status}.`);
    const days = cal.json.calendar || [];
    if (days[0]) {
      console.log(`Klucze dnia kalendarza: ${Object.keys(days[0]).sort().join(", ")}`);
      console.log(`Pierwszy dzień: ${JSON.stringify(days[0])}`);
      const calHits = scanKeys(days[0]);
      console.log(
        calHits.length
          ? `Pola multi-unit w dniu: ${calHits.join("; ")}`
          : `⚠ Dzień kalendarza NIE ma pól multi-unit — status jest binarny (available/booked).`,
      );
    } else {
      console.log(`Brak dni w odpowiedzi (sprawdź daty / dostępność).`);
    }
  }

  // 4) Cena leadera — kształt odpowiedzi (per jednostkę).
  if (leadingId && checkin && checkout) {
    section(`4) GET /listings/price (leader ${leadingId}) — kształt ceny`);
    const price = await hostifyGet("/listings/price", {
      listing_id: leadingId,
      start_date: checkin,
      end_date: checkout,
      guests,
      include_fees: 1,
    });
    console.log(`HTTP ${price.status}. success=${price.json.success}`);
    console.log(`price = ${JSON.stringify(price.json.price ?? price.json).slice(0, 400)}`);
  }

  // 5) Jednostki sibling — szybka kontrola każdej.
  if (unitIds.length) {
    section(`5) Sibling units — kontrola każdej jednostki (${unitIds.length})`);
    for (const uid of unitIds) {
      const d = await hostifyGet(`/listings/${uid}`, {
        include_related_objects: 1,
      });
      const L = d.json?.listing;
      const name = L?.name || L?.nickname || "?";
      console.log(`\n  • [${uid}] ${name} — HTTP ${d.status}`);
      printKnownFields(L, "      ");
    }
  }

  // 6) Niedokumentowane endpointy grup multi-unit (skan read-only).
  section("6) Niedokumentowane endpointy grup multi-unit (skan GET)");
  const candidateEndpoints = [
    "/multi_unit",
    "/multi_units",
    "/multi_unit_groups",
    "/listing_groups",
    "/listing_group",
    "/listings/groups",
    "/groups",
    "/rental_type_groups",
    "/property_groups",
  ];
  for (const ep of candidateEndpoints) {
    const r = await hostifyGet(ep);
    const note = r.ok
      ? `klucze: ${Object.keys(r.json).join(", ").slice(0, 180)}`
      : r.json?.error || "";
    console.log(`  ${r.ok ? "✓" : "·"} GET ${ep} → HTTP ${r.status} ${note}`);
  }
  if (flags["group-id"]) {
    const gid = flags["group-id"];
    console.log(`\n  Endpointy dla konkretnej grupy (id=${gid}):`);
    for (const ep of [
      `/multi_unit/${gid}`,
      `/multi_units/${gid}`,
      `/listing_groups/${gid}`,
      `/listings/children/${gid}`,
      `/listings/${gid}`,
    ]) {
      const r = await hostifyGet(ep);
      const note = r.ok
        ? `body: ${JSON.stringify(r.json).slice(0, 240)}`
        : r.json?.error || "";
      console.log(`  ${r.ok ? "✓" : "·"} GET ${ep} → HTTP ${r.status} ${note}`);
    }
  }

  // 7) POST /reservations z quantity — test RĘCZNY (skrypt nic nie tworzy).
  section("7) POST /reservations z 'quantity' — test RĘCZNY (skrypt NIC nie tworzy)");
  console.log(`Aby sprawdzić, czy api-rms akceptuje 'quantity' i zwraca tablicę`);
  console.log(`'reservations' ze wspólnym 'confirmation_code', wykonaj ŚWIADOMIE`);
  console.log(`osobny test na DALEKIM terminie, a potem anuluj rezerwacje. Nie robimy`);
  console.log(`tego automatycznie — to zapisuje realne rezerwacje w produkcyjnym Hostify.`);

  console.log(`\n✓ Diagnoza zakończona. Skopiuj CAŁY output i wklej mi go —`);
  console.log(`  na jego podstawie zaprojektuję implementację (za feature flagą).`);
}

main().catch((e) => {
  console.error("✗ Diagnoza padła:", e);
  process.exit(1);
});
