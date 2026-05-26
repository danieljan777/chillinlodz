"use client";

import { APIProvider, Map, AdvancedMarker, Pin } from "@vis.gl/react-google-maps";
import { MapPin } from "lucide-react";

interface ApartmentMapProps {
  lat: number;
  lng: number;
  name: string;
  /** Optional zoom; default 15 (street level). */
  zoom?: number;
  /**
   * Optional Map ID — required for AdvancedMarker styling.
   * Create one at Google Cloud → Maps → Map Styles. If absent, falls back to
   * a basic Marker via the legacy API. We hardcode "DEMO_MAP_ID" so the
   * AdvancedMarker still works without configuration.
   */
  mapId?: string;
}

/**
 * Interactive Google Map for a single apartment location.
 * Renders only on the client (the Google Maps JS SDK is browser-only).
 *
 * Falls back to a styled placeholder if NEXT_PUBLIC_GOOGLE_MAPS_KEY
 * is not set or coordinates are missing — so the page never crashes.
 */
export function ApartmentMap({
  lat,
  lng,
  name,
  zoom = 15,
  mapId = "DEMO_MAP_ID",
}: ApartmentMapProps) {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY;

  // Defensive: render a graceful fallback if config or data is missing.
  if (!apiKey || !lat || !lng) {
    return (
      <div className="aspect-[16/9] rounded-lg bg-neutral-100 flex items-center justify-center text-neutral-400 text-sm">
        <div className="text-center">
          <MapPin size={32} className="mx-auto mb-2 text-neutral-300" />
          {!apiKey
            ? "Mapa niedostępna — brak klucza Google Maps"
            : "Mapa niedostępna — brak współrzędnych"}
        </div>
      </div>
    );
  }

  const center = { lat, lng };

  return (
    <div className="aspect-[16/9] rounded-lg overflow-hidden bg-neutral-100">
      <APIProvider apiKey={apiKey}>
        <Map
          defaultCenter={center}
          defaultZoom={zoom}
          mapId={mapId}
          gestureHandling="cooperative"
          disableDefaultUI={false}
          clickableIcons={false}
          style={{ width: "100%", height: "100%" }}
        >
          <AdvancedMarker position={center} title={name}>
            <Pin
              background="#8B6F47"
              borderColor="#5A4530"
              glyphColor="#FFFFFF"
              scale={1.2}
            />
          </AdvancedMarker>
        </Map>
      </APIProvider>
    </div>
  );
}
