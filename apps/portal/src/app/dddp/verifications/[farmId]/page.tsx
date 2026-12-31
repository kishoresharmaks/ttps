'use client';

import {
  CameraIcon,
  CheckCircleIcon,
  LockSimpleIcon,
  MapPinIcon,
} from '@phosphor-icons/react';
import {
  INSPECTION_CATEGORY_LABELS,
  INSPECTION_ITEM_RESULTS,
  INSPECTION_OVERALL_RESULTS,
  type DddpVerificationAction,
  type InspectionCategory,
  type InspectionItemResult,
  type InspectionOverallResult,
} from '@ttps/shared';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { DddpShell } from '../../../../components/DddpShell';
import {
  VerificationStatusBadge,
  VerificationTimeline,
} from '../../../../components/VerificationStatusBadge';
import { portalApiRequest, getApiBaseUrl } from '../../../../lib/portal-api';

interface ChecklistItem {
  id: string;
  category: InspectionCategory;
  itemKey: string;
  label: string;
  sourceEntityType: string;
  result: InspectionItemResult | null;
  comments: string | null;
  sortOrder: number;
}

interface EvidenceItem {
  id: string;
  url: string;
  caption: string | null;
  category: InspectionCategory | null;
  latitude: string | null;
  longitude: string | null;
  capturedAt: string | null;
}

interface InspectionRecord {
  id: string;
  status: string;
  scheduledDate: string | null;
  startedAt: string | null;
  inspectedAt: string | null;
  submittedAt: string | null;
  inspectionLatitude: string | null;
  inspectionLongitude: string | null;
  gpsAccuracyMeters: string | null;
  gpsMatchesFarm: boolean | null;
  overallResult: InspectionOverallResult | null;
  dddpAction: DddpVerificationAction | null;
  inspectionNotes: string | null;
  recommendations: string | null;
  rejectionReason: string | null;
  isLocked: boolean;
  checklistItems: ChecklistItem[];
  evidence: EvidenceItem[];
}

