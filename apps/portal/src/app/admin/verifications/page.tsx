'use client';

import { MagnifyingGlassIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { OpsShell } from '../../../components/OpsShell';
import { VerificationStatusBadge } from '../../../components/VerificationStatusBadge';
import { portalApiRequest } from '../../../lib/portal-api';

interface AdminVerificationRow {
  id: string;
  name: string;
  city: string | null;
  status: string;
  submittedAt: string | null;
  updatedAt: string;
  district: { id: string; nameEn: string; stateName?: string };
  farmerUser: {
    id: string;
    fullName: string | null;
    email: string | null;
    phone: string | null;
    farmerProfile: { displayName: string } | null;
  };
  verification: {
    id: string;
    status: string;
    submittedAt: string | null;
    dddpDecision: string | null;
    adminDecision: string | null;
    assignedDddpProfile: {
      id: string;
      dddpCode: string;
      user: { fullName: string | null };
    } | null;
    inspections: Array<{
      id: string;
      status: string;
      overallResult: string | null;
      dddpAction: string | null;
      submittedAt: string | null;
    }>;
  } | null;
}

const ADMIN_TABS = [
  { key: '', label: 'All Farms' },
  { key: 'PENDING_DDDP_VERIFICATION', label: 'Pending DDDP' },
  { key: 'UNASSIGNED_DDDP', label: 'Unassigned DDDP' },
  { key: 'INSPECTION_IN_PROGRESS', label: 'In Inspection' },
  { key: 'DDDP_APPROVED_PENDING_ADMIN', label: 'Pending Admin Approval' },
  { key: 'DDDP_REJECTED', label: 'DDDP Rejected' },
  { key: 'FARMER_CORRECTION_REQUIRED', label: 'Correction Required' },
  { key: 'ADMIN_CHANGES_REQUIRED', label: 'Admin Changes Req.' },
  { key: 'APPROVED', label: 'Admin Approved' },
  { key: 'PUBLISHED', label: 'Published (Live)' },
  { key: 'ADMIN_REJECTED', label: 'Admin Rejected' },
] as const;

function AdminVerificationsInner({ accessToken }: { accessToken: string }) {
  const [statusFilter, setStatusFilter] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [districtFilter, setDistrictFilter] = useState('');
  const [search, setSearch] = useState('');
  const [submittedFrom, setSubmittedFrom] = useState('');
  const [submittedTo, setSubmittedTo] = useState('');
  const [items, setItems] = useState<AdminVerificationRow[]>([]);
  const [summary, setSummary] = useState<Record<string, number>>({});
  const [districts, setDistricts] = useState<Array<{ id: string; nameEn: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    portalApiRequest<Array<{ id: string; nameEn: string }>>('/districts', { accessToken })
      .then((res: Array<{ id: string; nameEn: string }>) => setDistricts(Array.isArray(res) ? res : []))
      .catch(() => {});
  }, [accessToken]);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      if (stateFilter.trim()) params.set('stateName', stateFilter.trim());
      if (districtFilter) params.set('districtId', districtFilter);
      if (search.trim()) params.set('search', search.trim());
      if (submittedFrom) params.set('submittedFrom', submittedFrom);
      if (submittedTo) params.set('submittedTo', submittedTo);
      const res = await portalApiRequest<{
        summary: Record<string, number>;
        items: AdminVerificationRow[];
      }>(`/admin/verifications?${params.toString()}`, { accessToken });
      setItems(res.items);
      setSummary(res.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load farm verification queue');
    } finally {
      setLoading(false);
    }
  }, [accessToken, districtFilter, search, stateFilter, statusFilter, submittedFrom, submittedTo]);

  useEffect(() => {
    queueMicrotask(() => { void loadQueue(); });
  }, [loadQueue]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900">
            Farm Verification Management
          </h1>
          <p className="mt-1 text-sm text-neutral-600">
            Review DDDP physical inspection reports, monitor district allocation, and make final approval and publication decisions. Only Admin approval publishes a farm live.
          </p>
        </div>
        <Link
          href="/admin/verifications/mappings"
          className="rounded-lg border border-neutral-900 px-4 py-2 text-xs font-semibold text-neutral-900 hover:bg-neutral-50"
        >
          Manage District DDDP Mappings
        </Link>
      </div>

      {/* Queue Tabs */}
      <div className="flex flex-wrap gap-2">
        {ADMIN_TABS.map((tab) => {
          const active = statusFilter === tab.key;
          const count = tab.key
            ? summary[tab.key] ?? 0
            : Object.values(summary).reduce((a, b) => a + b, 0);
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

      {/* Filters */}
      <div className="grid gap-3 md:grid-cols-5 rounded-xl border border-neutral-200 bg-white p-4">
        <div className="flex items-center gap-2 rounded-lg border border-neutral-300 px-3 py-1.5 md:col-span-2">
          <MagnifyingGlassIcon size={15} className="text-neutral-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search farm, farmer, or city..."
            className="w-full text-xs outline-none"
          />
        </div>
        <select
          value={districtFilter}
          onChange={(e) => setDistrictFilter(e.target.value)}
          className="rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs bg-white"
        >
          <option value="">All Districts</option>
          {districts.map((d) => (
            <option key={d.id} value={d.id}>{d.nameEn}</option>
          ))}
        </select>
        <input
          type="date"
          value={submittedFrom}
          onChange={(e) => setSubmittedFrom(e.target.value)}
          aria-label="Submitted from"
          className="rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs"
        />
        <input
          type="date"
          value={submittedTo}
          onChange={(e) => setSubmittedTo(e.target.value)}
          aria-label="Submitted to"
          className="rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs"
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
              <th className="px-4 py-3">Assigned DDDP</th>
              <th className="px-4 py-3">Verification Status</th>
              <th className="px-4 py-3">Inspection Result</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {loading ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-neutral-500">
                  Loading verifications...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-neutral-500">
                  No farms match the selected filters.
                </td>
              </tr>
            ) : (
              items.map((row) => {
                const v = row.verification;
                const insp = v?.inspections[0] ?? null;
                return (
                  <tr key={row.id} className="hover:bg-neutral-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-neutral-900">{row.name}</div>
                      <div className="text-xs text-neutral-500">{row.city || '—'}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-neutral-700">
                      {row.farmerUser.farmerProfile?.displayName || row.farmerUser.fullName || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-neutral-700">
                      {row.district.nameEn}
                      <div className="text-[11px] text-neutral-400">
                        {row.district.stateName || 'Tamil Nadu'}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-neutral-700">
                      {v?.assignedDddpProfile ? (
                        <div>
                          <div className="font-medium">{v.assignedDddpProfile.user.fullName}</div>
                          <div className="text-[11px] text-neutral-400">{v.assignedDddpProfile.dddpCode}</div>
                        </div>
                      ) : (
                        <span className="font-semibold text-orange-700">Unassigned</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <VerificationStatusBadge status={v?.status ?? row.status} />
                    </td>
                    <td className="px-4 py-3 text-xs text-neutral-600">
                      {insp?.overallResult ? insp.overallResult.replaceAll('_', ' ') : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/admin/verifications/${row.id}`}
                        className="inline-flex items-center rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800"
                      >
                        Review Report
                      </Link>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function AdminVerificationsPage() {
  return (
    <OpsShell mode="admin">
      {({ accessToken }) =>
        accessToken ? <AdminVerificationsInner accessToken={accessToken} /> : null
      }
    </OpsShell>
  );
}
