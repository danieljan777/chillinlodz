import Image from "next/image";

interface LogoProps {
  /** Wysokość — Tailwind class. Default: h-14 md:h-16 (jak w obecnym Header). */
  className?: string;
  /** Czy renderować tagline "LUXURY APARTMENTS". Default: true.
   *  Gdy false — używamy wariantu bez napisu (niższa wysokość). */
  withTagline?: boolean;
  /** @deprecated — PNG-owe logo nie zmienia koloru. Prop zostawiony dla
   *  kompatybilności, ale jest ignorowany. */
  textColor?: string;
  /** @deprecated — patrz wyżej. */
  taglineColor?: string;
}

/**
 * Logo "CHILL IN ŁÓDŹ" — renderowane przez next/image z PNG-a.
 *
 * Dlaczego PNG zamiast SVG: oryginalna grafika jest bitmapowa (architektura
 * z dwóch poziomych pasów + rytmicznych prostokątów + napis Inter Light +
 * tagline Cormorant). Próba ręcznego odtworzenia w SVG dawała wizualne
 * rozjazdy z oryginałem, a eksport z Figmy zapakowywał ten sam PNG do
 * SVG wrappera (443 KB bez żadnej korzyści). Decyzja: używamy PNG-a
 * przez next/image, dzięki czemu Next.js automatycznie:
 *   - generuje optymalne rozmiary dla różnych ekranów (srcset)
 *   - konwertuje do WebP/AVIF dla nowoczesnych przeglądarek
 *   - serwuje z cache i CDN-friendly headers
 *
 * Pliki źródłowe:
 *   - /public/images/logo.png — 1600×900, z taglinem (73 KB)
 *   - /public/images/logo-no-tagline.png — 1600×735, bez taglinu (71 KB)
 *
 * Uwaga: PNG ma ustalony kolor (ciemny grafit). Działa na białym/jasnym
 * tle (Header, Footer). Na ciemnym tle wymagałoby invertowania albo
 * osobnego wariantu — nie używamy obecnie nigdzie ciemnego tła pod logo.
 */
export function Logo({
  className = "h-14 md:h-16 w-auto",
  withTagline = true,
}: LogoProps) {
  if (withTagline) {
    return (
      <Image
        src="/images/logo.png"
        alt="Chill In Łódź — Luxury Apartments"
        width={1600}
        height={900}
        priority
        className={className}
      />
    );
  }

  return (
    <Image
      src="/images/logo-no-tagline.png"
      alt="Chill In Łódź"
      width={1600}
      height={735}
      priority
      className={className}
    />
  );
}
