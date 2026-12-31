'use client';

import { MagnifyingGlassIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { DddpShell } from '../../../components/DddpShell';
import { VerificationStatusBadge } from '../../../components/VerificationStatusBadge';
import { portalApiRequest } from '../../../lib/portal-api';

interface DddpFarmQueueItem {
  id: string;
  name: string;
  nameTa: string | null;
  city: string | null;
  villageArea: string | null;
  status: string;
  verificationStatus: string;
  submittedAt: string | null;
  updatedAt: string;
  district: { id: string; nameEn: string; stateName?: string };
  farmerName: string;
  coverUrl: string | null;
  counts: { facilities: number; activities: number; foodItems: number };
  latestInspection: {
    id: string;
    status: string;
    scheduledDate: string | null;
    inspectedAt: string | null;
    overallResult: string | null;
    dddpAction: string | null;
  } | null;
}

const STATUS_TABS = [
  { key: '', label: 'All District Farms' },
  { key: 'PENDING_DDDP_VERIFICATION', label: 'Pending Verification' },
  { key: 'INSPECTION_SCHEDULED', label: 'Scheduled' },
  { key: 'INSPECTION_IN_PROGRESS', label: 'In Progress' },
  { key: 'DDDP_APPROVED_PENDING_ADMIN', label: 'DDDP Approved' },
  { key: 'DDDP_REJECTED', label: 'DDDP Rejected' },
  { key: 'FARMER_CORRECTION_REQUIRED', label: 'Corrections Requested' },
  { key: 'PENDING_REINSPECTION', label: 'Reinspection Required' },
] as const;

function DddpVerificationsInner({ accessToken }: { accessToken: string }) {
  const searchParams = useSearchParams();
  const initialStatus = searchParams.get('status') ?? '';

  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<DddpFarmQueueItem[]>([]);
  const [summary, setSummary] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    queueMicrotask(() => setStatusFilter(searchParams.get('status') ?? ''));
  }, [searchParams]);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());
      const res = await portalApiRequest<{
        summary: Record<string, number>;
        items: DddpFarmQueueItem[];
      }>(`/dddp/verifications?${params.toString()}`, { accessToken });
      setItems(res.items);
      setSummary(res.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load district verification queue');
    } finally {
      setLoading(false);
    }
  }, [accessToken, search, statusFilter]);

  useEffect(() => {
    queueMicrotask(() => { void loadQueue(); });
  }, [loadQueue]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900">
            District Farm Verifications
          </h1>
          <p className="mt-1 text-sm text-neutral-600">
            Automatically allocated farms in your assigned district(s). Conduct physical field inspections, verify facilities, upload photographic evidence, and submit recommendations to Admin.
          </p>
        </div>
      </div>

      {/* Status filter pills */}
      <div className="flex flex-wrap gap-2">
        {STATUS_TABS.map((tab) => {
          const active = statusFilter === tab.key;
          const count = tab.key ? summary[tab.key] ?? 0 : Object.values(summary).reduce((a, b) => a + b, 0);
          return (
            <button
              key={tab.key || 'all'}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'border-neutral-900 bg-neutral-900 text-white'
                  : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50'
              }`}
            >
              {tab.label} <span className="ml-1 opacity-75">({count})</span>
            </button>
          );
        })}
      </div>

      {/* Search bar */}
      <div className="flex items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3 py-2 max-w-md">
        <MagnifyingGlassIcon size={16} className="text-neutral-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search farm name, farmer, or city..."
          className="w-full bg-transparent text-sm outline-none"
        />
      </div>

      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold uppercase text-neutral-600">
            <tr>
              <th className="px-4 py-3">Farm</th>
              <th className="px-4 py-3">Farmer</th>
              <th className="px-4 py-3">District</th>
              <th className="px-4 py-3">Submitted</th>
              <th className="px-4 py-3">Verification Status</th>
              <th className="px-4 py-3">Inspection</th>
              <th className="px-4 py-3">Updated</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {loading ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-neutral-500">
                  Loading district farms...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-neutral-500">
                  No farms found for the selected filter in your assigned district(s).
                </td>
              </tr>
            ) : (
              items.map((farm) => (
                <tr key={farm.id} className="hover:bg-neutral-50/70">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-neutral-900">{farm.name}</div>
                    <div className="text-xs text-neutral-500">
                      {farm.villageArea || farm.city || 'Location pending'} · {farm.counts.facilities} facilities · {farm.counts.activities} activities
                    </div>
                  </td>
                  <td className="px-4 py-3 text-neutral-700">{farm.farmerName}</td>
                  <td className="px-4 py-3 text-neutral-700">{farm.district.nameEn}</td>
                  <td className="px-4 py-3 text-xs text-neutral-500">
                    {farm.submittedAt
                      ? new Date(farm.submittedAt).toLocaleDateString('en-IN')
                      : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <VerificationStatusBadge status={farm.verificationStatus} />
                  </td>
                  <td className="px-4 py-3 text-xs text-neutral-600">
                    {farm.latestInspection ? (
                      <div>
                        <div className="font-medium">{farm.latestInspection.status}</div>
                        {farm.latestInspection.overallResult ? (
                          <div className="text-neutral-500">
                            {farm.latestInspection.overallResult.replaceAll('_', ' ')}
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      <span className="text-neutral-400">Not started</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-neutral-500">
                    {new Date(farm.updatedAt).toLocaleDateString('en-IN')}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/dddp/verifications/${farm.id}`}
                      className="inline-flex items-center rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800"
                    >
                      View &amp; Inspect
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function DddpVerificationsPage() {
  return (
    <DddpShell>
      {({ accessToken }) =>
        accessToken ? (
          <Suspense fallback={<div className="p-6 text-sm text-neutral-500">Loading...</div>}>
            <DddpVerificationsInner accessToken={accessToken} />
          </Suspense>
        ) : null
      }
    </DddpShell>
  );
}
