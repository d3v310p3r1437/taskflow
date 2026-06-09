"use client";

import dynamic from "next/dynamic";
import type { MapLocationPickerProps } from "./map/MapLocationPickerClient";

const MapLocationPickerClient = dynamic(
  () =>
    import("./map/MapLocationPickerClient").then(
      (m) => m.MapLocationPickerClient
    ),
  {
    ssr: false,
    loading: () => (
      <div className="h-[340px] w-full animate-pulse rounded-lg border border-border bg-muted" />
    ),
  }
);

export function MapLocationPicker(props: MapLocationPickerProps) {
  return <MapLocationPickerClient {...props} />;
}

export type { MapLocationPickerProps };
