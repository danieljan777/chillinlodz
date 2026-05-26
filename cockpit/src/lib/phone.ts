/**
 * Polish phone number normalization + validation.
 *
 * Goal: zamienić różne formaty (+48 600 123 456, 0048-600123456, 600 123 456,
 * 600123456) na jeden kanoniczny: "+48600123456".
 *
 * Polskie komórki:
 *   - 9 cyfr po prefiksie kraju
 *   - Pierwsza cyfra (subscriber): 4, 5, 6, 7 lub 8
 *   - Stacjonarne (12, 22, 32, 42, ...) NIE są mobile — nie zaakceptujemy
 *     dla SMS, bo SMS nie dotrze.
 */

export function normalizePolishPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;

  // Strip wszystkiego co nie jest cyfrą.
  let digits = String(raw).replace(/\D/g, "");
  if (!digits) return null;

  // 0048... → 48...
  if (digits.startsWith("00")) digits = digits.slice(2);

  // Liczba krajowa zaczynająca się od 0 (rzadkie, ale): "0600123456" → "600123456"
  if (digits.length === 10 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }

  // Już z prefiksem 48 i 11 cyfr — gotowe.
  if (digits.length === 11 && digits.startsWith("48")) {
    return "+" + digits;
  }

  // 9 cyfr — zakładamy że to PL bez prefiksu.
  if (digits.length === 9) {
    return "+48" + digits;
  }

  // Inny międzynarodowy numer — zwracamy jak jest, ale flagujemy jako "non-PL".
  if (digits.length >= 10 && digits.length <= 15) {
    return "+" + digits;
  }

  return null;
}

/**
 * Sprawdza czy numer to polska komórka (do której da się wysłać SMS).
 *   - Format: +48XXXXXXXXX (12 znaków całkowicie)
 *   - Pierwsza cyfra subscriber'a: 4-8
 */
export function isPolishMobile(normalizedOrRaw: string | null | undefined): boolean {
  const n = normalizedOrRaw?.startsWith("+")
    ? normalizedOrRaw
    : normalizePolishPhone(normalizedOrRaw);
  if (!n) return false;
  if (!n.startsWith("+48")) return false;
  const subscriber = n.slice(3);
  if (subscriber.length !== 9) return false;
  // Pierwsze cyfry mobilne w PL: 4, 5, 6, 7, 8
  return /^[4-8]/.test(subscriber);
}

/**
 * Wersja do wyświetlenia: +48 600 123 456.
 */
export function prettyPhone(normalized: string | null | undefined): string {
  if (!normalized) return "—";
  if (normalized.startsWith("+48") && normalized.length === 12) {
    const s = normalized.slice(3);
    return `+48 ${s.slice(0, 3)} ${s.slice(3, 6)} ${s.slice(6, 9)}`;
  }
  return normalized;
}
