'use client';

import { Badge, Button, LayerCard, Surface } from '@cloudflare/kumo';
import { UploadSimpleIcon } from '@phosphor-icons/react';
import {
  FarmStatus,
  MediaModerationStatus,
  SupportedLocale,
  getTranslations,
} from '@ttps/shared';
import { useParams } from 'next/navigation';
import type { ChangeEvent } from 'react';
import { useEffect, useState } from 'react';
import { FarmerFarmHeader, FarmerFarmHeaderData } from '../../../../../components/FarmerFarmHeader';
import { FarmerShell } from '../../../../../components/FarmerShell';
import {
  ConsoleAlert,
  ConsoleLoading,
  MediaStatusBadge,
} from '../../../../../components/KumoConsolePrimitives';
import {
  ApiErrorPayload,
  portalApiRequest,
  portalUploadRequest,
  resolveMediaUrl,
} from '../../../../../lib/portal-api';

interface FarmMediaItem {
  id: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  isCover: boolean;
  moderationStatus: MediaModerationStatus;
}

interface FarmMediaDetailResponse extends FarmerFarmHeaderData {
  status: FarmStatus;
  media: FarmMediaItem[];
}

function FarmPhotosInner({
  locale,
  accessToken,
}: {
  locale: SupportedLocale;
  accessToken: string | null;
}) {
  const t = getTranslations(locale);
  const { id: farmId } = useParams<{ id: string }>();

  const [farm, setFarm] = useState<FarmMediaDetailResponse | null>(null);
  const [media, setMedia] = useState<FarmMediaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || !farmId) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return portalApiRequest<FarmMediaDetailResponse>(`/farmer/farms/${farmId}`, { accessToken });
      })
      .then((res) => {
        if (!active) return;
        setFarm(res);
        setMedia(res.media ?? []);
      })
      .catch((err: ApiErrorPayload) => {
        if (active) setErrorMsg(err.message || t.farmerPortal.messages.unexpectedError);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, farmId, t.farmerPortal.messages.unexpectedError]);

  async function handlePhotoUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !accessToken || !farmId) return;

    setErrorMsg(null);
    setStatusMsg(null);
    setUploadingPhoto(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const uploaded = await portalUploadRequest<FarmMediaItem>(
        `/farmer/farms/${farmId}/media`,
        formData,
        accessToken
      );
      setMedia((prev) => [...prev, uploaded]);
      setStatusMsg(t.farmerPortal.farms.messages.photoUploaded);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || t.farmerPortal.messages.unexpectedError);
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleSetCover(mediaId: string) {
    if (!accessToken || !farmId) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setSaving(true);
    try {
      await portalApiRequest(`/farmer/farms/${farmId}/media/${mediaId}/cover`, {
        method: 'PATCH',
        accessToken,
      });
      setMedia((prev) => prev.map((m) => ({ ...m, isCover: m.id === mediaId })));
      setStatusMsg(t.farmerPortal.farms.messages.photoCoverUpdated);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || t.farmerPortal.messages.unexpectedError);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeletePhoto(mediaId: string) {
    if (!accessToken || !farmId) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setSaving(true);
    try {
      await portalApiRequest(`/farmer/farms/${farmId}/media/${mediaId}`, {
        method: 'DELETE',
        accessToken,
      });
      const updated = await portalApiRequest<FarmMediaDetailResponse>(`/farmer/farms/${farmId}`, {
        accessToken,
      });
      setMedia(updated.media ?? []);
      setStatusMsg(t.farmerPortal.farms.messages.photoDeleted);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || t.farmerPortal.messages.unexpectedError);
    } finally {
      setSaving(false);
    }
  }

  if (!accessToken) return <ConsoleLoading label={t.common.loading} />;

  const readOnly =
    Boolean(farm) &&
    farm!.status !== 'DRAFT' &&
    farm!.status !== 'CORRECTION_REQUESTED' &&
    farm!.status !== 'PUBLISHED';

  return (
    <div className="space-y-5">
      <FarmerFarmHeader
        farmId={farmId}
        locale={locale}
        accessToken={accessToken}
        activeTab="photos"
        initialFarm={farm}
      />

      {loading && <ConsoleLoading label={t.common.loading} />}
      {readOnly && (
        <ConsoleAlert variant="alert" description={t.farmerPortal.farms.messages.readOnlyStatus} />
      )}
      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

      <LayerCard>
        <LayerCard.Secondary className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-semibold text-kumo-strong">
            {t.farmerPortal.farms.sections.photos} ({media.length})
          </span>
          <label
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white transition ${
              uploadingPhoto || readOnly
                ? 'cursor-not-allowed bg-emerald-700/50'
                : 'cursor-pointer bg-emerald-700 hover:bg-emerald-800'
            }`}
          >
            <UploadSimpleIcon size={14} weight="duotone" />
            <span>
              {uploadingPhoto
                ? t.farmerPortal.farms.actions.uploadingPhoto
                : t.farmerPortal.farms.actions.uploadPhoto}
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={uploadingPhoto || readOnly}
              onChange={(e) => void handlePhotoUpload(e)}
              className="hidden"
            />
          </label>
        </LayerCard.Secondary>
        <LayerCard.Primary className="space-y-4">
          <p className="text-xs text-kumo-subtle">{t.farmerPortal.farms.fields.photoFile}</p>

          {media.length === 0 ? (
            <p className="text-sm text-kumo-subtle">{t.farmerPortal.farms.messages.noPhotosYet}</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-3">
              {media.map((item) => (
                <Surface
                  key={item.id}
                  className="space-y-2.5 rounded-xl border border-kumo-fill bg-kumo-elevated p-3"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={resolveMediaUrl(item.url)}
                    alt=""
                    className="h-36 w-full rounded-lg bg-kumo-base object-cover"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                    <MediaStatusBadge
                      status={item.moderationStatus}
                      label={t.farmerPortal.farms.photoStatuses[item.moderationStatus]}
                    />
                    {item.isCover && (
                      <Badge variant="green">
                        {t.farmerPortal.farms.actions.coverPhotoBadge}
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    {!item.isCover ? (
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        disabled={saving || readOnly}
                        onClick={() => void handleSetCover(item.id)}
                      >
                        {t.farmerPortal.farms.actions.setAsCover}
                      </Button>
                    ) : (
                      <span />
                    )}
                    <Button
                      type="button"
                      size="xs"
                      variant="destructive"
                      disabled={saving || readOnly}
                      onClick={() => void handleDeletePhoto(item.id)}
                    >
                      {t.farmerPortal.farms.actions.removePhoto}
                    </Button>
                  </div>
                </Surface>
              ))}
            </div>
          )}
        </LayerCard.Primary>
      </LayerCard>
    </div>
  );
}

export default function FarmerFarmPhotosPage() {
  return (
    <FarmerShell>
      {({ locale, accessToken }) => (
        <FarmPhotosInner locale={locale} accessToken={accessToken} />
      )}
    </FarmerShell>
  );
}
