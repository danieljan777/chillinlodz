#!/usr/bin/env node
/**
 * Generator credenctiali dla Cockpit admina.
 *
 * Uruchom raz przed pierwszym deployem:
 *   node scripts/admin-setup.mjs
 *
 * Skrypt:
 *   1. Zapyta o email i hasło (interaktywnie)
 *   2. Wygeneruje bcrypt hash hasła
 *   3. Wygeneruje TOTP secret + URL otpauth://
 *   4. Pokaże QR code w terminalu (do zeskanowania w Google Authenticator)
 *   5. Wypisze gotowy fragment .env.local do skopiowania
 */

import bcrypt from "bcryptjs";
import { authenticator } from "otplib";
import qrcode from "qrcode";
import readline from "node:readline";

authenticator.options = { digits: 6, step: 30 };

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

function ask(q) {
  return new Promise((resolve) => rl.question(q, (a) => resolve(a)));
}

function askPassword(q) {
  return new Promise((resolve) => {
    process.stdout.write(q);
    process.stdin.setRawMode(true);
    let password = "";
    const onData = (key) => {
      const k = key.toString();
      if (k === "\r" || k === "\n") {
        process.stdin.setRawMode(false);
        process.stdin.removeListener("data", onData);
        process.stdout.write("\n");
        resolve(password);
        return;
      }
      if (k === "") {
        // Ctrl+C
        process.exit();
      }
      if (k === "" || k === "\b") {
        // Backspace
        if (password.length > 0) {
          password = password.slice(0, -1);
          process.stdout.write("\b \b");
        }
        return;
      }
      password += k;
      process.stdout.write("*");
    };
    process.stdin.on("data", onData);
  });
}

console.log("\n╔════════════════════════════════════════════════════╗");
console.log("║          COCKPIT — admin setup wizard              ║");
console.log("╚════════════════════════════════════════════════════╝\n");

const email = (await ask("Email administratora: ")).trim().toLowerCase();
if (!email.includes("@")) {
  console.error("✗ Nieprawidłowy email");
  process.exit(1);
}

const password = await askPassword("Hasło (min. 12 znaków): ");
if (password.length < 12) {
  console.error("\n✗ Hasło zbyt krótkie (min. 12 znaków)");
  process.exit(1);
}

const password2 = await askPassword("Powtórz hasło: ");
if (password !== password2) {
  console.error("\n✗ Hasła się nie zgadzają");
  process.exit(1);
}

console.log("\n⏳ Generuję hash hasła + secret TOTP...\n");

const passwordHash = await bcrypt.hash(password, 10);
const totpSecret = authenticator.generateSecret();
const otpauthUri = authenticator.keyuri(email, "Cockpit", totpSecret);

console.log("┌──────────────────────────────────────────────────┐");
console.log("│  KROK 1 — Zeskanuj QR poniższy w aplikacji:      │");
console.log("│  Google Authenticator / Authy / 1Password        │");
console.log("└──────────────────────────────────────────────────┘\n");

const qr = await qrcode.toString(otpauthUri, { type: "terminal", small: true });
console.log(qr);

console.log("\nLub wpisz secret ręcznie:");
console.log(`  ${totpSecret}\n`);

const verifyCode = (
  await ask("Wpisz 6-cyfrowy kod z aplikacji żeby potwierdzić: ")
)
  .trim()
  .replace(/\D/g, "");

if (!authenticator.verify({ token: verifyCode, secret: totpSecret })) {
  console.error("\n✗ Kod nieprawidłowy. Powtórz setup.");
  process.exit(1);
}

console.log("\n✓ TOTP zweryfikowane!\n");

console.log("┌──────────────────────────────────────────────────┐");
console.log("│  KROK 2 — Wklej do .env.local:                   │");
console.log("└──────────────────────────────────────────────────┘\n");

console.log(`ADMIN_EMAIL=${email}`);
console.log(`ADMIN_PASSWORD_HASH='${passwordHash}'`);
console.log(`ADMIN_TOTP_SECRET=${totpSecret}\n`);

console.log("⚠️  ZAPISZ TE WARTOŚCI W BEZPIECZNYM MIEJSCU.");
console.log("    Po wpisaniu do .env.local + restarcie aplikacji,");
console.log("    możesz logować się przez https://cockpit.../login\n");

rl.close();
