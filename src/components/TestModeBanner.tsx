import { AlertTriangle } from "lucide-react";

/**
 * Globalny baner widoczny na każdej stronie, gdy klucze Stripe są w trybie
 * testowym (pk_test_…). Po przełączeniu na live keys banner sam zniknie.
 *
 * Sticky pod fixed Headerem. Header ma dokładnie:
 *   mobile  = h-14 (56px) + py-4 (32px) + border 1px ≈ 89px
 *   desktop = h-16 (64px) + py-4 (32px) + border 1px ≈ 97px
 * Banner przykleja się od dołu Headera: top-[88px] mobile, top-24 (96px) desktop.
 */
export function TestModeBanner() {
  const key = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || "";
  const isTestMode = key.startsWith("pk_test_");

  if (!isTestMode) return null;

  return (
    <div className="sticky top-[88px] md:top-24 z-40 bg-amber-100 border-b border-amber-300 text-amber-900 shadow-sm">
      <div className="mx-auto max-w-7xl px-4 py-3 flex items-center justify-center gap-2 text-center">
        <AlertTriangle
          size={16}
          className="flex-shrink-0 text-amber-700 hidden sm:inline-block"
        />
        <span className="text-xs md:text-sm leading-snug">
          <span className="font-semibold">Wersja testowa</span> — rezerwacje
          i płatności są symulowane. Strona w trakcie wdrażania, niektóre
          funkcje mogą nie działać w pełni.
        </span>
      </div>
    </div>
  );
}
