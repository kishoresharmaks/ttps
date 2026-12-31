'use client';

import { CheckCircleIcon, MapPinIcon, WarningCircleIcon, XCircleIcon } from '@phosphor-icons/react';
import {
  INSPECTION_CATEGORY_LABELS,
  type AdminVerificationAction,
  type InspectionCategory,
} from '@ttps/shared';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { OpsShell } from '../../../../components/OpsShell';
import {
  VerificationStatusBadge,
  VerificationTimeline,
} from '../../../../components/VerificationStatusBadge';
import { portalApiRequest } from '../../../../lib/portal-api';

interface AdminDetailData {
  id: string;
  name: string;
  address: string | null;
  villageArea: string | null;
  city: string | null;
  taluk: string | null;
  pincode: string | null;
  latitude: string | null;
  longitude: string | null;
  areaAcres: string | null;
  suggestedCapacity: number | null;
  approvedCapacity: number | null;
  status: string;
  district: { nameEn: string; stateName?: string };
  farmerUser: {
    fullName: string | null;
    email: string | null;
    phone: string | null;
    farmerProfile: { displayName: string } | null;
  };
  media: Array<{ id: string; url: string }>;
  verification: {
    id: string;
    status: string;
    dddpDecision: string | null;
    dddpRemarks: string | null;
    dddpRecommendations: string | null;
    adminDecision: string | null;
    adminRemarks: string | null;
    assignedDddpProfile: {
      dddpCode: string;
      user: { fullName: string | null; email: string | null };
    } | null;
    inspections: Array<{
      id: string;
      status: string;
      inspectedAt: string | null;
      submittedAt: string | null;
      inspectionLatitude: string | null;
      inspectionLongitude: string | null;
      gpsMatchesFarm: boolean | null;
      overallResult: string | null;
      dddpAction: string | null;
      inspectionNotes: string | null;
      recommendations: string | null;
      rejectionReason: string | null;
      isLocked: boolean;
      inspectorUser: { fullName: string | null };
      checklistItems: Array<{
        id: string;
        category: InspectionCategory;
        label: string;
        result: string | null;
        comments: string | null;
      }>;
      evidence: Array<{
        id: string;
        url: string;
        caption: string | null;
        category: string | null;
      }>;
    }>;
    history: Array<{
      id: string;
      fromStatus: string | null;
      toStatus: string;
      actorRole: string;
      action: string;
      remarks: string | null;
      createdAt: string;
      actorUser: { fullName: string | null } | null;
    }>;
  } | null;
}

