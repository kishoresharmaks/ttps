'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { OpsShell } from '../../../../components/OpsShell';
import { portalApiRequest } from '../../../../lib/portal-api';

interface MappingRow {
  id: string;
  stateName: string;
  status: 'ACTIVE' | 'INACTIVE';
  effectiveFrom: string;
  effectiveTo: string | null;
  district: { id: string; nameEn: string; stateName?: string };
  dddpProfile: {
    id: string;
    dddpCode: string;
    status: string;
    user: { fullName: string | null; email: string | null };
  };
}

interface DistrictItem {
  id: string;
  nameEn: string;
  stateName?: string;
}

interface DddpProfileOption {
  id: string;
  dddpCode: string;
  status: string;
  user: { fullName: string | null };
  district: { nameEn: string };
}

function DistrictMappingsInner({ accessToken }: { accessToken: string }) {
  const [mappings, setMappings] = useState<MappingRow[]>([]);
  const [districts, setDistricts] = useState<DistrictItem[]>([]);
  const [dddpProfiles, setDddpProfiles] = useState<DddpProfileOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [stateName, setStateName] = useState('Tamil Nadu');
  const [districtId, setDistrictId] = useState('');
  const [dddpProfileId, setDddpProfileId] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [maps, dists, profilesRes] = await Promise.all([
        portalApiRequest<MappingRow[]>('/admin/district-dddp-mappings', { accessToken }),
        portalApiRequest<DistrictItem[]>('/districts', { accessToken }),
        portalApiRequest<{ items: DddpProfileOption[] }>('/ops/dddps?limit=100', { accessToken }),
      ]);
      setMappings(Array.isArray(maps) ? maps : []);
      setDistricts(Array.isArray(dists) ? dists : []);
      setDddpProfiles(profilesRes?.items ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load district DDDP mappings');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    queueMicrotask(() => { void loadAll(); });
  }, [loadAll]);

  const handleCreate = async () => {
    if (!districtId || !dddpProfileId) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await portalApiRequest<{ reconciled: { assigned: number; unassigned: number } }>(
        '/admin/district-dddp-mappings',
        {
          method: 'POST',
          accessToken,
          body: { stateName, districtId, dddpProfileId },
        }
      );
      setMessage(
        `Mapping saved. Auto-allocated ${res.reconciled.assigned} previously unassigned farm(s).`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create mapping');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleStatus = async (row: MappingRow) => {
    setBusy(true);
    setError(null);
    try {
      const nextStatus = row.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
      await portalApiRequest(`/admin/district-dddp-mappings/${row.id}`, {
        method: 'PATCH',
        accessToken,
        body: {
          status: nextStatus,
          reason: `Changed to ${nextStatus} by Admin`,
        },
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update mapping');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/verifications" className="text-xs font-medium text-neutral-500 hover:underline">
          ← Back to Farm Verifications
        </Link>
        <h1 className="mt-1 text-2xl font-bold text-neutral-900">
          Automatic District-to-DDDP Mappings
        </h1>
        <p className="mt-1 text-sm text-neutral-600">
          Configure which active DDDP automatically receives newly submitted farms for each district. Supports multiple districts per DDDP and load-balancing across multiple DDDPs in the same district.
        </p>
      </div>

      {error ? <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div> : null}
      {message ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</div> : null}

      <div className="rounded-xl border border-neutral-200 bg-white p-5 space-y-3">
        <h2 className="text-sm font-bold text-neutral-900">Add District DDDP Mapping</h2>
        <div className="grid gap-3 md:grid-cols-4 items-end">
          <div>
            <label className="block text-xs font-medium text-neutral-600 mb-1">State</label>
            <input
              type="text"
              value={stateName}
              onChange={(e) => setStateName(e.target.value)}
              className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-neutral-600 mb-1">District</label>
            <select
              value={districtId}
              onChange={(e) => setDistrictId(e.target.value)}
              className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm bg-white"
            >
              <option value="">Select district...</option>
              {districts.map((d) => (
                <option key={d.id} value={d.id}>{d.nameEn}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-neutral-600 mb-1">DDDP Partner</label>
            <select
              value={dddpProfileId}
              onChange={(e) => setDddpProfileId(e.target.value)}
              className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm bg-white"
            >
              <option value="">Select DDDP...</option>
              {dddpProfiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.user.fullName || p.dddpCode} ({p.dddpCode})
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            disabled={busy || !districtId || !dddpProfileId}
            onClick={handleCreate}
            className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-50"
          >
            Save Mapping
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold uppercase text-neutral-600">
            <tr>
              <th className="px-4 py-3">State</th>
              <th className="px-4 py-3">District</th>
              <th className="px-4 py-3">DDDP Partner</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Effective From</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {loading ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-neutral-500">Loading mappings...</td></tr>
            ) : mappings.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-neutral-500">No explicit mappings yet. Active DDDP profiles automatically cover their primary district.</td></tr>
            ) : (
              mappings.map((row) => (
                <tr key={row.id}>
                  <td className="px-4 py-3 text-xs">{row.stateName}</td>
                  <td className="px-4 py-3 text-xs font-medium">{row.district.nameEn}</td>
                  <td className="px-4 py-3 text-xs">
                    {row.dddpProfile.user.fullName || '—'} ({row.dddpProfile.dddpCode})
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${row.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-800' : 'bg-neutral-100 text-neutral-600'}`}>
                      {row.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-neutral-500">
                    {new Date(row.effectiveFrom).toLocaleDateString('en-IN')}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleToggleStatus(row)}
                      className="rounded-lg border border-neutral-300 px-3 py-1 text-xs font-semibold hover:bg-neutral-50"
                    >
                      {row.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                    </button>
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

export default function AdminDistrictMappingsPage() {
  return (
    <OpsShell mode="admin">
      {({ accessToken }) =>
        accessToken ? <DistrictMappingsInner accessToken={accessToken} /> : null
      }
    </OpsShell>
  );
}
