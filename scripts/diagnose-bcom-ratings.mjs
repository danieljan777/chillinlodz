#!/usr/bin/env node
/**
 * Diagnoza ocen Booking.com — porównuje 3 źródła dla każdego apartamentu:
 *   1. Nasz algorytm fetchAllBcomRatings (auto-detect BCom + parent rollup)
 *   2. Hostify `rating_data` z /listings/{id} (Hostify natywna agregacja, może
 *      zawierać Airbnb + Booking razem)
 *   3. Surowe statystyki: min/max/count per integration_id (żeby zobaczyć
 *      jakie integracje są w Hostify i co algorytm wykrywa jako BCom)
 *
 * Output pokazuje gdzie nasza agregacja rozjeżdża się z Hostify rating_data.
 * Daniel porównuje wynik z faktycznym Booking.com (manual check).
 *
 * Użycie:
 *   cd ~/Pobrane/chillinlodz.pl
 *   node scripts/diagnose-bcom-ratings.mjs
 *
 * Wymagania: HOSTIFY_API_KEY w .env.local
 */

import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const SLUG_TO_HOSTIFY_ID = {
  "apartament-serce-lodzi": "700038923",
  "obywatelska-lotnisko-airport-parking-balkon-z-widokiem-klima": "700039014",
  "ksiezy-mlyn-retreat-centrum-parking": "700039015",
  "manufaktura-orientarium-quiet-app": "700039020",
  "manufaktura-old-jewish-district2": "700039023",
  "million-lights-park-residence-central-lodz-parking": "700039024",
  "off-piotrkowska-spot": "700039025",
  "piotrkowska-77": "700039026",
  "photo-and-video-old-factory-view": "700039028",
  "piotrkowska-50-narutowicza-five-room-elite-enclave-new-listing": "700039029",
  "piotrkowska-green-quiet-spot": "700039032",
  "piotrkowska-mainstreet-secure": "700039034",
  "historic-residence-pomorska-ii-7": "700039036",
  "targowa-53-green-central": "700039038",
  "targowa-53b": "700039121",
  "targowa-53b-2": "700039126",
  "space-age-residence": "700039301",
  "targowa-luxury-3-bedroom-apartment-free-parking": "700052399",
  "monopolis-active-studio-gym-parking": "700064276",
  "wolczanska-222-3-bedroom-apartment-parking": "700064287",
  "pietryna-103a": "700052613",
  "pietryna-103b": "700052615",
};

