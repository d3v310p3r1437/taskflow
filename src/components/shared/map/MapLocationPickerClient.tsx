"use client";

import { useEffect, useRef } from "react";
import { MapContainer, TileLayer, Marker, useMapEvents, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { X } from "lucide-react";
import { inputClass } from "../form/FormField";

// Custom SVG pin icon — avoids webpack static image import issues
function createPinIcon() {
  return L.divIcon({
    className: "",
    iconAnchor: [14, 40],
    popupAnchor: [0, -40],
    html: `<svg width="28" height="40" viewBox="0 0 28 40" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M14 1C7.1 1 1 7.1 1 14c0 10.5 13 25 13 25s13-14.5 13-25C27 7.1 20.9 1 14 1z"
        fill="#3B82F6" stroke="white" stroke-width="2"/>
      <circle cx="14" cy="14" r="5" fill="white"/>
    </svg>`,
  });
}

// Handles map click events (must be inside MapContainer)
function ClickHandler({
  onMapClick,
}: {
  onMapClick: (lat: number, lng: number) => void;
}) {
  useMapEvents({
    click(e) {
      onMapClick(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

// Flies to new position when coordinates change programmatically
function MapFlyTo({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  const prevRef = useRef<{ lat: number; lng: number } | null>(null);
  useEffect(() => {
    const prev = prevRef.current;
    if (!prev || Math.abs(prev.lat - lat) > 0.0001 || Math.abs(prev.lng - lng) > 0.0001) {
      map.flyTo([lat, lng], map.getZoom(), { duration: 0.5 });
      prevRef.current = { lat, lng };
    }
  }, [lat, lng, map]);
  return null;
}

export interface MapLocationPickerProps {
  lat: string;
  lng: string;
  onLatChange: (v: string) => void;
  onLngChange: (v: string) => void;
}

const UB_CENTER: [number, number] = [47.9065, 106.9175]; // Сүхбаатар талбай

export function MapLocationPickerClient({
  lat,
  lng,
  onLatChange,
  onLngChange,
}: MapLocationPickerProps) {
  const pinIcon = createPinIcon();
  const hasCoords = lat !== "" && lng !== "";
  const latNum = hasCoords ? parseFloat(lat) : NaN;
  const lngNum = hasCoords ? parseFloat(lng) : NaN;
  const validCoords = !isNaN(latNum) && !isNaN(lngNum);

  function handleMapClick(clickLat: number, clickLng: number) {
    onLatChange(clickLat.toFixed(6));
    onLngChange(clickLng.toFixed(6));
  }

  function handleClear() {
    onLatChange("");
    onLngChange("");
  }

  return (
    <div className="space-y-3">
      {/* Map */}
      <div className="relative overflow-hidden rounded-lg border border-border" style={{ height: 340 }}>
        <MapContainer
          center={validCoords ? [latNum, lngNum] : UB_CENTER}
          zoom={validCoords ? 14 : 11}
          style={{ height: "100%", width: "100%" }}
          scrollWheelZoom={true}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <ClickHandler onMapClick={handleMapClick} />
          {validCoords && (
            <>
              <Marker position={[latNum, lngNum]} icon={pinIcon} />
              <MapFlyTo lat={latNum} lng={lngNum} />
            </>
          )}
        </MapContainer>

        {/* Hint overlay */}
        {!validCoords && (
          <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1 text-xs text-white">
            Газрын зурагт дарж байршил тэмдэглэнэ үү
          </div>
        )}
      </div>

      {/* Coordinate inputs */}
      <div className="flex items-center gap-2">
        <div className="flex flex-1 items-center gap-2">
          <div className="flex-1">
            <label className="mb-1 block text-xs text-muted-foreground">Өргөрөг (lat)</label>
            <input
              type="number"
              step="any"
              value={lat}
              onChange={(e) => onLatChange(e.target.value)}
              placeholder="47.906200"
              className={`${inputClass} font-mono text-sm`}
            />
          </div>
          <div className="flex-1">
            <label className="mb-1 block text-xs text-muted-foreground">Уртраг (lng)</label>
            <input
              type="number"
              step="any"
              value={lng}
              onChange={(e) => onLngChange(e.target.value)}
              placeholder="106.917700"
              className={`${inputClass} font-mono text-sm`}
            />
          </div>
        </div>
        {validCoords && (
          <button
            type="button"
            onClick={handleClear}
            className="mt-5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-destructive/10 hover:text-danger-emphasis transition-colors"
            title="Координат цэвэрлэх"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