function AdminVerificationDetailInner({
  accessToken,
  farmId,
}: {
  accessToken: string;
  farmId: string;
}) {
  const [farm, setFarm] = useState<AdminDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [remarks, setRemarks] = useState('');
  const [approvedCapacity, setApprovedCapacity] = useState('');

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await portalApiRequest<AdminDetailData>(`/admin/verifications/${farmId}`, {
        accessToken,
      });
      setFarm(res);
      setApprovedCapacity(
        String(res.approvedCapacity ?? res.suggestedCapacity ?? '')
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load verification report');
    } finally {
      setLoading(false);
    }
  }, [accessToken, farmId]);

  useEffect(() => {
    queueMicrotask(() => { void loadDetail(); });
  }, [loadDetail]);

  const handleDecision = async (action: AdminVerificationAction) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await portalApiRequest(`/admin/verifications/${farmId}/decision`, {
        method: 'POST',
        accessToken,
        body: {
          action,
          remarks: remarks.trim() || undefined,
          approvedCapacity: approvedCapacity ? Number(approvedCapacity) : undefined,
        },
      });
      setMessage(`Admin decision (${action.replaceAll('_', ' ')}) applied and audited.`);
      setRemarks('');
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Decision failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRetryAllocation = async () => {
    setBusy(true);
    setError(null);
    try {
      await portalApiRequest(`/admin/verifications/${farmId}/retry-allocation`, {
        method: 'POST',
        accessToken,
      });
      setMessage('Automatic district DDDP allocation retried.');
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Allocation retry failed');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="p-6 text-sm text-neutral-500">Loading inspection report...</div>;
  if (!farm) return <div className="p-6 text-sm text-red-600">{error || 'Farm not found'}</div>;

  const v = farm.verification;
  const vStatus = v?.status ?? farm.status;
  const latestInspection = v?.inspections[0] ?? null;

  const groupedChecklist = (latestInspection?.checklistItems ?? []).reduce<
    Record<string, NonNullable<typeof latestInspection>['checklistItems']>
  >((acc, item) => {
    (acc[item.category] ??= []).push(item);
    return acc;
  }, {});

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/admin/verifications" className="text-xs font-medium text-neutral-500 hover:underline">
            ← Back to Farm Verifications
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-neutral-900">{farm.name}</h1>
            <VerificationStatusBadge status={vStatus} />
          </div>
          <p className="mt-1 text-sm text-neutral-600">
            District: {farm.district.nameEn} ({farm.district.stateName || 'Tamil Nadu'}) · Farmer: {farm.farmerUser.farmerProfile?.displayName || farm.farmerUser.fullName || '—'}
          </p>
        </div>
        {vStatus === 'UNASSIGNED_DDDP' ? (
          <button
            type="button"
            disabled={busy}
            onClick={handleRetryAllocation}
            className="rounded-lg border border-orange-400 bg-orange-50 px-4 py-2 text-xs font-semibold text-orange-900 hover:bg-orange-100"
          >
            Retry Auto District Allocation
          </button>
        ) : null}
      </div>

      <VerificationTimeline status={vStatus} />

      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>
      ) : null}
      {message ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</div>
      ) : null}

      {/* Admin Final Decision Panel */}
      <div className="rounded-xl border-2 border-neutral-900 bg-white p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold text-neutral-900">
            Admin Final Review &amp; Publication Decision
          </h2>
          <span className="text-xs text-neutral-500">
            Public status: <strong>{farm.status}</strong>
          </span>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-neutral-600 mb-1">
              Admin Remarks (mandatory for Reject / Request Changes)
            </label>
            <textarea
              rows={2}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Enter final approval notes, mandatory rejection reason, or requested changes..."
              className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-neutral-600 mb-1">
              Admin-Approved Visitor Capacity
            </label>
            <input
              type="number"
              min={1}
              value={approvedCapacity}
              onChange={(e) => setApprovedCapacity(e.target.value)}
              placeholder="e.g. 40"
              className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
            />
            <p className="mt-1 text-[11px] text-neutral-500">
              Farmer suggested: {farm.suggestedCapacity ?? '—'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => handleDecision('APPROVE_AND_PUBLISH')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-50"
          >
            <CheckCircleIcon size={16} weight="bold" /> Approve &amp; Publish Live
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleDecision('APPROVE')}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            Approve (Hold Publish)
          </button>
          {vStatus === 'APPROVED' ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => handleDecision('PUBLISH')}
              className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-50"
            >
              Publish Approved Farm
            </button>
          ) : null}
          <button
            type="button"
            disabled={busy}
            onClick={() => handleDecision('REQUEST_CHANGES')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
          >
            <WarningCircleIcon size={16} weight="bold" /> Request Changes
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleDecision('REQUIRE_REINSPECTION')}
            className="rounded-lg bg-purple-700 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-800 disabled:opacity-50"
          >
            Require Reinspection
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleDecision('REJECT')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
          >
            <XCircleIcon size={16} weight="bold" /> Reject Farm
          </button>
        </div>
      </div>

      {/* DDDP Inspection Report Summary */}
      {latestInspection ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-neutral-200 bg-white p-5 space-y-2 text-sm">
            <h2 className="text-base font-bold text-neutral-900">
              DDDP Physical Inspection Report
            </h2>
            <p>
              <strong>Inspector:</strong> {latestInspection.inspectorUser.fullName || '—'} ·{' '}
              <strong>Result:</strong> {latestInspection.overallResult?.replaceAll('_', ' ') || 'Pending'} ·{' '}
              <strong>Recommendation:</strong> {latestInspection.dddpAction?.replaceAll('_', ' ') || 'Pending'}
            </p>
            <p>
              <strong>Inspection GPS:</strong>{' '}
              {latestInspection.inspectionLatitude && latestInspection.inspectionLongitude ? (
                <a
                  href={`https://www.google.com/maps?q=${latestInspection.inspectionLatitude},${latestInspection.inspectionLongitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                >
                  <MapPinIcon size={14} />
                  {latestInspection.inspectionLatitude}, {latestInspection.inspectionLongitude}
                  {latestInspection.gpsMatchesFarm ? ' (Matches farm)' : ' (Mismatch flagged)'}
                </a>
              ) : (
                'Not recorded'
              )}
            </p>
            {latestInspection.inspectionNotes ? (
              <p><strong>Inspector Notes:</strong> {latestInspection.inspectionNotes}</p>
            ) : null}
            {latestInspection.recommendations ? (
              <p><strong>Recommendations:</strong> {latestInspection.recommendations}</p>
            ) : null}
            {latestInspection.rejectionReason ? (
              <p className="text-red-700"><strong>Rejection Reason:</strong> {latestInspection.rejectionReason}</p>
            ) : null}
          </div>

          {/* Checklist Results */}
          {(Object.keys(INSPECTION_CATEGORY_LABELS) as InspectionCategory[]).map((cat) => {
            const items = groupedChecklist[cat] ?? [];
            if (items.length === 0) return null;
            return (
              <div key={cat} className="rounded-xl border border-neutral-200 bg-white overflow-hidden">
                <div className="border-b border-neutral-200 bg-neutral-50 px-5 py-2.5 text-xs font-bold text-neutral-900">
                  {INSPECTION_CATEGORY_LABELS[cat]}
                </div>
                <div className="divide-y divide-neutral-100">
                  {items.map((item) => (
                    <div key={item.id} className="grid gap-2 px-5 py-2.5 text-xs md:grid-cols-12">
                      <div className="md:col-span-5 font-medium text-neutral-800">{item.label}</div>
                      <div className="md:col-span-3 font-semibold text-neutral-700">
                        {item.result ? item.result.replaceAll('_', ' ') : 'Not checked'}
                      </div>
                      <div className="md:col-span-4 text-neutral-600">{item.comments || '—'}</div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          {/* Evidence Gallery */}
          {latestInspection.evidence.length > 0 ? (
            <div className="rounded-xl border border-neutral-200 bg-white p-5">
              <h3 className="text-sm font-bold text-neutral-900 mb-3">
                Inspection Photographs &amp; Evidence ({latestInspection.evidence.length})
              </h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {latestInspection.evidence.map((ev) => (
                  <div key={ev.id} className="rounded-lg border border-neutral-200 overflow-hidden">
                    <img src={ev.url} alt={ev.caption || 'Evidence'} className="h-32 w-full object-cover" />
                    <div className="p-2 text-xs text-neutral-700">{ev.caption || 'Inspection photo'}</div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="rounded-xl border border-neutral-200 bg-white p-5 text-sm text-neutral-600">
          No DDDP physical inspection report has been started for this farm yet.
        </div>
      )}

      {/* Verification History Audit Log */}
      {v?.history && v.history.length > 0 ? (
        <div className="rounded-xl border border-neutral-200 bg-white p-5">
          <h3 className="text-sm font-bold text-neutral-900 mb-3">Complete Verification History</h3>
          <div className="space-y-2 text-xs">
            {v.history.map((h) => (
              <div key={h.id} className="flex flex-wrap items-start justify-between gap-2 border-b border-neutral-100 pb-2">
                <div>
                  <span className="font-semibold text-neutral-900">{h.action.replaceAll('_', ' ')}</span>{' '}
                  <span className="text-neutral-500">
                    ({h.fromStatus || '—'} → {h.toStatus}) by {h.actorUser?.fullName || h.actorRole}
                  </span>
                  {h.remarks ? <div className="text-neutral-600 mt-0.5">{h.remarks}</div> : null}
                </div>
                <span className="text-neutral-400">
                  {new Date(h.createdAt).toLocaleString('en-IN')}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function AdminVerificationDetailPage() {
  const params = useParams<{ farmId: string }>();
  const farmId = params?.farmId ?? '';

  return (
    <OpsShell mode="admin">
      {({ accessToken }) =>
        accessToken && farmId ? (
          <AdminVerificationDetailInner accessToken={accessToken} farmId={farmId} />
        ) : null
      }
    </OpsShell>
  );
}
