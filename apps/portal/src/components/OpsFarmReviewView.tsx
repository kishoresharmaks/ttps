'use client';

import { Badge, Button, Input, InputArea } from '@cloudflare/kumo';
import {
  ArrowLeftIcon,
  CheckCircleIcon,
  ClipboardTextIcon,
  XCircleIcon,
} from '@phosphor-icons/react';
import {
  FarmStatus,
  MediaModerationStatus,
  SupportedLocale,
  getTranslations,
  pickBilingualText,
} from '@ttps/shared';
import { useEffect, useState } from 'react';
import { ApiErrorPayload, portalApiRequest, resolveMediaUrl } from '../lib/portal-api';
import {
  formatPartnerOwnershipLabel,
  formatRevisionFieldLabel,
  formatRevisionStatusLabel,
  formatRiskAlertLabel,
} from '../lib/ops-labels';
import {
  ConsoleAlert,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
  FarmStatusBadge,
  MediaStatusBadge,
} from './KumoConsolePrimitives';
import { OpsActorProfile, OpsShell } from './OpsShell';

interface OpsFarmDetail {
  id: string;
  name: string;
  nameTa: string | null;
  slug: string;
  description: string | null;
  descriptionTa: string | null;
  city: string | null;
  villageArea: string | null;
  address: string | null;
  publicContactPhone: string | null;
  publicContactWhatsapp: string | null;
  latitude: number | null;
  longitude: number | null;
  suggestedCapacity: number | null;
  approvedCapacity: number | null;
  status: FarmStatus;
  partnerType?: string | null;
  partnerBrandName?: string | null;
  district: { id: string; code: string; nameEn: string; nameTa: string; state: string };
  farmerUser: {
    id: string;
    fullName: string | null;
    email?: string | null;
    phone?: string | null;
    farmerProfile: { displayName: string | null; bio: string | null } | null;
  };
  media: Array<{
    id: string;
    url: string;
    isCover: boolean;
    moderationStatus: MediaModerationStatus;
  }>;
  activities: Array<{ id: string; nameEn: string; nameTa: string | null }>;
  facilities: Array<{ id: string; nameEn: string; nameTa: string | null }>;
  foodItems: Array<{ id: string; nameEn: string; nameTa: string | null; mealType: string | null }>;
  verificationReviews: Array<{
    id: string;
    fromStatus: FarmStatus;
    toStatus: FarmStatus;
    reason: string | null;
    evidenceNotes: string | null;
    createdAt: string;
    reviewer: { id: string; fullName: string | null } | null;
  }>;
  capacityReviews: Array<{
    id: string;
    suggestedCapacity: number;
    approvedCapacity: number | null;
    status: string;
    reason: string | null;
    createdAt: string;
    reviewedAt: string | null;
  }>;
  revisions: Array<{
    id: string;
    submittedById?: string;
    status: string;
    payload: Record<string, unknown>;
    reviewReason: string | null;
    createdAt: string;
  }>;
  riskAlerts?: Array<{
    code: string;
    severity: 'HIGH' | 'MEDIUM';
    message: string;
    relatedFarmId?: string;
    relatedFarmName?: string;
  }>;
  dddpAssignments?: Array<{
    id: string;
    isActive: boolean;
    assignedAt: string;
    endedAt: string | null;
    endReason: string | null;
    dddpProfile: {
      id: string;
      dddpCode: string;
      status: string;
      user: { fullName: string | null } | null;
    };
  }>;
  dddpFieldNotes?: Array<{
    id: string;
    note: string;
    visitDate: string | null;
    createdAt: string;
    authorUser: { id: string; fullName: string | null } | null;
  }>;
  dddpSupportRequests?: Array<{
    id: string;
    status: string;
    notes: string | null;
    createdAt: string;
  }>;
}

