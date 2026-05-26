#!/usr/bin/env node
/**
 * Weryfikacja konfiguracji Stripe dla Cockpit (#47 faktury).
 *
 * Sprawdza:
 *   1. Czy STRIPE_SECRET_KEY jest w .env.local
 *   2. Czy klucz to test mode (rk_test_* lub sk_test_*)
 *   3. Czy klucz ma uprawnienia do PaymentIntents.list (podstawowy access)
 *   4. Czy klucz ma uprawnienia do PaymentIntents.search (wymagane dla 47C)
 *   5. Czy są jakieś PI z metadata.invoiceRequested=true (kandydaci do fakturowania)
 *
 * Uruchom:
 *   cd cockpit && node scripts/check-stripe.mjs
 *
 * Wyjście exit code:
 *   0 — wszystko OK, można ruszać z 47B
 *   1 — błąd konfiguracji (klucz, permissions, .env)
 */

import Stripe from "stripe";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// ── Parser .env.local (cockpit nie używa dotenv) ─────────────────
function loadEnv() {
  const envPath = resolve(process.cwd(), ".env.local");
  let text;
  try {
    text = readFileSync(envPath, "utf8");
  } catch {
    console.error(`❌ Nie znaleziono ${envPath}`);
    console.error("   Uruchom skrypt z katalogu cockpit/, nie z root repo.");
    process.exit(1);
  }
  const env = {};
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed
      .slice(eq + 1)
      .trim()
      .replace(/^["']|["']$/g, ""); // strip surrounding quotes if present
    env[key] = value;
  }
  return env;
}

const env = loadEnv();
const key = env.STRIPE_SECRET_KEY;

// ── Test 1: klucz istnieje? ──────────────────────────────────────
if (!key) {
  console.error("❌ STRIPE_SECRET_KEY nie ustawiony w .env.local");
  console.error("   Dodaj na końcu .env.local:");
  console.error("     STRIPE_SECRET_KEY=rk_test_...");
  console.error("   (wygenerowany w Stripe Dashboard test mode → Settings → API keys → Create restricted key)");
  process.exit(1);
}

// ── Test 2: format klucza (test mode + ideally restricted) ───────
const isTestMode = key.startsWith("rk_test_") || key.startsWith("sk_test_");
const isRestricted = key.startsWith("rk_");

if (!isTestMode) {
  console.error("❌ Klucz NIE jest w test mode!");
  console.error(`   Otrzymany prefix: ${key.slice(0, 8)}`);
  console.error("   Oczekiwany: rk_test_* (restricted) lub sk_test_* (standard)");
  console.error("   ⚠️  Decyzja D3: zostajemy w test mode aż do #52. NIE używaj live keys.");
  process.exit(1);
}

const maskedKey = key.slice(0, 12) + "..." + key.slice(-4);
console.log(`🔑 Klucz Stripe: ${maskedKey}`);
console.log(`   Typ:  ${isRestricted ? "Restricted ✅ (best practice)" : "Standard ⚠️  (działa, ale rozważ restricted)"}`);
console.log(`   Mode: TEST ✅`);
console.log("");

const stripe = new Stripe(key);

// ── Test 3: PaymentIntents.list (podstawowy access) ──────────────
console.log("📡 Test 1/3: List wszystkich PaymentIntents (limit 5)...");
let allPI;
try {
  allPI = await stripe.paymentIntents.list({ limit: 5 });
  console.log(`   ✅ OK — pobrano ${allPI.data.length} PI`);
  if (allPI.data.length > 0) {
    console.log("");
    console.log("   Ostatnie PI w koncie:");
    for (const pi of allPI.data) {
      const meta = pi.metadata || {};
      const created = new Date(pi.created * 1000).toISOString().slice(0, 19).replace("T", " ");
      const amountStr = `${(pi.amount / 100).toFixed(2)} ${pi.currency.toUpperCase()}`;
      const siteStr = meta.site ? `site=${meta.site}` : "site=?";
      const invStr = meta.invoiceRequested === "true" ? "INV ✓" : "         ";
      console.log(`     ${pi.id}  ${created}  ${amountStr.padStart(14)}  ${pi.status.padEnd(10)}  ${siteStr.padEnd(16)}  ${invStr}`);
    }
  }
} catch (e) {
  console.error(`   ❌ FAIL: ${e.message}`);
  console.error("   Hint: Restricted key prawdopodobnie nie ma permission 'PaymentIntents: Read'");
  console.error("         Wróć do Stripe Dashboard → API keys → twój restricted key → Edit permissions");
  process.exit(1);
}

// ── Test 4: PaymentIntents.search (wymagane dla 47C) ─────────────
console.log("");
console.log("📡 Test 2/3: Search z filtrem (status=succeeded AND metadata.invoiceRequested=true)...");
try {
  const search = await stripe.paymentIntents.search({
    query: "status:'succeeded' AND metadata['invoiceRequested']:'true'",
    limit: 20,
  });
  console.log(`   ✅ OK — search działa, znaleziono ${search.data.length} kandydatów do fakturowania`);
  if (search.data.length > 0) {
    console.log("");
    console.log("   Kandydaci (PI z invoiceRequested=true):");
    for (const pi of search.data) {
      const meta = pi.metadata || {};
      const amountStr = `${(pi.amount / 100).toFixed(2)} ${pi.currency.toUpperCase()}`;
      console.log(`     ${pi.id}  ${amountStr.padStart(14)}  site=${(meta.site || "?").padEnd(12)}  NIP=${(meta.invoiceNIP || "?").padEnd(15)}  ${meta.invoiceCompany || "?"}`);
    }
  } else {
    console.log("   (brak PI z invoiceRequested=true — to OK jeśli jeszcze nikt nie zaznaczył checkbox \"chcę fakturę\" podczas rezerwacji)");
  }
} catch (e) {
  console.error(`   ❌ FAIL: ${e.message}`);
  if (e.message.includes("permission")) {
    console.error("   Hint: Search może wymagać dodatkowych permissions — sprawdź dokumentację:");
    console.error("         https://docs.stripe.com/search");
  }
  process.exit(1);
}

// ── Test 5: brands z .env.local zgodne ze Stripe? ────────────────
console.log("");
console.log("📡 Test 3/3: Mapowanie brand'ów z .env.local na PI w Stripe...");
const brandKeys = ["CHILLIN", "PIETRYNA"];
const brandsConfigured = brandKeys
  .filter((k) => env[`BRAND_${k}_NAME`] && env[`BRAND_${k}_HOSTIFY_KEY`])
  .map((k) => ({
    key: k.toLowerCase(),
    name: env[`BRAND_${k}_NAME`],
    expectedMetaSite: k.toLowerCase(), // np. "chillin", "pietryna"
  }));

console.log(`   Brand'y skonfigurowane w .env.local: ${brandsConfigured.map((b) => b.name).join(", ") || "(żadne)"}`);

const siteSet = new Set(allPI.data.map((pi) => pi.metadata?.site).filter(Boolean));
console.log(`   Brand'y znalezione w metadata PI: ${[...siteSet].join(", ") || "(żadne PI nie ma metadata.site)"}`);

const expectedSites = brandsConfigured.map((b) => b.expectedMetaSite);
const missing = expectedSites.filter((s) => !siteSet.has(s));
const orphan = [...siteSet].filter((s) => !expectedSites.includes(s));
if (missing.length > 0 && allPI.data.length > 0) {
  console.log(`   ℹ️  W ostatnich 5 PI nie ma site=${missing.join(", site=")} — to OK jeśli ten brand jeszcze nie miał płatności`);
}
if (orphan.length > 0) {
  console.log(`   ⚠️  W PI są site=${orphan.join(", site=")} — ale brak konfiguracji BRAND_*_NAME w .env.local`);
  console.log("       (możliwe że brand został usunięty z .env.local ale stare PI zostały — niegroźne)");
}

console.log("");
console.log("🎉 Wszystko działa! Cockpit może czytać Stripe API.");
console.log("   Następny krok: Sub-faza 47B — dodanie tabeli invoiced_payments w cockpit.db");
process.exit(0);
