'use client';

import { Badge, Button, Input, InputArea } from '@cloudflare/kumo';
import { ArrowLeftIcon, CheckCircleIcon, NotePencilIcon, UploadIcon } from '@phosphor-icons/react';
import {
  FarmStatus,
  MediaModerationStatus,
  SupportedLocale,
  getTranslations,
  pickBilingualText,
} from '@ttps/shared';
import { useParams } from 'next/navigation';
import type { ChangeEvent, FormEvent } from 'react';
import { useEffect, useState } from 'react';
import { DddpActor, DddpShell } from '../../../../components/DddpShell';
import {
  FarmCoordinatesInputs,
  parseOptionalCoord,
} from '../../../../components/FarmCoordinatesInputs';
import {
  ConsoleAlert,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
  FarmStatusBadge,
  MediaStatusBadge,
} from '../../../../components/KumoConsolePrimitives';
import {
  ApiErrorPayload,
  portalApiRequest,
  portalUploadRequest,
  resolveMediaUrl,
} from '../../../../lib/portal-api';

interface DddpFarmPacket {
  assignmentId: string;
  assignedAt: string;
  readiness: { ready: boolean; missing: string[] };
  farm: {
    id: string;
    name: string;
    nameTa: string | null;
    description: string | null;
    descriptionTa: string | null;
    address: string | null;
    city: string | null;
    latitude?: number | string | null;
    longitude?: number | string | null;
    roadAccessInfo: string | null;
    status: FarmStatus;
    district: { id: string; nameEn: string; nameTa: string };
    farmerUser: {
      fullName: string | null;
      phone: string | null;
      farmerProfile: { displayName: string | null } | null;
    };
    media: Array<{ id: string; url: string; moderationStatus: MediaModerationStatus }>;
    activities: Array<{ id: string; nameEn: string; nameTa: string | null }>;
    facilities: Array<{ id: string; nameEn: string; nameTa: string | null }>;
    foodItems: Array<{ id: string; nameEn: string; nameTa: string | null }>;
    dddpFieldNotes: Array<{
      id: string;
      note: string;
      visitDate: string | null;
      createdAt: string;
      authorUser: { fullName: string | null };
    }>;
    revisions: Array<{
      id: string;
      submittedById?: string;
      status: string;
      payload: Record<string, unknown>;
      reviewReason: string | null;
      createdAt: string;
    }>;
  };
}