interface FarmDetailResponse {
  dddpProfileId: string;
  farm: {
    id: string;
    name: string;
    nameTa: string | null;
    address: string | null;
    villageArea: string | null;
    city: string | null;
    taluk: string | null;
    pincode: string | null;
    latitude: string | null;
    longitude: string | null;
    areaAcres: string | null;
    roadAccessInfo: string | null;
    parkingInfo: string | null;
    toiletCount: number | null;
    bathroomCount: number | null;
    diningAreaInfo: string | null;
    status: string;
    district: { nameEn: string; stateName?: string };
    farmerUser: {
      fullName: string | null;
      phone: string | null;
      farmerProfile: { displayName: string; bio: string | null } | null;
    };
    media: Array<{ id: string; url: string; isCover: boolean }>;
    facilities: Array<{ id: string; nameEn: string }>;
    activities: Array<{ id: string; nameEn: string }>;
    foodItems: Array<{ id: string; nameEn: string }>;
    verification: {
      id: string;
      status: string;
      dddpDecision: string | null;
      dddpRemarks: string | null;
      adminDecision: string | null;
      adminRemarks: string | null;
      inspections: InspectionRecord[];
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
  };
}

function DddpInspectionWorkspaceInner({
  accessToken,
  farmId,
}: {
  accessToken: string;
  farmId: string;
}) {
  const [data, setData] = useState<FarmDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [scheduleDate, setScheduleDate] = useState('');
  const [scheduleNotes, setScheduleNotes] = useState('');

  // Active inspection editable state
  const [activeInspection, setActiveInspection] = useState<InspectionRecord | null>(null);
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [gpsLat, setGpsLat] = useState('');
  const [gpsLng, setGpsLng] = useState('');
  const [gpsMatches, setGpsMatches] = useState(true);
  const [overallResult, setOverallResult] = useState<InspectionOverallResult>('SATISFACTORY');
  const [inspectionNotes, setInspectionNotes] = useState('');
  const [recommendations, setRecommendations] = useState('');
  const [actionRemarks, setActionRemarks] = useState('');
  const [correctionItemText, setCorrectionItemText] = useState('');
  const [correctionItems, setCorrectionItems] = useState<Array<{ targetSection: string; message: string }>>([]);

  // Evidence upload state
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [evidenceCaption, setEvidenceCaption] = useState('');
  const [evidenceCategory, setEvidenceCategory] = useState<InspectionCategory>('INFRASTRUCTURE');

  const hydrateInspection = (insp: InspectionRecord | null) => {
    setActiveInspection(insp);
    if (!insp) return;
    setChecklist(insp.checklistItems ?? []);
    setGpsLat(insp.inspectionLatitude ?? '');
    setGpsLng(insp.inspectionLongitude ?? '');
    setGpsMatches(insp.gpsMatchesFarm ?? true);
    setOverallResult(insp.overallResult ?? 'SATISFACTORY');
    setInspectionNotes(insp.inspectionNotes ?? '');
    setRecommendations(insp.recommendations ?? '');
  };

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await portalApiRequest<FarmDetailResponse>(`/dddp/verifications/${farmId}`, {
        accessToken,
      });
      setData(res);
      const latest = res.farm.verification?.inspections[0] ?? null;
      hydrateInspection(latest);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load farm verification details');
    } finally {
      setLoading(false);
    }
  }, [accessToken, farmId]);

  useEffect(() => {
    queueMicrotask(() => { void loadDetail(); });
  }, [loadDetail]);

  const handleSchedule = async () => {
    if (!scheduleDate) return;
    setBusy(true);
    setError(null);
    try {
      await portalApiRequest(`/dddp/verifications/${farmId}/schedule`, {
        method: 'POST',
        accessToken,
        body: {
          scheduledDate: new Date(scheduleDate).toISOString(),
          notes: scheduleNotes || undefined,
        },
      });
      setMessage('Physical inspection scheduled.');
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule inspection');
    } finally {
      setBusy(false);
    }
  };

  const handleStartInspection = async () => {
    setBusy(true);
    setError(null);
    try {
      const insp = await portalApiRequest<InspectionRecord>(
        `/dddp/verifications/${farmId}/inspections/start`,
        { method: 'POST', accessToken }
      );
      hydrateInspection(insp);
      setMessage('Physical inspection started. Checklist populated with all farmer-listed items.');
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start inspection');
    } finally {
      setBusy(false);
    }
  };

  const handleCaptureGps = () => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLat(pos.coords.latitude.toFixed(6));
        setGpsLng(pos.coords.longitude.toFixed(6));
        setMessage('GPS coordinates captured from device.');
      },
      () => {
        setError('Unable to capture GPS location. You can enter coordinates manually.');
      }
    );
  };

  const handleSaveDraft = async () => {
    if (!activeInspection) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await portalApiRequest<InspectionRecord>(
        `/dddp/verifications/${farmId}/inspections/${activeInspection.id}`,
        {
          method: 'PUT',
          accessToken,
          body: {
            inspectionLatitude: gpsLat ? Number(gpsLat) : null,
            inspectionLongitude: gpsLng ? Number(gpsLng) : null,
            gpsMatchesFarm: gpsMatches,
            inspectedAt: new Date().toISOString(),
            overallResult,
            inspectionNotes: inspectionNotes || null,
            recommendations: recommendations || null,
            checklistItems: checklist.map((item) => ({
              id: item.id,
              category: item.category,
              itemKey: item.itemKey,
              label: item.label,
              sourceEntityType: item.sourceEntityType as 'SYSTEM' | 'FACILITY' | 'ACTIVITY' | 'FOOD',
              result: item.result,
              comments: item.comments,
              sortOrder: item.sortOrder,
            })),
          },
        }
      );
      hydrateInspection(updated);
      setMessage('Inspection draft saved successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save draft');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadEvidence = async () => {
    if (!activeInspection || !evidenceFile) return;
    setBusy(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('file', evidenceFile);
      formData.append('caption', evidenceCaption);
      formData.append('category', evidenceCategory);
      if (gpsLat) formData.append('latitude', gpsLat);
      if (gpsLng) formData.append('longitude', gpsLng);

      const res = await fetch(
        `${getApiBaseUrl()}/dddp/verifications/${farmId}/inspections/${activeInspection.id}/evidence`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${accessToken}` },
          body: formData,
        }
      );
      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        throw new Error(errBody?.message || 'Evidence upload failed');
      }
      setEvidenceFile(null);
      setEvidenceCaption('');
      setMessage('Inspection evidence photograph uploaded.');
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload evidence');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitDecision = async (action: DddpVerificationAction) => {
    if (!activeInspection) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await portalApiRequest(
        `/dddp/verifications/${farmId}/inspections/${activeInspection.id}/submit`,
        {
          method: 'POST',
          accessToken,
          body: {
            action,
            overallResult,
            inspectionLatitude: gpsLat ? Number(gpsLat) : null,
            inspectionLongitude: gpsLng ? Number(gpsLng) : null,
            gpsMatchesFarm: gpsMatches,
            inspectedAt: new Date().toISOString(),
            inspectionNotes: inspectionNotes || undefined,
            recommendations: recommendations || undefined,
            rejectionReason: action === 'REJECT_RECOMMEND' ? actionRemarks : undefined,
            remarks: actionRemarks || undefined,
            correctionItems: action === 'REQUEST_CORRECTIONS' ? correctionItems : undefined,
            checklistItems: checklist.map((item) => ({
              id: item.id,
              category: item.category,
              itemKey: item.itemKey,
              label: item.label,
              sourceEntityType: item.sourceEntityType as 'SYSTEM' | 'FACILITY' | 'ACTIVITY' | 'FOOD',
              result: item.result,
              comments: item.comments,
              sortOrder: item.sortOrder,
            })),
          },
        }
      );
      setMessage(
        action === 'APPROVE_RECOMMEND'
          ? 'Approved and recommended to Admin for final review and publication!'
          : action === 'REJECT_RECOMMEND'
            ? 'Rejection recommendation submitted and logged.'
            : action === 'REQUEST_CORRECTIONS'
              ? 'Correction checklist sent to the farmer.'
              : 'Reinspection recommended.'
      );
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit verification report');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="p-6 text-sm text-neutral-500">Loading inspection workspace...</div>;
  if (!data) return <div className="p-6 text-sm text-red-600">{error || 'Farm not found'}</div>;

  const { farm } = data;
  const vStatus = farm.verification?.status ?? 'PENDING_DDDP_VERIFICATION';
  const isLocked = Boolean(activeInspection?.isLocked);

  const groupedChecklist = checklist.reduce<Record<string, ChecklistItem[]>>((acc, item) => {
    (acc[item.category] ??= []).push(item);
    return acc;
  }, {});

  const mapsUrl =
    farm.latitude && farm.longitude
      ? `https://www.google.com/maps?q=${farm.latitude},${farm.longitude}`
      : null;

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link href="/dddp/verifications" className="text-xs font-medium text-neutral-500 hover:underline">
            ← Back to District Farms
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-neutral-900">{farm.name}</h1>
            <VerificationStatusBadge status={vStatus} />
          </div>
          <p className="mt-1 text-sm text-neutral-600">
            Farmer: {farm.farmerUser.farmerProfile?.displayName || farm.farmerUser.fullName || '—'} · District: {farm.district.nameEn}
          </p>
        </div>
        {!activeInspection || isLocked ? (
          <button
            type="button"
            disabled={busy || vStatus === 'PUBLISHED' || vStatus === 'DDDP_APPROVED_PENDING_ADMIN'}
            onClick={handleStartInspection}
            className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-50"
          >
            {activeInspection ? 'Start Reinspection' : 'Start Physical Inspection'}
          </button>
        ) : null}
      </div>

      <VerificationTimeline status={vStatus} />

      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>
      ) : null}
      {message ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {message}
        </div>
      ) : null}

      {/* Farm Details Summary */}
      <div className="grid gap-4 md:grid-cols-2 rounded-xl border border-neutral-200 bg-white p-5">
        <div className="space-y-2 text-sm">
          <h2 className="text-base font-semibold text-neutral-900">Submitted Farm Details</h2>
          <p><span className="font-medium">Address:</span> {[farm.address, farm.villageArea, farm.taluk, farm.city, farm.pincode].filter(Boolean).join(', ') || 'Not provided'}</p>
          <p><span className="font-medium">Area:</span> {farm.areaAcres ? `${farm.areaAcres} acres` : 'Not specified'}</p>
          <p><span className="font-medium">Road Access:</span> {farm.roadAccessInfo || 'Not specified'}</p>
          <p><span className="font-medium">Parking:</span> {farm.parkingInfo || 'Not specified'}</p>
          <p><span className="font-medium">Toilets / Bathrooms:</span> {farm.toiletCount ?? 0} / {farm.bathroomCount ?? 0}</p>
          <p><span className="font-medium">Farmer Phone:</span> {farm.farmerUser.phone || 'Not shared'}</p>
          {mapsUrl ? (
            <a
              href={mapsUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline"
            >
              <MapPinIcon size={14} /> Open Declared Location on Google Maps ({farm.latitude}, {farm.longitude})
            </a>
          ) : (
            <p className="text-xs text-amber-700">No GPS coordinates submitted by farmer.</p>
          )}
        </div>
        <div>
          <h3 className="text-sm font-semibold text-neutral-900 mb-2">Submitted Farm Photos ({farm.media.length})</h3>
          <div className="grid grid-cols-3 gap-2">
            {farm.media.slice(0, 6).map((m) => (
              <img
                key={m.id}
                src={m.url}
                alt={farm.name}
                className="h-24 w-full rounded-lg object-cover border border-neutral-200"
              />
            ))}
          </div>
          <div className="mt-3 text-xs text-neutral-600">
            <strong>Listed items:</strong> {farm.facilities.length} facilities, {farm.activities.length} activities, {farm.foodItems.length} food items.
          </div>
        </div>
      </div>

      {/* Schedule Inspection */}
      {!activeInspection && (
        <div className="rounded-xl border border-neutral-200 bg-white p-5 space-y-3">
          <h2 className="text-base font-semibold text-neutral-900">Schedule Physical Visit</h2>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">Inspection Date &amp; Time</label>
              <input
                type="datetime-local"
                value={scheduleDate}
                onChange={(e) => setScheduleDate(e.target.value)}
                className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex-1 min-w-[200px]">
              <label className="block text-xs font-medium text-neutral-600 mb-1">Notes</label>
              <input
                type="text"
                value={scheduleNotes}
                onChange={(e) => setScheduleNotes(e.target.value)}
                placeholder="Optional visit scheduling notes"
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="button"
              disabled={busy || !scheduleDate}
              onClick={handleSchedule}
              className="rounded-lg border border-neutral-900 px-4 py-2 text-sm font-semibold text-neutral-900 hover:bg-neutral-50 disabled:opacity-50"
            >
              Schedule Visit
            </button>
          </div>
        </div>
      )}

      {/* Physical Inspection Checklist Workspace */}
      {activeInspection ? (
        <div className="space-y-6">
          {isLocked ? (
            <div className="flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-900">
              <LockSimpleIcon size={18} weight="bold" />
              <span>
                This inspection report was submitted and locked on{' '}
                {activeInspection.submittedAt
                  ? new Date(activeInspection.submittedAt).toLocaleString('en-IN')
                  : '—'}
                . It is now read-only unless amended by Admin.
              </span>
            </div>
          ) : null}

          {/* Checklist Categories A-E */}
          {(Object.keys(INSPECTION_CATEGORY_LABELS) as InspectionCategory[]).map((cat) => {
            const items = groupedChecklist[cat] ?? [];
            if (items.length === 0) return null;
            return (
              <div key={cat} className="rounded-xl border border-neutral-200 bg-white overflow-hidden">
                <div className="border-b border-neutral-200 bg-neutral-50 px-5 py-3">
                  <h3 className="text-sm font-bold text-neutral-900">
                    {INSPECTION_CATEGORY_LABELS[cat]}
                  </h3>
                </div>
                <div className="divide-y divide-neutral-100">
                  {items.map((item) => (
                    <div key={item.id} className="grid gap-3 px-5 py-3 md:grid-cols-12 md:items-center">
                      <div className="md:col-span-5 text-sm text-neutral-800">{item.label}</div>
                      <div className="md:col-span-3">
                        <select
                          disabled={isLocked}
                          value={item.result ?? ''}
                          onChange={(e) => {
                            const val = e.target.value as InspectionItemResult;
                            setChecklist((prev) =>
                              prev.map((c) => (c.id === item.id ? { ...c, result: val || null } : c))
                            );
                          }}
                          className="w-full rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs bg-white disabled:bg-neutral-50"
                        >
                          <option value="">Select verification...</option>
                          {INSPECTION_ITEM_RESULTS.map((r) => (
                            <option key={r} value={r}>
                              {r.replaceAll('_', ' ')}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="md:col-span-4">
                        <input
                          type="text"
                          disabled={isLocked}
                          value={item.comments ?? ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setChecklist((prev) =>
                              prev.map((c) => (c.id === item.id ? { ...c, comments: val } : c))
                            );
                          }}
                          placeholder="Inspector remarks / observations"
                          className="w-full rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs disabled:bg-neutral-50"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          {/* Category F: GPS & Inspection Evidence */}
          <div className="rounded-xl border border-neutral-200 bg-white p-5 space-y-4">
            <h3 className="text-sm font-bold text-neutral-900">
              F. Images, Supporting Evidence &amp; On-Site GPS Verification
            </h3>
            <div className="grid gap-3 md:grid-cols-4 items-end">
              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">Inspection Latitude</label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={gpsLat}
                  onChange={(e) => setGpsLat(e.target.value)}
                  placeholder="e.g. 11.016844"
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">Inspection Longitude</label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={gpsLng}
                  onChange={(e) => setGpsLng(e.target.value)}
                  placeholder="e.g. 76.955832"
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="button"
                disabled={isLocked}
                onClick={handleCaptureGps}
                className="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold hover:bg-neutral-50"
              >
                <MapPinIcon size={14} className="inline mr-1" /> Capture Live GPS
              </button>
              <label className="flex items-center gap-2 text-xs text-neutral-700 pb-2">
                <input
                  type="checkbox"
                  disabled={isLocked}
                  checked={gpsMatches}
                  onChange={(e) => setGpsMatches(e.target.checked)}
                />
                GPS matches declared farm location
              </label>
            </div>

            {!isLocked ? (
              <div className="grid gap-3 md:grid-cols-4 items-end border-t border-neutral-100 pt-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-600 mb-1">Upload Photo Evidence</label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setEvidenceFile(e.target.files?.[0] ?? null)}
                    className="w-full text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-600 mb-1">Category</label>
                  <select
                    value={evidenceCategory}
                    onChange={(e) => setEvidenceCategory(e.target.value as InspectionCategory)}
                    className="w-full rounded-lg border border-neutral-300 px-2.5 py-2 text-xs"
                  >
                    {(Object.keys(INSPECTION_CATEGORY_LABELS) as InspectionCategory[]).map((cat) => (
                      <option key={cat} value={cat}>{INSPECTION_CATEGORY_LABELS[cat]}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-600 mb-1">Photo Remark</label>
                  <input
                    type="text"
                    value={evidenceCaption}
                    onChange={(e) => setEvidenceCaption(e.target.value)}
                    placeholder="What does this photo show?"
                    className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs"
                  />
                </div>
                <button
                  type="button"
                  disabled={busy || !evidenceFile}
                  onClick={handleUploadEvidence}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-neutral-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  <CameraIcon size={14} /> Upload Evidence
                </button>
              </div>
            ) : null}

            {activeInspection.evidence.length > 0 ? (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2">
                {activeInspection.evidence.map((ev) => (
                  <div key={ev.id} className="rounded-lg border border-neutral-200 overflow-hidden">
                    <img src={ev.url} alt={ev.caption || 'Evidence'} className="h-28 w-full object-cover" />
                    <div className="p-2 text-xs">
                      <div className="font-medium text-neutral-800">{ev.caption || 'Inspection photo'}</div>
                      <div className="text-[11px] text-neutral-500">
                        {ev.category?.replaceAll('_', ' ') || 'General'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          {/* Category G: Overall Inspection & Submission Actions */}
          <div className="rounded-xl border border-neutral-200 bg-white p-5 space-y-4">
            <h3 className="text-sm font-bold text-neutral-900">
              G. Overall Inspection Result &amp; Recommendation to Admin
            </h3>
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <strong>Important:</strong> DDDP approval submits your recommendation to Admin. Only final Admin approval can publish a farm publicly.
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">Overall Inspection Result</label>
                <select
                  disabled={isLocked}
                  value={overallResult}
                  onChange={(e) => setOverallResult(e.target.value as InspectionOverallResult)}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm bg-white"
                >
                  {INSPECTION_OVERALL_RESULTS.map((r) => (
                    <option key={r} value={r}>{r.replaceAll('_', ' ')}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">
                  Remarks / Rejection Reason (mandatory for Reject/Corrections)
                </label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={actionRemarks}
                  onChange={(e) => setActionRemarks(e.target.value)}
                  placeholder="Summary remarks or reason for rejection/corrections"
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">Detailed Inspection Notes</label>
                <textarea
                  rows={3}
                  disabled={isLocked}
                  value={inspectionNotes}
                  onChange={(e) => setInspectionNotes(e.target.value)}
                  placeholder="Field observations, access conditions, hygiene, safety..."
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">Recommendations to Admin</label>
                <textarea
                  rows={3}
                  disabled={isLocked}
                  value={recommendations}
                  onChange={(e) => setRecommendations(e.target.value)}
                  placeholder="Recommended capacity, conditions, follow-ups..."
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            {!isLocked ? (
              <div className="space-y-2 border-t border-neutral-100 pt-3">
                <label className="block text-xs font-medium text-neutral-600">
                  Correction Checklist Items (for Farmer)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={correctionItemText}
                    onChange={(e) => setCorrectionItemText(e.target.value)}
                    placeholder="e.g. Add clear photos of toilet & drinking water area"
                    className="flex-1 rounded-lg border border-neutral-300 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!correctionItemText.trim()) return;
                      setCorrectionItems((prev) => [
                        ...prev,
                        { targetSection: 'FARM_DETAILS', message: correctionItemText.trim() },
                      ]);
                      setCorrectionItemText('');
                    }}
                    className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-semibold hover:bg-neutral-50"
                  >
                    + Add Item
                  </button>
                </div>
                {correctionItems.length > 0 ? (
                  <ul className="space-y-1 text-xs text-neutral-700">
                    {correctionItems.map((ci, idx) => (
                      <li key={idx} className="flex items-center justify-between rounded bg-amber-50 px-2.5 py-1">
                        <span>{ci.message}</span>
                        <button
                          type="button"
                          onClick={() => setCorrectionItems((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-red-600 hover:underline"
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}

            {!isLocked ? (
              <div className="flex flex-wrap gap-2 border-t border-neutral-200 pt-4">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSaveDraft}
                  className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-semibold text-neutral-800 hover:bg-neutral-50 disabled:opacity-50"
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSubmitDecision('APPROVE_RECOMMEND')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  <CheckCircleIcon size={16} weight="bold" /> Approve &amp; Recommend to Admin
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSubmitDecision('REQUEST_CORRECTIONS')}
                  className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  Request Farmer Corrections
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSubmitDecision('RECOMMEND_REINSPECTION')}
                  className="rounded-lg bg-purple-700 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-800 disabled:opacity-50"
                >
                  Recommend Reinspection
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSubmitDecision('REJECT_RECOMMEND')}
                  className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                >
                  Reject &amp; Recommend Rejection
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function DddpVerificationDetailPage() {
  const params = useParams<{ farmId: string }>();
  const farmId = params?.farmId ?? '';

  return (
    <DddpShell>
      {({ accessToken }) =>
        accessToken && farmId ? (
          <DddpInspectionWorkspaceInner accessToken={accessToken} farmId={farmId} />
        ) : null
      }
    </DddpShell>
  );
}
