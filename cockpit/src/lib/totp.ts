import { authenticator } from "otplib";

/**
 * TOTP — Time-based One Time Passwords (RFC 6238).
 * Compatible with Google Authenticator, Authy, 1Password, Microsoft Authenticator.
 *
 * Standard: 6 digits, 30s window, SHA-1, default window=1 (allow ±30s drift).
 */

authenticator.options = {
  digits: 6,
  step: 30,
  window: 1, // accept current code + previous + next (±30s)
};

export function generateTotpSecret(): string {
  return authenticator.generateSecret();
}

export function verifyTotpCode(secret: string, code: string): boolean {
  if (!secret || !code) return false;
  // Normalize — usuń spacje i myślniki które user mógł wkleić.
  const cleaned = code.replace(/[\s-]/g, "");
  if (!/^\d{6}$/.test(cleaned)) return false;
  try {
    return authenticator.verify({ token: cleaned, secret });
  } catch {
    return false;
  }
}

/**
 * Buduje otpauth:// URI używany do wygenerowania QR code.
 * Format zgodny z Google Authenticator / Authy.
 *
 * Przykład output:
 *   otpauth://totp/Cockpit:daniel@chillinlodz.pl?secret=ABC...&issuer=Cockpit
 */
export function buildOtpAuthUri(
  email: string,
  secret: string,
  issuer = "Cockpit"
): string {
  return authenticator.keyuri(email, issuer, secret);
}