function OpsFarmReviewInner({
  mode,
  farmId,
  locale,
  accessToken,
  actor,
  authLoading,
}: {
  mode: 'admin' | 'staff';
  farmId: string;
  locale: SupportedLocale;
  accessToken: string | null;
  actor: OpsActorProfile | null;
  authLoading: boolean;
}) {
  const t = getTranslations(locale);
  const [farm, setFarm] = useState<OpsFarmDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [reason, setReason] = useState('');
  const [evidenceNotes, setEvidenceNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!accessToken || !actor?.mfaVerified) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) {
          setLoading(true);
          setErrorMsg(null);
        }
        return portalApiRequest<OpsFarmDetail>(`/ops/farms/${farmId}`, { accessToken });
      })
      .then((res) => {
        if (active) setFarm(res);
      })
      .catch((err) => {
        if (active) setErrorMsg((err as ApiErrorPayload).message || 'Unable to load farm review');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [accessToken, actor?.mfaVerified, farmId, reloadKey]);

  async function runAction(
    path: string,
    body?: unknown,
    method: 'POST' | 'PATCH' = 'POST',
    msg?: string
  ) {
    if (!accessToken) return;
    setBusyAction(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(path, { method, accessToken, body });
      setStatusMsg(msg || 'Action completed.');
      setReason('');
      setReloadKey((k) => k + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Action failed');
    } finally {
      setBusyAction(false);
    }
  }

  const queueHref = mode === 'admin' ? '/admin' : '/staff';
  const loginHref = mode === 'admin' ? '/admin/login' : '/staff/login';

  if (authLoading) return <ConsoleLoading label={t.common.loading} />;
  if (!accessToken || !actor || !actor.mfaVerified) {
    return (
      <ConsoleLinkButton href={loginHref} variant="primary">
        {t.opsPortal.signInCta}
      </ConsoleLinkButton>
    );
  }
  if (loading && !farm) return <ConsoleLoading label={t.common.loading} />;
  if (errorMsg && !farm) {
    return (
      <div className="space-y-3">
        <ConsoleAlert variant="error" description={errorMsg} />
        <ConsoleLinkButton href={queueHref}>
          <ArrowLeftIcon size={14} />
          <span>Back to queue</span>
        </ConsoleLinkButton>
      </div>
    );
  }
  if (!farm) return null;

  const isAdmin = actor.roles.includes('ADMIN');
  const canApprove = actor.permissions.includes('farm.approve');
  const canPublish = isAdmin && actor.permissions.includes('farm.publish');
  const canSuspend = actor.permissions.includes('farm.suspend');
  const canPause = isAdmin && canSuspend;

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={mode === 'admin' ? t.opsPortal.adminEyebrow : t.opsPortal.staffEyebrow}
        title={pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale)}
        subtitle={`${farm.city || '—'}, ${pickBilingualText(
          { en: farm.district.nameEn, ta: farm.district.nameTa },
          locale
        )} (${
          t.common.districtStates[farm.district.state as keyof typeof t.common.districtStates] ??
          farm.district.state
        })`}
        icon={<ClipboardTextIcon size={20} weight="duotone" />}
        meta={
          <FarmStatusBadge
            status={farm.status}
            label={t.farmerPortal.farms.statuses[farm.status]}
          />
        }
        actions={
          <ConsoleLinkButton href={queueHref}>
            <ArrowLeftIcon size={14} />
            <span>{t.opsPortal.actions.queueNav}</span>
          </ConsoleLinkButton>
        }
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

      {farm.riskAlerts && farm.riskAlerts.length > 0 && (
        <ConsoleSection
          title={`Checks & Warnings (${farm.riskAlerts.length})`}
          description="Please double-check farm ownership, phone numbers, and map location before approving."
        >
          <div className="space-y-2 text-xs">
            {farm.riskAlerts.map((alert) => (
              <div
                key={`${alert.code}:${alert.relatedFarmId ?? 'self'}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50/80 px-3 py-2 text-amber-950"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={alert.severity === 'HIGH' ? 'red' : 'orange'}>
                    {alert.severity === 'HIGH' ? 'Important Check' : 'Check Note'}
                  </Badge>
                  <span className="font-semibold">{formatRiskAlertLabel(alert.code)}:</span>
                  <span>{alert.message}</span>
                </div>
                {alert.relatedFarmId && (
                  <ConsoleLinkButton
                    href={`/${mode}/farms/${alert.relatedFarmId}`}
                    variant="secondary"
                  >
                    View {alert.relatedFarmName || 'Other Farm'}
                  </ConsoleLinkButton>
                )}
              </div>
            ))}
          </div>
        </ConsoleSection>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <ConsoleSection title="Farm & Farmer Details">
            <p className="text-sm text-kumo-default">
              {pickBilingualText({ en: farm.description || '', ta: farm.descriptionTa }, locale) ||
                '—'}
            </p>
            {locale === 'en' && farm.descriptionTa && (
              <p className="text-xs text-kumo-subtle">
                <span className="font-semibold text-kumo-strong">Tamil Description:</span>{' '}
                {farm.descriptionTa}
              </p>
            )}
            <div className="grid gap-2 rounded-lg border border-kumo-fill bg-kumo-elevated p-3.5 text-xs text-kumo-subtle sm:grid-cols-2">
              <div>
                <span className="font-semibold text-kumo-strong">Farmer / Host:</span>{' '}
                {farm.farmerUser.fullName || farm.farmerUser.farmerProfile?.displayName || '—'} ·{' '}
                <span className="font-medium text-kumo-default">
                  {formatPartnerOwnershipLabel(farm.partnerType, farm.partnerBrandName)}
                </span>
              </div>
              {isAdmin && (
                <div>
                  <span className="font-semibold text-kumo-strong">Farmer Phone:</span>{' '}
                  <span className="font-mono">{farm.farmerUser.phone || '—'}</span>
                </div>
              )}
              <div>
                <span className="font-semibold text-kumo-strong">Public Contact:</span>{' '}
                <span className="font-mono">{farm.publicContactPhone || '—'}</span>
              </div>
              <div>
                <span className="font-semibold text-kumo-strong">WhatsApp:</span>{' '}
                <span className="font-mono">{farm.publicContactWhatsapp || '—'}</span>
              </div>
              <div>
                <span className="font-semibold text-kumo-strong">Map Pin Location:</span>{' '}
                {farm.latitude && farm.longitude
                  ? `${farm.latitude}, ${farm.longitude}`
                  : 'Not added yet'}
              </div>
            </div>
          </ConsoleSection>

          <ConsoleSection title={`Photos (${farm.media.length})`}>
            <div className="grid gap-4 sm:grid-cols-2">
              {farm.media.map((photo) => (
                <div
                  key={photo.id}
                  className="space-y-2.5 rounded-lg border border-kumo-fill bg-kumo-elevated p-3"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={resolveMediaUrl(photo.url)}
                    alt={farm.name}
                    className="h-36 w-full rounded object-cover"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5">
                      {photo.isCover && <Badge variant="blue">Main Photo</Badge>}
                      <MediaStatusBadge
                        status={photo.moderationStatus}
                        label={t.farmerPortal.farms.photoStatuses[photo.moderationStatus]}
                      />
                    </div>
                    <div className="flex gap-1.5">
                      <Button
                        size="xs"
                        variant="secondary"
                        disabled={busyAction}
                        icon={<CheckCircleIcon size={13} />}
                        onClick={() =>
                          runAction(
                            `/ops/farms/${farm.id}/media/${photo.id}/moderate`,
                            { status: 'APPROVED' },
                            'PATCH',
                            'Photo approved.'
                          )
                        }
                      >
                        {t.opsPortal.actions.approveMedia}
                      </Button>
                      <Button
                        size="xs"
                        variant="secondary-destructive"
                        disabled={busyAction}
                        icon={<XCircleIcon size={13} />}
                        onClick={() =>
                          runAction(
                            `/ops/farms/${farm.id}/media/${photo.id}/moderate`,
                            { status: 'REJECTED', reason: reason || 'Rejected by reviewer' },
                            'PATCH',
                            'Photo rejected.'
                          )
                        }
                      >
                        {t.opsPortal.actions.rejectMedia}
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </ConsoleSection>

          <ConsoleSection title="Activities, Facilities & Food">
            <div className="grid gap-4 text-xs sm:grid-cols-3">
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

          {farm.revisions.length > 0 && (
            <ConsoleSection title="Requested Profile Updates">
              {farm.revisions.map((rev) => {
                const isAwaitingFarmer =
                  rev.status === 'PENDING' &&
                  Boolean(
                    rev.submittedById &&
                    farm.farmerUser?.id &&
                    rev.submittedById !== farm.farmerUser.id
                  );
                return (
                  <div
                    key={rev.id}
                    className="space-y-2 rounded-lg border border-kumo-fill bg-kumo-elevated p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <Badge
                        variant={
                          rev.status === 'APPROVED'
                            ? 'green'
                            : rev.status === 'REJECTED'
                              ? 'red'
                              : 'orange'
                        }
                      >
                        {isAwaitingFarmer
                          ? 'Awaiting Farmer Approval'
                          : formatRevisionStatusLabel(rev.status)}
                      </Badge>
                      <span className="text-kumo-subtle">
                        {new Date(rev.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <div className="space-y-1.5 rounded border border-kumo-fill bg-kumo-base p-2.5">
                      {Object.entries(rev.payload).map(([fieldKey, val]) => (
                        <div key={fieldKey} className="text-kumo-default">
                          <span className="font-semibold text-kumo-strong">
                            {formatRevisionFieldLabel(fieldKey)}:
                          </span>{' '}
                          {typeof val === 'string' || typeof val === 'number'
                            ? String(val)
                            : String(val)}
                        </div>
                      ))}
                    </div>
                    {canPublish && rev.status === 'PENDING' && !isAwaitingFarmer && (
                      <div className="flex gap-2">
                        <Button
                          size="xs"
                          variant="primary"
                          disabled={busyAction}
                          onClick={() =>
                            runAction(
                              `/admin/farms/${farm.id}/revisions/${rev.id}/review`,
                              { decision: 'APPROVED', reason: reason || undefined },
                              'POST',
                              'Revision approved.'
                            )
                          }
                        >
                          {t.opsPortal.actions.approveRevision}
                        </Button>
                        <Button
                          size="xs"
                          variant="secondary-destructive"
                          disabled={busyAction}
                          onClick={() => {
                            if (reason.trim().length < 3) {
                              setErrorMsg('Enter an audit reason (min 3 characters) before rejecting a revision.');
                              return;
                            }
                            void runAction(
                              `/admin/farms/${farm.id}/revisions/${rev.id}/review`,
                              { decision: 'REJECTED', reason: reason.trim() },
                              'POST',
                              'Revision rejected.'
                            );
                          }}
                        >
                          {t.opsPortal.actions.rejectRevision}
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </ConsoleSection>
          )}
        </div>

        <div className="space-y-5">
          <ConsoleSection title="Review Actions & Decision">
            <InputArea
              rows={3}
              placeholder={t.opsPortal.reasonPlaceholder}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <Input
              type="text"
              placeholder="Verification or visit notes (optional)"
              value={evidenceNotes}
              onChange={(e) => setEvidenceNotes(e.target.value)}
            />
            <div className="flex flex-col gap-2">
              {farm.status === 'SUBMITTED' && (
                <Button
                  variant="secondary"
                  loading={busyAction}
                  disabled={busyAction}
                  onClick={() =>
                    runAction(
                      `/ops/farms/${farm.id}/start-review`,
                      { evidenceNotes: evidenceNotes || undefined },
                      'POST',
                      'Review started.'
                    )
                  }
                >
                  {t.opsPortal.actions.startReview}
                </Button>
              )}
              {farm.status === 'UNDER_REVIEW' && (
                <>
                  <Button
                    variant="secondary"
                    disabled={busyAction}
                    onClick={() => {
                      if (reason.trim().length < 3) {
                        setErrorMsg('Enter a clear reason (min 3 characters) before requesting corrections.');
                        return;
                      }
                      void runAction(
                        `/ops/farms/${farm.id}/request-correction`,
                        { reason: reason.trim(), evidenceNotes: evidenceNotes || undefined },
                        'POST',
                        'Correction requested.'
                      );
                    }}
                  >
                    {t.opsPortal.actions.requestCorrection}
                  </Button>
                  {canApprove && (
                    <>
                      <Button
                        variant="primary"
                        disabled={busyAction}
                        onClick={() =>
                          runAction(
                            `/ops/farms/${farm.id}/approve`,
                            { reason: reason || undefined, evidenceNotes: evidenceNotes || undefined },
                            'POST',
                            'Farm approved.'
                          )
                        }
                      >
                        {t.opsPortal.actions.approve}
                      </Button>
                      <Button
                        variant="secondary-destructive"
                        disabled={busyAction}
                        onClick={() => {
                          if (reason.trim().length < 3) {
                            setErrorMsg('Enter a clear reason (min 3 characters) before rejecting this farm.');
                            return;
                          }
                          void runAction(
                            `/ops/farms/${farm.id}/reject`,
                            { reason: reason.trim(), evidenceNotes: evidenceNotes || undefined },
                            'POST',
                            'Farm rejected.'
                          );
                        }}
                      >
                        {t.opsPortal.actions.reject}
                      </Button>
                    </>
                  )}
                </>
              )}
              {canPublish &&
                (farm.status === 'APPROVED' ||
                  farm.status === 'PAUSED' ||
                  farm.status === 'SUSPENDED') && (
                  <Button
                    variant="primary"
                    disabled={busyAction}
                    onClick={() =>
                      runAction(
                        `/admin/farms/${farm.id}/publish`,
                        { reason: reason || undefined },
                        'POST',
                        'Farm published.'
                      )
                    }
                  >
                    {t.opsPortal.actions.publish}
                  </Button>
                )}
              {canPause && farm.status === 'PUBLISHED' && (
                <Button
                  variant="secondary"
                  disabled={busyAction}
                  onClick={() =>
                    runAction(
                      `/admin/farms/${farm.id}/pause`,
                      { reason: reason || undefined },
                      'POST',
                      'Farm paused.'
                    )
                  }
                >
                  {t.opsPortal.actions.pause}
                </Button>
              )}
              {canSuspend &&
                (farm.status === 'APPROVED' ||
                  farm.status === 'PUBLISHED' ||
                  farm.status === 'PAUSED') && (
                  <Button
                    variant="secondary-destructive"
                    disabled={busyAction}
                    onClick={() =>
                      runAction(
                        `/admin/farms/${farm.id}/suspend`,
                        { reason },
                        'POST',
                        'Farm suspended.'
                      )
                    }
                  >
                    {t.opsPortal.actions.suspend}
                  </Button>
                )}
              {mode === 'staff' && (
                <Button
                  variant="secondary"
                  disabled={busyAction}
                  onClick={() => {
                    const summaryNote = (reason || evidenceNotes).trim();
                    if (summaryNote.length < 5) {
                      setErrorMsg(
                        'Please write a short note above (at least 5 characters) explaining why the Admin needs to check this farm.'
                      );
                      return;
                    }
                    void runAction(
                      '/governance/tickets',
                      {
                        kind: 'SAFETY_INCIDENT',
                        priority: 'HIGH',
                        subject: `Urgent Check Needed: ${farm.name}`,
                        description: summaryNote,
                        farmId: farm.id,
                      },
                      'POST',
                      'Sent to Admin for urgent review.'
                    );
                  }}
                >
                  Notify Admin (Urgent Issue)
                </Button>
              )}
            </div>
          </ConsoleSection>

          <ConsoleSection title="Review History">
            {farm.verificationReviews.length === 0 ? (
              <p className="text-xs text-kumo-subtle">No verification records yet.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {farm.verificationReviews.map((rev) => (
                  <li
                    key={rev.id}
                    className="rounded-lg border border-kumo-fill bg-kumo-elevated p-2.5"
                  >
                    <div className="font-semibold text-kumo-strong">
                      {t.farmerPortal.farms.statuses[
                        rev.fromStatus as keyof typeof t.farmerPortal.farms.statuses
                      ] ?? rev.fromStatus}{' '}
                      →{' '}
                      {t.farmerPortal.farms.statuses[
                        rev.toStatus as keyof typeof t.farmerPortal.farms.statuses
                      ] ?? rev.toStatus}{' '}
                      · {rev.reviewer?.fullName || 'System'}
                    </div>
                    {rev.reason && <div className="mt-1 text-kumo-default">{rev.reason}</div>}
                    <div className="mt-1 text-kumo-subtle">
                      {new Date(rev.createdAt).toLocaleString()}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </ConsoleSection>

          <ConsoleSection
            title={`Field Coordinator (DDDP) Notes (${farm.dddpFieldNotes?.length ?? 0})`}
            actions={
              <ConsoleLinkButton href={mode === 'admin' ? '/admin/dddp' : '/staff/dddp'} variant="secondary">
                Manage Coordinators
              </ConsoleLinkButton>
            }
          >
            {(() => {
              const activeCoord = farm.dddpAssignments?.find((a) => a.isActive) ?? null;
              const pendingReq = farm.dddpSupportRequests?.find((r) => r.status === 'PENDING') ?? null;
              return (
                <div className="space-y-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-kumo-strong">Assigned Coordinator:</span>
                    {activeCoord ? (
                      <Badge variant="green">
                        {activeCoord.dddpProfile.user?.fullName || 'Field Coordinator'} (
                        {activeCoord.dddpProfile.dddpCode})
                      </Badge>
                    ) : (
                      <Badge variant="neutral">None assigned yet</Badge>
                    )}
                    {pendingReq && <Badge variant="orange">Farmer Help Request Waiting</Badge>}
                  </div>
                  {!farm.dddpFieldNotes || farm.dddpFieldNotes.length === 0 ? (
                    <p className="text-kumo-subtle">
                      No field coordinator inspection notes recorded yet.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {farm.dddpFieldNotes.map((noteItem) => (
                        <li
                          key={noteItem.id}
                          className="rounded-lg border border-kumo-fill bg-kumo-elevated p-2.5"
                        >
                          <div className="text-kumo-default">{noteItem.note}</div>
                          <div className="mt-1 text-kumo-subtle">
                            {noteItem.authorUser?.fullName || 'Field Coordinator'}
                            {noteItem.visitDate
                              ? ` · Visited ${new Date(noteItem.visitDate).toLocaleDateString()}`
                              : ''}{' '}
                            · Logged {new Date(noteItem.createdAt).toLocaleDateString()}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })()}
          </ConsoleSection>
        </div>
      </div>
    </div>
  );
}

export function OpsFarmReviewView({ mode, farmId }: { mode: 'admin' | 'staff'; farmId: string }) {
  return (
    <OpsShell mode={mode}>
      {({ locale, accessToken, actor, authLoading }) => (
        <OpsFarmReviewInner
          mode={mode}
          farmId={farmId}
          locale={locale}
          accessToken={accessToken}
          actor={actor}
          authLoading={authLoading}
        />
      )}
    </OpsShell>
  );
}
