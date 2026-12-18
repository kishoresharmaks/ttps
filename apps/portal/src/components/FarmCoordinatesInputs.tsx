'use client';

import { Button, Input } from '@cloudflare/kumo';
import { MapPinIcon } from '@phosphor-icons/react';
import { useState } from 'react';

export function parseOptionalCoord(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

export function FarmCoordinatesInputs({
  latitude,
  longitude,
  onLatitudeChange,
  onLongitudeChange,
  disabled = false,
}: {
  latitude: string;
  longitude: string;
  onLatitudeChange: (next: string) => void;
  onLongitudeChange: (next: string) => void;
  disabled?: boolean;
}) {
  const [geoError, setGeoError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  function handleUseCurrentLocation() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError('Browser location is not supported on this device.');
      return;
    }
    setLocating(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onLatitudeChange(pos.coords.latitude.toFixed(6));
        onLongitudeChange(pos.coords.longitude.toFixed(6));
        setLocating(false);
      },
      () => {
        setGeoError('Could not read GPS location. Enter coordinates manually from Google Maps.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  return (
    <div className="space-y-2 rounded-xl border border-kumo-fill bg-kumo-elevated p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-kumo-strong">
            GPS Map Location (Latitude &amp; Longitude)
          </p>
          <p className="text-[11px] text-kumo-subtle">
            Used for visitor map directions and duplicate-location checks (e.g. 10.6588, 77.0087).
          </p>
        </div>
        {!disabled && (
          <Button
            type="button"
            size="xs"
            variant="secondary"
            icon={<MapPinIcon size={13} weight="duotone" />}
            loading={locating}
            disabled={locating}
            onClick={handleUseCurrentLocation}
          >
            Use My GPS
          </Button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          label="Latitude (-90 to 90)"
          type="number"
          step="any"
          min={-90}
          max={90}
          placeholder="e.g. 10.6588"
          disabled={disabled}
          value={latitude}
          onChange={(e) => onLatitudeChange(e.target.value)}
        />
        <Input
          label="Longitude (-180 to 180)"
          type="number"
          step="any"
          min={-180}
          max={180}
          placeholder="e.g. 77.0087"
          disabled={disabled}
          value={longitude}
          onChange={(e) => onLongitudeChange(e.target.value)}
        />
      </div>

      {geoError && <p className="text-[11px] text-red-700">{geoError}</p>}
    </div>
  );
}
