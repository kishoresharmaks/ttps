'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { FarmerShell } from '../../../../../components/FarmerShell';
import {
  VerificationStatusBadge,
  VerificationTimeline,
} from '../../../../../components/VerificationStatusBadge';
import { portalApiRequest } from '../../../../../lib/portal-api';

interface FarmerVerificationDetail {
  id: string;
  name: string;
  status: string;
  district: { nameEn: string };
  verification: {
    id: string;
    status: string;
    dddpDecision: string | null;
    dddpRemarks: string | null;
    adminDecision: string | null;
    adminRemarks: string | null;
    assignedDddpProfile: {
      dddpCode: string;
      user: { fullName: string | null };
    } | null;
    remarks: Array<{
      id: string;
      kind: string;
      targetSection: string | null;
      message: string;
      authorRole: string;
      isResolved: boolean;
      createdAt: string;
    }>;
    history: Array<{
      id: string;
      fromStatus: string | null;
      toStatus: string;
      actorRole: string;
      action: string;
      remarks: string | null;
      createdAt: string;
    }>;
  } | null;
}

function FarmerVerificationInner({
  accessToken,
  farmId,
}: {
  accessToken: string;
  farmId: string;
}) {
  const [data, setData] = useState<FarmerVerificationDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [responseNote, setResponseNote] = useState('');
  const [checkedIds, setCheckedIds] = useState<string[]>([]);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await portalApiRequest<FarmerVerificationDetail>(
        `/farmer/farms/${farmId}/verification`,
        { accessToken }
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load verification status');
    } finally {
      setLoading(false);
    }
  }, [accessToken, farmId]);

  useEffect(() => {
    queueMicrotask(() => { void loadDetail(); });
  }, [loadDetail]);

  const handleResubmit = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await portalApiRequest(`/farmer/farms/${farmId}/verification/resubmit`, {
        method: 'POST',
        accessToken,
        body: {
          farmerResponse: responseNote.trim() || undefined,
          resolvedRemarkIds: checkedIds,
        },
      });
      setMessage('Farm resubmitted successfully for verification.');
      setResponseNote('');
      setCheckedIds([]);
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resubmit farm');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="p-6 text-sm text-neutral-500">Loading verification status...</div>;
  if (!data) return <div className="p-6 text-sm text-red-600">{error || 'Farm not found'}</div>;

  const v = data.verification;
  const vStatus = v?.status ?? 'DRAFT';
  const canResubmit =
    vStatus === 'FARMER_CORRECTION_REQUIRED' ||
    vStatus === 'ADMIN_CHANGES_REQUIRED' ||
    vStatus === 'DDDP_REJECTED';

  const openCorrections = (v?.remarks ?? []).filter(
    (r) =>
      (r.kind === 'CORRECTION_ITEM' || r.kind === 'ADMIN_CHANGE_REQUEST') &&
      !r.isResolved
  );

  return (
    <div className="space-y-6 pb-12">
      <div>
        <Link href={`/farmer/farms/${farmId}`} className="text-xs font-medium text-neutral-500 hover:underline">
          ← Back to Farm
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold text-neutral-900">{data.name} — Verification</h1>
          <VerificationStatusBadge status={vStatus} />
        </div>
        <p className="mt-1 text-sm text-neutral-600">
          District: {data.district.nameEn} · Public Status: <strong>{data.status}</strong>
        </p>
      </div>

      <VerificationTimeline status={vStatus} />

      {error ? <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div> : null}
      {message ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</div> : null}

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-neutral-200 bg-white p-5 space-y-2 text-sm">
          <h2 className="text-base font-bold text-neutral-900">DDDP Inspection Status</h2>
          <p><strong>Assigned DDDP:</strong> {v?.assignedDddpProfile?.user.fullName || 'Automatic assignment pending'}</p>
          <p><strong>DDDP Decision:</strong> {v?.dddpDecision?.replaceAll('_', ' ') || 'Pending physical visit'}</p>
          {v?.dddpRemarks ? (
            <p className="rounded-lg bg-neutral-50 p-3 text-xs text-neutral-700">{v.dddpRemarks}</p>
          ) : null}
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-5 space-y-2 text-sm">
          <h2 className="text-base font-bold text-neutral-900">Admin Final Review Status</h2>
          <p><strong>Admin Decision:</strong> {v?.adminDecision?.replaceAll('_', ' ') || 'Pending DDDP completion'}</p>
          {v?.adminRemarks ? (
            <p className="rounded-lg bg-neutral-50 p-3 text-xs text-neutral-700">{v.adminRemarks}</p>
          ) : null}
        </div>
      </div>

      {canResubmit ? (
        <div className="rounded-xl border-2 border-amber-300 bg-amber-50/60 p-5 space-y-4">
          <h2 className="text-base font-bold text-amber-950">Action Required: Address Corrections &amp; Resubmit</h2>
          {openCorrections.length > 0 ? (
            <div className="space-y-2">
              {openCorrections.map((item) => (
                <label key={item.id} className="flex items-start gap-2 rounded-lg bg-white p-3 border border-amber-200 text-xs">
                  <input
                    type="checkbox"
                    checked={checkedIds.includes(item.id)}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setCheckedIds((prev) => [...prev, item.id]);
                      } else {
                        setCheckedIds((prev) => prev.filter((id) => id !== item.id));
                      }
                    }}
                  />
                  <span>
                    <strong className="uppercase text-amber-900">{item.authorRole}</strong>: {item.message}
                  </span>
                </label>
              ))}
            </div>
          ) : null}
          <textarea
            rows={3}
            value={responseNote}
            onChange={(e) => setResponseNote(e.target.value)}
            placeholder="Describe the updates you made before resubmitting..."
            className="w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm"
          />
          <button
            type="button"
            disabled={busy}
            onClick={handleResubmit}
            className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-50"
          >
            Resubmit Farm for Verification
          </button>
        </div>
      ) : null}

      {v?.history && v.history.length > 0 ? (
        <div className="rounded-xl border border-neutral-200 bg-white p-5">
          <h3 className="text-sm font-bold text-neutral-900 mb-3">Verification Timeline History</h3>
          <div className="space-y-2 text-xs">
            {v.history.map((h) => (
              <div key={h.id} className="flex flex-wrap justify-between gap-2 border-b border-neutral-100 pb-2">
                <div>
                  <span className="font-semibold text-neutral-900">{h.action.replaceAll('_', ' ')}</span>{' '}
                  <span className="text-neutral-500">({h.actorRole})</span>
                  {h.remarks ? <div className="text-neutral-600 mt-0.5">{h.remarks}</div> : null}
                </div>
                <span className="text-neutral-400">{new Date(h.createdAt).toLocaleString('en-IN')}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function FarmerFarmVerificationPage() {
  const params = useParams<{ id: string }>();
  const farmId = params?.id ?? '';

  return (
    <FarmerShell>
      {({ accessToken }) =>
        accessToken && farmId ? (
          <FarmerVerificationInner accessToken={accessToken} farmId={farmId} />
        ) : null
      }
    </FarmerShell>
  );
}
