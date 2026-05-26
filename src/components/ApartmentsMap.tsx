"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import {
  APIProvider,
  Map,
  AdvancedMarker,
  Pin,
  InfoWindow,
  useAdvancedMarkerRef,
} from "@vis.gl/react-google-maps";
import { MapPin } from "lucide-react";
import type { Listing } from "../lib/hostify";

interface ApartmentsMapProps {
  apartments: Listing[];
  /** Map height (Tailwind class). Default: h-[75vh]. */
  heightClass?: string;
  /** When set, the matching marker is rendered in "highlighted" style.
   *  Used by the split-view panel to mirror the list's hover state. */
  highlightedId?: string | null;
  /** Fired when the cursor enters/leaves a marker. Used to drive hover sync
   *  in the parent split-view panel — we lift the hover state up. */
  onMarkerHover?: (id: string) => void;
  onMarkerLeave?: (id: string) => void;
}

/**
 * Multi-marker map showing all apartments on a single Google Map.
 * Each marker is clickable and opens an InfoWindow with the apartment
 * thumbnail, name, price and a link to the details page.
 *
 * Auto-fits bounds to all valid coordinates with a small padding.
 * Falls back gracefully if API key or coords are missing.
 */
export function ApartmentsMap({
  apartments,
  heightClass = "h-[75vh]",
  highlightedId,
  onMarkerHover,
  onMarkerLeave,
}: ApartmentsMapProps) {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY;
  const [openId, setOpenId] = useState<string | null>(null);

  // Only consider apartments that have valid coordinates.
  const validApts = useMemo(
    () => apartments.filter((a) => a.address.lat && a.address.lng),
    [apartments]
  );

  // Compute bounds (with a small margin) to auto-fit zoom on first render.
  const bounds = useMemo(() => {
    if (validApts.length === 0) return null;
    const lats = validApts.map((a) => a.address.lat);
    const lngs = validApts.map((a) => a.address.lng);
    const padding = 0.005; // ~500m
    return {
      north: Math.max(...lats) + padding,
      south: Math.min(...lats) - padding,
      east: Math.max(...lngs) + padding,
      west: Math.min(...lngs) - padding,
    };
  }, [validApts]);

  if (!apiKey) {
    return (
      <div
        className={`w-full ${heightClass} rounded-lg bg-neutral-100 flex items-center justify-center text-neutral-400 text-sm`}
      >
        <div className="text-center">
          <MapPin size={32} className="mx-auto mb-2 text-neutral-300" />
          Mapa niedostępna — brak klucza Google Maps
        </div>
      </div>
    );
  }

  if (validApts.length === 0 || !bounds) {
    return (
      <div
        className={`w-full ${heightClass} rounded-lg bg-neutral-100 flex items-center justify-center text-neutral-400 text-sm`}
      >
        <div className="text-center">
          <MapPin size={32} className="mx-auto mb-2 text-neutral-300" />
          Brak apartamentów ze współrzędnymi do wyświetlenia
        </div>
      </div>
    );
  }

  return (
    <div className={`w-full ${heightClass} rounded-lg overflow-hidden`}>
      <APIProvider apiKey={apiKey}>
        <Map
          defaultBounds={bounds}
          mapId="DEMO_MAP_ID"
          gestureHandling="greedy"
          disableDefaultUI={false}
          clickableIcons={false}
          style={{ width: "100%", height: "100%" }}
        >
          {validApts.map((apt) => (
            <ApartmentMarker
              key={apt.id}
              apartment={apt}
              isOpen={openId === apt.id}
              isHighlighted={highlightedId === apt.id}
              onOpen={() => setOpenId(apt.id)}
              onClose={() => setOpenId(null)}
              onHoverEnter={() => onMarkerHover?.(apt.id)}
              onHoverLeave={() => onMarkerLeave?.(apt.id)}
            />
          ))}
        </Map>
      </APIProvider>
    </div>
  );
}

interface ApartmentMarkerProps {
  apartment: Listing;
  isOpen: boolean;
  isHighlighted?: boolean;
  onOpen: () => void;
  onClose: () => void;
  onHoverEnter?: () => void;
  onHoverLeave?: () => void;
}

function ApartmentMarker({
  apartment,
  isOpen,
  isHighlighted = false,
  onOpen,
  onClose,
  onHoverEnter,
  onHoverLeave,
}: ApartmentMarkerProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const thumb = apartment.images[0]?.url;

  // Pin styling — highlighted (when hovered from list or map) is darker and
  // bigger; default is the brand-warm tan colour at normal scale.
  const pinProps = isHighlighted
    ? {
        background: "#4a4a4a", // brand-dark
        borderColor: "#1f1f1f",
        glyphColor: "#FFFFFF",
        scale: 1.5,
      }
    : {
        background: "#8B6F47",
        borderColor: "#5A4530",
        glyphColor: "#FFFFFF",
        scale: 1.1,
      };

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{
          lat: apartment.address.lat,
          lng: apartment.address.lng,
        }}
        onClick={onOpen}
        onMouseEnter={onHoverEnter}
        onMouseLeave={onHoverLeave}
        title={apartment.name}
        // Bring highlighted marker on top of others.
        zIndex={isHighlighted ? 1000 : undefined}
      >
        <Pin {...pinProps} />
      </AdvancedMarker>

      {isOpen && marker && (
        <InfoWindow
          anchor={marker}
          onCloseClick={onClose}
          pixelOffset={[0, -2]}
          maxWidth={260}
        >
          <div className="w-56 p-1">
            {thumb && (
              // Use plain <img> here (not next/image) — InfoWindow content
              // is portaled outside Next's rendering tree.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={thumb}
                alt={apartment.name}
                className="w-full h-28 object-cover rounded mb-2"
              />
            )}
            <h3 className="text-sm font-medium text-neutral-900 leading-snug mb-1">
              {apartment.name}
            </h3>
            {apartment.address.street && (
              <p className="text-xs text-neutral-500 mb-2">
                {apartment.address.street}
              </p>
            )}
            {apartment.basePrice > 0 && (
              <p className="text-xs text-neutral-700 mb-2">
                <span className="font-semibold">{apartment.basePrice}</span>{" "}
                {apartment.currency} / noc
              </p>
            )}
            <Link
              href={`/apartamenty/${apartment.slug}`}
              className="inline-block text-xs font-medium text-brand-warm hover:underline"
            >
              Zobacz szczegóły →
            </Link>
          </div>
        </InfoWindow>
      )}
    </>
  );
}
