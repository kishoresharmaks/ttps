'use client';

import { ImageIcon, TrashIcon, UploadSimpleIcon } from '@phosphor-icons/react';
import { ACTIVITY_IMAGE_SPEC } from '@ttps/shared';
import { useRef, useState } from 'react';
import { getApiBaseUrl } from '../lib/portal-api';

interface ActivityImageUploaderProps {
  value: string | null | undefined;
  onChange: (nextUrl: string | null) => void;
  uploadPath: string;
  accessToken: string | null;
  disabled?: boolean;
  compact?: boolean;
}

export function ActivityImageUploader({
  value,
  onChange,
  uploadPath,
  accessToken,
  disabled,
  compact,
}: ActivityImageUploaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [ratioWarning, setRatioWarning] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleFileSelect(file: File | null) {
    if (!file || !accessToken) return;
    setErrorMsg(null);
    setRatioWarning(null);

    // Inspect image natural dimensions & aspect ratio client-side
    const previewUrl = URL.createObjectURL(file);
    try {
      const dims = await new Promise<{ width: number; height: number }>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
        img.onerror = () => reject(new Error('Could not read image dimensions'));
        img.src = previewUrl;
      });
      const actualRatio = dims.width / Math.max(dims.height, 1);
      const diff = Math.abs(actualRatio - ACTIVITY_IMAGE_SPEC.ratioValue);
      if (diff > ACTIVITY_IMAGE_SPEC.ratioTolerance) {
        setRatioWarning(
          `Uploaded image is ${dims.width}×${dims.height} (${actualRatio.toFixed(2)}:1). Recommended ratio is ${ACTIVITY_IMAGE_SPEC.aspectRatioLabel} (${ACTIVITY_IMAGE_SPEC.recommendedWidth}×${ACTIVITY_IMAGE_SPEC.recommendedHeight} px) for best display.`
        );
      }
    } catch {
      // Server validates magic bytes and size anyway
    } finally {
      URL.revokeObjectURL(previewUrl);
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch(`${getApiBaseUrl()}${uploadPath}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
        body: formData,
      });
      const body = (await res.json().catch(() => null)) as { url?: string; message?: string } | null;
      if (!res.ok || !body?.url) {
        throw new Error(body?.message || 'Failed to upload activity image');
      }
      onChange(body.url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  return (
    <div className={compact ? 'flex items-center gap-2' : 'space-y-1.5'}>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={disabled || uploading}
        className="hidden"
        onChange={(e) => void handleFileSelect(e.target.files?.[0] ?? null)}
      />

      {value ? (
        <div className="relative inline-block overflow-hidden rounded-lg border border-neutral-200 bg-neutral-100">
          <img
            src={value}
            alt="Activity preview"
            className="h-14 w-[74px] object-cover aspect-[4/3]"
          />
          {!disabled ? (
            <button
              type="button"
              onClick={() => {
                onChange(null);
                setRatioWarning(null);
              }}
              aria-label="Remove activity image"
              className="absolute right-0.5 top-0.5 rounded bg-black/70 p-0.5 text-white hover:bg-black"
            >
              <TrashIcon size={11} />
            </button>
          ) : null}
        </div>
      ) : (
        <div className="flex h-14 w-[74px] shrink-0 items-center justify-center rounded-lg border border-dashed border-neutral-300 bg-neutral-50 text-neutral-400">
          <ImageIcon size={18} />
        </div>
      )}

      <div className="space-y-0.5">
        <button
          type="button"
          disabled={disabled || uploading}
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-1 rounded-md border border-neutral-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
        >
          <UploadSimpleIcon size={12} />
          {uploading ? 'Uploading...' : value ? 'Replace Image' : 'Add Image'}
        </button>
        <div className="text-[10px] text-neutral-500">
          Ratio: <strong>{ACTIVITY_IMAGE_SPEC.aspectRatioLabel}</strong> ({ACTIVITY_IMAGE_SPEC.recommendedWidth}×{ACTIVITY_IMAGE_SPEC.recommendedHeight} px)
        </div>
        {ratioWarning ? <div className="text-[10px] text-amber-700">{ratioWarning}</div> : null}
        {errorMsg ? <div className="text-[10px] text-red-600">{errorMsg}</div> : null}
      </div>
    </div>
  );
}