function DddpFarmSupportInner({
  farmId,
  locale,
  accessToken,
  actor,
  authLoading,
}: {
  farmId: string;
  locale: SupportedLocale;
  accessToken: string | null;
  actor: DddpActor | null;
  authLoading: boolean;
}) {
  const t = getTranslations(locale);
  const [packet, setPacket] = useState<DddpFarmPacket | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [noteText, setNoteText] = useState('');
  const [visitDate, setVisitDate] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editDescriptionTa, setEditDescriptionTa] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editRoadInfo, setEditRoadInfo] = useState('');
  const [editLat, setEditLat] = useState('');
  const [editLng, setEditLng] = useState('');

  useEffect(() => {
    if (!accessToken || !actor?.roles.includes('DDDP')) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return portalApiRequest<DddpFarmPacket>(`/dddp/farms/${farmId}`, { accessToken });
      })
      .then((res) => {
        if (!active) return;
        setPacket(res);
        setEditDescription(res.farm.description || '');
        setEditDescriptionTa(res.farm.descriptionTa || '');
        setEditCity(res.farm.city || '');
        setEditAddress(res.farm.address || '');
        setEditRoadInfo(res.farm.roadAccessInfo || '');
        setEditLat(
          res.farm.latitude !== null && res.farm.latitude !== undefined
            ? String(res.farm.latitude)
            : ''
        );
        setEditLng(
          res.farm.longitude !== null && res.farm.longitude !== undefined
            ? String(res.farm.longitude)
            : ''
        );
      })
      .catch((err) => {
        if (active) setErrorMsg((err as ApiErrorPayload).message || 'Unable to load assigned farm');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, actor, farmId, reloadTick]);

  async function handleAddNote(event: FormEvent) {
    event.preventDefault();
    if (!accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/dddp/farms/${farmId}/notes`, {
        method: 'POST',
        accessToken,
        body: {
          note: noteText.trim(),
          visitDate: visitDate || undefined,
        },
      });
      setNoteText('');
      setVisitDate('');
      setStatusMsg('Private DDDP field note saved.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to save note');
    } finally {
      setBusy(false);
    }
  }

  async function handleRecommendedEdit(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !packet) return;
    setErrorMsg(null);
    setStatusMsg(null);

    const body: Record<string, string | number> = {};
    const candidates: Array<[string, string, string | null]> = [
      ['description', editDescription, packet.farm.description],
      ['descriptionTa', editDescriptionTa, packet.farm.descriptionTa],
      ['city', editCity, packet.farm.city],
      ['address', editAddress, packet.farm.address],
      ['roadAccessInfo', editRoadInfo, packet.farm.roadAccessInfo],
    ];
    for (const [key, draftVal, currentVal] of candidates) {
      const next = draftVal.trim();
      const curr = (currentVal ?? '').trim();
      if (next && next !== curr) {
        body[key] = next;
      }
    }
    const nextLat = parseOptionalCoord(editLat);
    const currLat =
      packet.farm.latitude !== null && packet.farm.latitude !== undefined
        ? Number(packet.farm.latitude)
        : null;
    if (nextLat !== null && nextLat !== currLat) {
      body['latitude'] = nextLat;
    }
    const nextLng = parseOptionalCoord(editLng);
    const currLng =
      packet.farm.longitude !== null && packet.farm.longitude !== undefined
        ? Number(packet.farm.longitude)
        : null;
    if (nextLng !== null && nextLng !== currLng) {
      body['longitude'] = nextLng;
    }
    if (Object.keys(body).length === 0) {
      setErrorMsg('Change at least one field before submitting an edit recommendation.');
      return;
    }

    setBusy(true);
    try {
      await portalApiRequest(`/dddp/farms/${farmId}/recommended-edits`, {
        method: 'POST',
        accessToken,
        body,
      });
      setStatusMsg('Recommended profile edits sent to the farmer for approval.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to submit edit recommendation');
    } finally {
      setBusy(false);
    }
  }

  async function handlePhotoUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      await portalUploadRequest(`/dddp/farms/${farmId}/media`, formData, accessToken);
      setStatusMsg('Recommended photo uploaded (PENDING moderation).');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to upload photo');
    } finally {
      setBusy(false);
    }
  }

  if (authLoading) return <ConsoleLoading label={t.common.loading} />;
  if (!accessToken || !actor) {
    return (
      <ConsoleLinkButton href="/dddp/login" variant="primary">
        DDDP Sign In
      </ConsoleLinkButton>
    );
  }
  if (loading && !packet) return <ConsoleLoading label={t.common.loading} />;
  if (errorMsg && !packet) {
    return (
      <div className="space-y-3">
        <ConsoleAlert variant="error" description={errorMsg} />
        <ConsoleLinkButton href="/dddp">
          <ArrowLeftIcon size={14} />
          <span>Back to assigned farms</span>
        </ConsoleLinkButton>
      </div>
    );
  }
  if (!packet) return null;

  const { farm, readiness } = packet;

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow="DDDP Assigned Farm"
        title={pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale)}
        subtitle={`${farm.city || '—'}, ${pickBilingualText(
          { en: farm.district.nameEn, ta: farm.district.nameTa },
          locale
        )} · Farmer Phone: ${farm.farmerUser.phone || '—'}`}
        meta={
          <FarmStatusBadge
            status={farm.status}
            label={t.farmerPortal.farms.statuses[farm.status]}
          />
        }
        actions={
          <ConsoleLinkButton href="/dddp">
            <ArrowLeftIcon size={14} />
            <span>Assigned Farms</span>
          </ConsoleLinkButton>
        }
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

      <ConsoleSection title="Readiness Checklist & Offerings Overview">
        {readiness.ready ? (
          <div className="flex items-center gap-2 text-sm font-medium text-emerald-700">
            <CheckCircleIcon size={18} weight="fill" />
            <span>All required onboarding items are present.</span>
          </div>
        ) : (
          <Badge variant="orange">
            Missing items before verification: {readiness.missing.join(', ')}
          </Badge>
        )}
        <div className="mt-3 grid gap-4 border-t border-kumo-fill pt-3 text-xs sm:grid-cols-3">
          <div>
            <h3 className="font-semibold text-kumo-strong">
              Activities ({farm.activities.length})
            </h3>
            <ul className="mt-1 list-disc pl-4 text-kumo-subtle">
              {farm.activities.map((a) => (
                <li key={a.id}>{pickBilingualText({ en: a.nameEn, ta: a.nameTa }, locale)}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="font-semibold text-kumo-strong">
              Facilities ({farm.facilities.length})
            </h3>
            <ul className="mt-1 list-disc pl-4 text-kumo-subtle">
              {farm.facilities.map((f) => (
                <li key={f.id}>{pickBilingualText({ en: f.nameEn, ta: f.nameTa }, locale)}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="font-semibold text-kumo-strong">Food ({farm.foodItems.length})</h3>
            <ul className="mt-1 list-disc pl-4 text-kumo-subtle">
              {farm.foodItems.map((m) => (
                <li key={m.id}>{pickBilingualText({ en: m.nameEn, ta: m.nameTa }, locale)}</li>
              ))}
            </ul>
          </div>
        </div>
      </ConsoleSection>

      <div className="grid gap-5 lg:grid-cols-2">
        <ConsoleSection
          title={`Private DDDP Field Notes (${farm.dddpFieldNotes.length})`}
          description="Visible only to the assigned DDDP and authorized TTPS Staff/Admin."
        >
          <form onSubmit={handleAddNote} className="space-y-3">
            <div className="w-full">
              <InputArea
                required
                rows={3}
                className="w-full"
                placeholder="Field visit observations (private to assigned DDDP & TTPS Staff/Admin)..."
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <input
                type="date"
                aria-label="Field visit date"
                value={visitDate}
                onChange={(e) => setVisitDate(e.target.value)}
                className="rounded-lg border border-kumo-fill bg-kumo-base px-3 py-1.5 text-sm text-kumo-default"
              />
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={busy}
                disabled={busy}
                icon={<NotePencilIcon size={15} />}
              >
                Save Field Note
              </Button>
            </div>
          </form>
          <ul className="space-y-2 text-xs">
            {farm.dddpFieldNotes.map((n) => (
              <li
                key={n.id}
                className="rounded-lg border border-kumo-fill bg-kumo-elevated p-3"
              >
                <div className="text-kumo-default">{n.note}</div>
                <div className="mt-1 text-kumo-subtle">
                  {n.authorUser.fullName || 'DDDP'} · {new Date(n.createdAt).toLocaleString()}
                </div>
              </li>
            ))}
          </ul>
        </ConsoleSection>

        <div className="space-y-5">
          <ConsoleSection
            title="Recommend Profile Edits (Pending Review)"
            description="Submits a revision without overwriting live published details."
          >
            <form onSubmit={handleRecommendedEdit} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label="Recommended city"
                  type="text"
                  value={editCity}
                  onChange={(e) => setEditCity(e.target.value)}
                />
                <Input
                  label="Recommended address"
                  type="text"
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                />
              </div>
              <InputArea
                rows={3}
                label="Recommended description (English)"
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
              />
              <InputArea
                rows={2}
                label="Recommended description (Tamil)"
                value={editDescriptionTa}
                onChange={(e) => setEditDescriptionTa(e.target.value)}
              />
              <Input
                label="Recommended road access / directions"
                type="text"
                value={editRoadInfo}
                onChange={(e) => setEditRoadInfo(e.target.value)}
              />
              <FarmCoordinatesInputs
                latitude={editLat}
                longitude={editLng}
                onLatitudeChange={setEditLat}
                onLongitudeChange={setEditLng}
              />
              <Button type="submit" variant="primary" size="sm" loading={busy} disabled={busy}>
                Submit Edit Recommendation
              </Button>
            </form>

            {(() => {
              const myRevisions = farm.revisions.filter(
                (rev) => !actor?.userId || !rev.submittedById || rev.submittedById === actor.userId
              );
              if (myRevisions.length === 0) return null;
              return (
              <div className="mt-4 space-y-2 border-t border-kumo-fill pt-3 text-xs">
                <h4 className="font-semibold text-kumo-strong">
                  Submitted Edit Recommendations ({myRevisions.length})
                </h4>
                {myRevisions.map((rev) => (
                  <div
                    key={rev.id}
                    className="rounded-lg border border-kumo-fill bg-kumo-elevated p-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge
                        variant={
                          rev.status === 'APPROVED'
                            ? 'green'
                            : rev.status === 'REJECTED'
                              ? 'red'
                              : 'orange'
                        }
                      >
                        {rev.status === 'PENDING'
                          ? 'Awaiting Farmer Approval'
                          : rev.status === 'APPROVED'
                            ? 'Accepted by Farmer'
                            : 'Declined'}
                      </Badge>
                      <span className="text-kumo-subtle">
                        {new Date(rev.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <div className="mt-1 text-kumo-default">
                      Fields: {Object.keys(rev.payload).join(', ') || '—'}
                    </div>
                    {rev.reviewReason && (
                      <div className="mt-1 text-kumo-subtle">Review note: {rev.reviewReason}</div>
                    )}
                  </div>
                ))}
              </div>
              );
            })()}
          </ConsoleSection>

          <ConsoleSection
            title={`Photos (${farm.media.length})`}
            actions={
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-kumo-fill bg-kumo-base px-3 py-1.5 text-xs font-medium text-kumo-strong hover:bg-kumo-elevated">
                <UploadIcon size={14} />
                <span>Upload Recommended Photo</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>
            }
          >
            <div className="grid gap-3 sm:grid-cols-2">
              {farm.media.map((m) => (
                <div
                  key={m.id}
                  className="rounded-lg border border-kumo-fill bg-kumo-elevated p-2.5 text-xs"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={resolveMediaUrl(m.url)}
                    alt={farm.name}
                    className="h-28 w-full rounded object-cover"
                  />
                  <div className="mt-2">
                    <MediaStatusBadge
                      status={m.moderationStatus}
                      label={t.farmerPortal.farms.photoStatuses[m.moderationStatus]}
                    />
                  </div>
                </div>
              ))}
            </div>
          </ConsoleSection>
        </div>
      </div>
    </div>
  );
}

export default function DddpFarmSupportPage() {
  const params = useParams<{ id: string }>();
  return (
    <DddpShell>
      {({ locale, accessToken, actor, authLoading }) => (
        <DddpFarmSupportInner
          farmId={params.id}
          locale={locale}
          accessToken={accessToken}
          actor={actor}
          authLoading={authLoading}
        />
      )}
    </DddpShell>
  );
}
