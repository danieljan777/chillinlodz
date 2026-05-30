import Link from "next/link";
import {
  Users,
  BedDouble,
  Bath,
  Star,
  Maximize,
  Camera,
  Award,
  ShieldCheck,
} from "lucide-react";
import { CardGallery } from "../components/CardGallery";
import {
  isFeaturedListing,
  shouldShowPhotoCount,
} from "../lib/listing-badges";
import type { Listing, StayInfo } from "../lib/hostify";

const fmtPLN = (n: number) => n.toLocaleString("pl-PL");
const nightsLabel = (n: number) =>
  n === 1 ? "noc" : n < 5 ? "noce" : "nocy";

interface ApartmentCardProps {
  apartment: Listing;
  /** When the user came in from a search, deep-link the card so that the
   *  apartment page (BookingWidget) is pre-filled with their dates/guests. */
  searchCheckin?: string;
  searchCheckout?: string;
  searchGuests?: number;
  /** Gdy zdefiniowane (daty są wybrane), karta pokazuje TOTAL price
   *  zamiast "od X / noc". Liczone serwerowo z kalendarza Hostify. */
  stayInfo?: StayInfo;
  /** Przekazywane do CardGallery — true tylko dla pierwszej karty na stronie
   *  (LCP candidate). Preloaduje pierwsze zdjęcie tej karty. */
  priorityFirst?: boolean;
}

export function ApartmentCard({
  apartment,
  searchCheckin,
  searchCheckout,
  searchGuests,
  stayInfo,
  priorityFirst = false,
}: ApartmentCardProps) {
  // Build the deep-link query string only if at least one filter is set.
  const qs = (() => {
    const p = new URLSearchParams();
    if (searchCheckin) p.set("checkin", searchCheckin);
    if (searchCheckout) p.set("checkout", searchCheckout);
    if (searchGuests !== undefined) p.set("guests", String(searchGuests));
    const s = p.toString();
    return s ? `?${s}` : "";
  })();

  return (
    <Link
      href={`/apartamenty/${apartment.slug}${qs}`}
      className="group block rounded-xl border border-neutral-200 bg-white overflow-hidden transition-all hover:border-neutral-300 hover:shadow-md"
    >
      {/* Image — swipeable mini-gallery (Airbnb-style: arrows on desktop hover,
          touch swipe on mobile, pagination dots, max 5 images per card). */}
      <div className="relative">
        <CardGallery images={apartment.images} alt={apartment.name} priorityFirst={priorityFirst} />

        {/* Plakietka "Wyróżniony" — top-right. Tylko gdy apartament spełnia
            próg ratingu + liczby recenzji. Brand-warm żeby wyglądało
            premium, nie pretendowało do oficjalnego "verified". */}
        {isFeaturedListing(apartment) && (
          <div className="absolute top-3 right-3 z-10 inline-flex items-center gap-1 rounded-full bg-brand-warm/95 backdrop-blur-sm text-white px-2.5 py-1 text-[11px] font-medium pointer-events-none shadow-sm">
            <Award size={12} strokeWidth={2.5} />
            Wyróżniony
          </div>
        )}

        {/* Plakietka liczby zdjęć — top-left. Pokazuje że apartament
            jest dobrze udokumentowany (więcej fotek niż widać w sliderze). */}
        {shouldShowPhotoCount(apartment) && (
          <div className="absolute top-3 left-3 z-10 inline-flex items-center gap-1 rounded-full bg-black/55 backdrop-blur-sm text-white px-2.5 py-1 text-[11px] pointer-events-none">
            <Camera size={12} />
            {apartment.images.length}
          </div>
        )}
        {stayInfo ? (
          <div className="absolute bottom-3 right-3 rounded-sm bg-white/90 backdrop-blur-sm px-3 py-1.5 pointer-events-none text-right">
            <div className="text-sm font-semibold text-brand-dark leading-tight tabular-nums">
              {fmtPLN(stayInfo.total)} {apartment.currency}
            </div>
            <div className="text-[10px] text-neutral-500 leading-tight mt-0.5">
              za {stayInfo.nights} {nightsLabel(stayInfo.nights)}
            </div>
          </div>
        ) : (
          <div className="absolute bottom-3 right-3 rounded-sm bg-white/90 backdrop-blur-sm px-3 py-1.5 pointer-events-none">
            <span className="text-[11px] text-neutral-500 mr-0.5">od</span>
            <span className="text-sm font-medium text-brand-dark">
              {apartment.basePrice} {apartment.currency}
            </span>
            <span className="text-xs text-neutral-500"> / noc</span>
          </div>
        )}
      </div>

      {/* Content */}
      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-lg font-normal text-brand-dark group-hover:text-brand-warm transition-colors line-clamp-2">
            {apartment.name}
          </h3>
          {apartment.rating && (
            <div className="flex shrink-0 items-center gap-1 pt-1">
              <Star
                size={14}
                className="fill-amber-400 text-amber-400"
                aria-hidden
              />
              <span className="text-sm font-medium text-neutral-800 tabular-nums">
                {apartment.rating.toFixed(2)}
              </span>
              {apartment.reviewsCount && apartment.reviewsCount > 0 && (
                <span className="text-xs text-neutral-500">
                  ({apartment.reviewsCount})
                </span>
              )}
            </div>
          )}
        </div>
        <p className="mt-1 text-sm text-neutral-500">
          {apartment.shortDescription}
        </p>

        {/* Details */}
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-400">
          <span className="flex items-center gap-1">
            <Users size={14} />
            {apartment.maxGuests} gości
          </span>
          <span className="flex items-center gap-1">
            <BedDouble size={14} />
            {apartment.bedrooms} {apartment.bedrooms === 1 ? "sypialnia" : "sypialnie"}
          </span>
          <span className="flex items-center gap-1">
            <Bath size={14} />
            {apartment.bathrooms} {apartment.bathrooms === 1 ? "łazienka" : "łazienki"}
          </span>
          {apartment.area && (
            <span className="flex items-center gap-1">
              <Maximize size={14} />
              {apartment.area} {apartment.areaUnit === "feet" ? "ft²" : "m²"}
            </span>
          )}
        </div>

        {/* Cancellation badge — trust signal w stylu Booking.com
            (feature 2026-05-30, audyt vs Airbnb/BCom).
            Spójne z polityką w FAQ: 7+ dni przed = 100% zwrotu. Dyskretne,
            ale widoczne — sekcja zielona w stylu "verified" buduje confidence
            klienta do direct booking. */}
        <div className="mt-3 pt-3 border-t border-neutral-100 flex items-center gap-1.5 text-xs text-emerald-700">
          <ShieldCheck size={13} strokeWidth={2} className="shrink-0" />
          <span>Bezpłatna anulacja do 7 dni przed przyjazdem</span>
        </div>
      </div>
    </Link>
  );
}