function loadEnv() {
  const __filename = fileURLToPath(import.meta.url);
  const dir = dirname(dirname(__filename));
  const env = {};
  const content = readFileSync(resolve(dir, ".env.local"), "utf8");
  for (const line of content.split("\n")) {
    const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return env;
}

async function hostifyGet(path, apiKey, apiUrl) {
  const url = path.startsWith("http") ? path : `${apiUrl}${path}`;
  const res = await fetch(url, {
    method: "GET",
    headers: { "x-api-key": apiKey, Accept: "application/json" },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Hostify ${res.status} ${path}: ${body.slice(0, 200)}`);
  }
  return res.json();
}

async function main() {
  const env = loadEnv();
  const apiKey = env.HOSTIFY_API_KEY;
  const apiUrl = env.HOSTIFY_API_URL || "https://api-rms.hostify.com";

  if (!apiKey) {
    console.error("❌ HOSTIFY_API_KEY not in .env.local");
    process.exit(1);
  }

  // ────────────────────────────────────────────────────────────────
  // STEP 1: fetch all reviews (paginated)
  // ────────────────────────────────────────────────────────────────
  console.log("🔍 Step 1: pobieram WSZYSTKIE reviews z Hostify /reviews ...\n");
  const allReviews = [];
  let page = 1;
  const PER_PAGE = 200;
  while (page <= 10) {
    const data = await hostifyGet(
      `/reviews?per_page=${PER_PAGE}&page=${page}`,
      apiKey,
      apiUrl
    );
    const reviews = data.reviews || [];
    for (const r of reviews) {
      if (typeof r.rating !== "number" || r.rating <= 0) continue;
      if (typeof r.listing_id !== "number") continue;
      allReviews.push({
        id: r.id,
        listing_id: r.listing_id,
        parent_listing_id:
          typeof r.parent_listing_id === "number" ? r.parent_listing_id : null,
        integration_id: r.integration_id,
        rating: r.rating,
        text: (r.comments || r.feedback || r.improve_comments || "").trim(),
      });
    }
    console.log(`   page ${page}: ${reviews.length} reviews`);
    if (reviews.length < PER_PAGE) break;
    page++;
  }
  console.log(`✓ Total: ${allReviews.length} reviews\n`);

  // ────────────────────────────────────────────────────────────────
  // STEP 2: per-integration stats — zobacz które są BCom (max > 5)
  // ────────────────────────────────────────────────────────────────
  console.log("═══════════════════════════════════════════════════════════════");
  console.log("STEP 2: STATYSTYKI per integration_id");
  console.log("═══════════════════════════════════════════════════════════════");
  const byIntegration = new Map();
  for (const r of allReviews) {
    const cur = byIntegration.get(r.integration_id) || {
      count: 0,
      min: Infinity,
      max: 0,
      sum: 0,
    };
    cur.count++;
    cur.min = Math.min(cur.min, r.rating);
    cur.max = Math.max(cur.max, r.rating);
    cur.sum += r.rating;
    byIntegration.set(r.integration_id, cur);
  }
  console.log("integration_id  count   min   max   avg    classified_as");
  const bcomIntegrations = new Set();
  for (const [iid, s] of byIntegration.entries()) {
    const avg = s.sum / s.count;
    const classified = s.max > 5 ? "BCom (1-10)" : "Airbnb (1-5)";
    if (s.max > 5) bcomIntegrations.add(iid);
    console.log(
      `  ${String(iid).padEnd(13)} ${String(s.count).padEnd(6)} ${s.min.toFixed(2).padEnd(5)} ${s.max.toFixed(2).padEnd(5)} ${avg.toFixed(2).padEnd(6)} ${classified}`
    );
  }
  console.log(`\n→ BCom integration IDs: [${Array.from(bcomIntegrations).join(", ")}]\n`);

  // ────────────────────────────────────────────────────────────────
  // STEP 2.5: spróbuj zidentyfikować nazwy integracji
  // ────────────────────────────────────────────────────────────────
  console.log("🔍 Step 2.5: identyfikuję NAZWY integracji...\n");
  const integrationNames = new Map();
  // Próbuj różnych endpointów Hostify
  for (const endpoint of ["/channels", "/integrations", "/users/integrations"]) {
    try {
      const data = await hostifyGet(endpoint, apiKey, apiUrl);
      const items = data?.channels || data?.integrations || data?.data || [];
      if (Array.isArray(items) && items.length > 0) {
        console.log(`✓ ${endpoint} zwrócił ${items.length} integracji`);
        for (const item of items) {
          const id = item.id;
          const name =
            item.nickname || item.name || item.channel_name || item.title || item.type || "?";
          integrationNames.set(id, name);
        }
        // Wypisz TYLKO te z naszego setu BCom + Airbnb
        console.log("Integracje z reviews w naszej puli:");
        for (const [iid, s] of byIntegration.entries()) {
          const name = integrationNames.get(iid) || "(unknown)";
          const cls = s.max > 5 ? "BCom 1-10" : "Airbnb 1-5";
          console.log(`     ${iid} → "${name}" (${cls}, ${s.count} reviews, avg ${(s.sum / s.count).toFixed(2)})`);
        }
        console.log("");
        break;
      }
    } catch (e) {
      console.log(`   ${endpoint}: ${e.message.slice(0, 60)}`);
    }
  }
  if (integrationNames.size === 0) {
    console.log("⚠ Nie udało się pobrać nazw integracji — żaden endpoint nie zadziałał");
    console.log("  Identyfikuj integracje po największej liczbie reviews:");
    const sorted = [...byIntegration.entries()].sort((a, b) => b[1].count - a[1].count);
    for (const [iid, s] of sorted) {
      console.log(`     ${iid}: ${s.count} reviews → prawdopodobnie ${iid === sorted[0][0] ? "Booking.com (główne)" : iid === sorted[1][0] ? "Booking.com (drugie konto)?" : "inny kanał"}`);
    }
    console.log("");
  }

  // ────────────────────────────────────────────────────────────────
  // STEP 3: nasz algorytm — per listing rollup z parent_listing_id
  // ────────────────────────────────────────────────────────────────
  console.log("═══════════════════════════════════════════════════════════════");
  console.log("STEP 3: AGREGACJA per listing (parent_listing_id rollup)");
  console.log("═══════════════════════════════════════════════════════════════");
  const ourAggregation = new Map();
  for (const r of allReviews) {
    if (!bcomIntegrations.has(r.integration_id)) continue;
    const targetId = r.parent_listing_id ?? r.listing_id;
    const cur = ourAggregation.get(targetId) || { sum: 0, count: 0 };
    cur.sum += r.rating;
    cur.count++;
    ourAggregation.set(targetId, cur);
  }

  // ────────────────────────────────────────────────────────────────
  // STEP 4: pobierz Hostify rating_data per listing dla porównania
  // ────────────────────────────────────────────────────────────────
  console.log("\n🔍 Step 4: pobieram Hostify rating_data per listing...\n");

  const tableRows = [];
  for (const [slug, hostifyId] of Object.entries(SLUG_TO_HOSTIFY_ID)) {
    const id = Number(hostifyId);
    let hostifyRating = null;
    let hostifyReviews = null;
    let hostifyNickname = "?";
    try {
      const data = await hostifyGet(
        `/listings/${id}?include_related_objects=1`,
        apiKey,
        apiUrl
      );
      hostifyNickname = data?.listing?.nickname || "?";
      const rd = data?.rating ?? data?.listing?.rating_data;
      if (rd) {
        hostifyRating = typeof rd.rating === "number" ? rd.rating : null;
        hostifyReviews = typeof rd.reviews === "number" ? rd.reviews : null;
      }
    } catch (e) {
      hostifyNickname = `(API error: ${e.message.slice(0, 30)})`;
    }

    const ours = ourAggregation.get(id);
    const ourRating = ours ? (ours.sum / ours.count).toFixed(2) : "—";
    const ourCount = ours ? String(ours.count) : "0";

    // Sprawdź też czy są reviews z parent != listing_id (czyli czy ten listing
    // jest "parentem" dla innych)
    const childCount = allReviews.filter(
      (r) =>
        bcomIntegrations.has(r.integration_id) &&
        r.parent_listing_id === id &&
        r.listing_id !== id
    ).length;
    const ownCount = allReviews.filter(
      (r) =>
        bcomIntegrations.has(r.integration_id) &&
        r.listing_id === id &&
        r.parent_listing_id === null
    ).length;

    // Breakdown per integration_id dla tego listingu (rolled up po parent_id)
    const perIntegration = new Map();
    for (const r of allReviews) {
      if (!bcomIntegrations.has(r.integration_id)) continue;
      const targetId = r.parent_listing_id ?? r.listing_id;
      if (targetId !== id) continue;
      const cur = perIntegration.get(r.integration_id) || {
        sum: 0,
        count: 0,
      };
      cur.sum += r.rating;
      cur.count++;
      perIntegration.set(r.integration_id, cur);
    }

    tableRows.push({
      slug,
      hostifyId,
      hostifyNickname,
      ourRating,
      ourCount,
      hostifyRating: hostifyRating !== null ? hostifyRating.toFixed(2) : "—",
      hostifyReviews: hostifyReviews !== null ? String(hostifyReviews) : "—",
      childCount,
      ownCount,
      perIntegration,
    });
  }

  // ────────────────────────────────────────────────────────────────
  // STEP 5: porównawcza tabela
  // ────────────────────────────────────────────────────────────────
  console.log("═══════════════════════════════════════════════════════════════════════════════");
  console.log("STEP 5: PORÓWNANIE — nasza agregacja vs Hostify rating_data");
  console.log("═══════════════════════════════════════════════════════════════════════════════");
  console.log("nickname     | our_rat | our_cnt | hostify_rat | hostify_cnt | child | own");
  console.log("─────────────┼─────────┼─────────┼─────────────┼─────────────┼───────┼─────");
  for (const row of tableRows) {
    const mismatch =
      row.hostifyRating !== "—" &&
      row.ourRating !== "—" &&
      Math.abs(parseFloat(row.hostifyRating) - parseFloat(row.ourRating)) > 0.1;
    const marker = mismatch ? " ⚠" : "";
    console.log(
      `  ${row.hostifyNickname.padEnd(11)}| ${row.ourRating.padEnd(8)}| ${row.ourCount.padEnd(8)}| ${row.hostifyRating.padEnd(12)}| ${row.hostifyReviews.padEnd(12)}| ${String(row.childCount).padEnd(6)}| ${row.ownCount}${marker}`
    );
  }

  console.log("");
  // Per-integration breakdown — kluczowa diagnoza!
  console.log("");
  console.log("═══════════════════════════════════════════════════════════════════════════════");
  console.log("STEP 5b: BREAKDOWN per konto BCom dla każdego apartamentu");
  console.log("═══════════════════════════════════════════════════════════════════════════════");
  for (const row of tableRows) {
    if (row.perIntegration.size === 0) continue;
    console.log(`${row.hostifyNickname.padEnd(12)} (${row.slug.slice(0, 40)})`);
    for (const [iid, s] of row.perIntegration.entries()) {
      const name = integrationNames.get(iid) || `(${iid})`;
      const avg = (s.sum / s.count).toFixed(2);
      console.log(`    ${name.padEnd(35)} → ${avg} (${s.count} reviews)`);
    }
    console.log("");
  }

  console.log("Legend:");
  console.log("  our_rat/cnt     — średnia/count z naszego algorytmu (tylko BCom, parent rollup)");
  console.log("  hostify_rat/cnt — co Hostify zwraca w /listings/{id} rating_data");
  console.log("  child           — ile reviews ma parent_listing_id wskazujące na ten listing");
  console.log("  own             — ile reviews ma listing_id=this AND parent_listing_id=null");
  console.log("  ⚠               — różnica > 0.1 między nami a Hostify");
  console.log("");

  // ────────────────────────────────────────────────────────────────
  // STEP 6: szczegółowy dump dla mismatchy
  // ────────────────────────────────────────────────────────────────
  const mismatches = tableRows.filter(
    (r) =>
      r.hostifyRating !== "—" &&
      r.ourRating !== "—" &&
      Math.abs(parseFloat(r.hostifyRating) - parseFloat(r.ourRating)) > 0.1
  );
  if (mismatches.length > 0) {
    console.log("═══════════════════════════════════════════════════════════════");
    console.log(`MISMATCHY (${mismatches.length} apartamentów):`);
    console.log("═══════════════════════════════════════════════════════════════");
    for (const m of mismatches) {
      console.log(
        `  ⚠ ${m.hostifyNickname} (slug=${m.slug})`
      );
      console.log(
        `      Nasza:    ${m.ourRating} (${m.ourCount} reviews) — TYLKO BCom integration`
      );
      console.log(
        `      Hostify:  ${m.hostifyRating} (${m.hostifyReviews} reviews) — może include Airbnb`
      );
      const diff = parseFloat(m.hostifyRating) - parseFloat(m.ourRating);
      console.log(`      Diff:     ${diff > 0 ? "+" : ""}${diff.toFixed(2)}`);
      console.log("");
    }
  } else {
    console.log("✓ Brak mismatchy > 0.1 między naszą agregacją a Hostify.");
  }

  console.log("\n✓ Done.");
}

main().catch((e) => {
  console.error("\n❌ Error:", e.message);
  process.exit(1);
});
