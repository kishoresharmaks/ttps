'use client';

import { ArrowClockwiseIcon } from '@phosphor-icons/react';
import { useCallback, useEffect, useState } from 'react';
import {
  ConsoleAlert,
  ConsoleLoading,
  ConsolePageHeader,
} from '../../../../components/KumoConsolePrimitives';
import { OpsShell } from '../../../../components/OpsShell';
import { portalApiRequest } from '../../../../lib/portal-api';

interface MonetizationReport {
  payments: {
    grossCollectedPaise: number;
    verifiedPurchasesCount: number;
    tokensPurchased: number;
    bonusTokensIssued: number;
    byStatus: Record<string, number>;
  };
  tokens: {
    outstandingAvailable: number;
    currentlyReserved: number;
    lifetimePurchased: number;
    lifetimeConsumedOnPromotions: number;
  };
  promotions: {
    activeCampaigns: number;
    sponsoredImpressions: number;
    sponsoredClicks: number;
    byLevel: Array<{
      levelId: string;
      levelName: string;
      campaignCount: number;
      tokensSpent: number;
      tokensReserved: number;
    }>;
    byDistrict: Array<{
      districtId: string;
      districtName: string;
      campaignCount: number;
      tokensSpent: number;
      tokensReserved: number;
    }>;
  };
}

interface AdminCampaignRow {
  id: string;
  status: string;
  durationDays: number;
  dailyTokenRate: number;
  totalReservedTokens: number;
  totalSpentTokens: number;
  remainingReservedTokens: number;
  startsAt: string;
  endsAt: string;
  farm: { id: string; name: string; slug: string };
  farmer: { id: string; fullName: string | null; email: string | null };
  promotionLevel: { id: string; name: string; code: string };
  targetDistrict: { id: string; nameEn: string };
  _count?: { searchImpressions: number; farmClicks: number };
}

function formatInr(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function AdminCampaignsInner({ accessToken }: { accessToken: string }) {
  const [report, setReport] = useState<MonetizationReport | null>(null);
  const [campaigns, setCampaigns] = useState<AdminCampaignRow[]>([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rep, cmp] = await Promise.all([
        portalApiRequest<MonetizationReport>('/admin/monetization/report', { accessToken }),
        portalApiRequest<AdminCampaignRow[]>(
          `/admin/monetization/campaigns?status=${encodeURIComponent(statusFilter)}`,
          { accessToken }
        ),
      ]);
      setReport(rep);
      setCampaigns(cmp ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load monetization report');
    } finally {
      setLoading(false);
    }
  }, [accessToken, statusFilter]);

  useEffect(() => {
    queueMicrotask(() => { void load(); });
  }, [load]);

  async function runAction(
    campaignId: string,
    action: 'PAUSE' | 'RESUME' | 'SUSPEND' | 'CANCEL'
  ) {
    const reason = window.prompt(`Enter audit reason for ${action}:`);
    if (!reason || reason.trim().length < 3) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await portalApiRequest(`/admin/monetization/campaigns/${campaignId}/action`, {
        method: 'POST',
        accessToken,
        body: { action, reason: reason.trim() },
      });
      setSuccess(`Campaign action ${action} completed.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Campaign action failed');
    } finally {
      setBusy(false);
    }
  }

  async function compensate(campaignId: string) {
    const amountRaw = window.prompt('Bonus tokens to compensate:');
    const amount = Number(amountRaw);
    if (!Number.isInteger(amount) || amount <= 0) return;
    const reason = window.prompt('Audit reason for platform compensation:');
    if (!reason || reason.trim().length < 3) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await portalApiRequest(`/admin/monetization/campaigns/${campaignId}/compensate`, {
        method: 'POST',
        accessToken,
        body: { amount, reason: reason.trim() },
      });
      setSuccess(`Issued ${amount} bonus compensation tokens.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Compensation failed');
    } finally {
      setBusy(false);
    }
  }

  async function runSettlementNow() {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await portalApiRequest<{
        activated: number;
        settled: number;
        completed: number;
      }>('/admin/monetization/settlements/run', { method: 'POST', accessToken });
      setSuccess(
        `Settlement complete: ${res.activated} activated, ${res.settled} daily periods settled, ${res.completed} completed.`
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Settlement run failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6 pb-12">
      <ConsolePageHeader
        title="Campaigns & Revenue Reports"
        subtitle="Cash payment collection (INR) is tracked separately from internal promotion token consumption."
        actions={
          <button
            type="button"
            disabled={busy}
            onClick={() => void runSettlementNow()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50"
          >
            <ArrowClockwiseIcon size={14} />
            Run Daily Settlement Now
          </button>
        }
      />

      {error ? <ConsoleAlert variant="error" description={error} /> : null}
      {success ? <ConsoleAlert variant="success" description={success} /> : null}

      {loading || !report ? (
        <ConsoleLoading label="Loading campaigns & reports..." />
      ) : (
        <>
          {/* INR Cash Revenue vs Token Economy */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-5">
              <div className="text-xs font-bold uppercase tracking-wide text-emerald-900">
                Real Payment Revenue (Razorpay INR)
              </div>
              <div className="mt-2 text-3xl font-bold text-emerald-950">
                {formatInr(report.payments.grossCollectedPaise)}
              </div>
              <p className="mt-1 text-xs text-emerald-800">
                {report.payments.verifiedPurchasesCount} verified purchases •{' '}
                {report.payments.tokensPurchased.toLocaleString('en-IN')} purchased +{' '}
                {report.payments.bonusTokensIssued.toLocaleString('en-IN')} bonus tokens issued
              </p>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-5">
              <div className="text-xs font-bold uppercase tracking-wide text-neutral-500">
                Token Economy (Not New Revenue)
              </div>
              <div className="mt-2 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                <div>
                  <div className="text-neutral-500">Available</div>
                  <div className="mt-0.5 text-lg font-bold text-neutral-900">
                    {report.tokens.outstandingAvailable}
                  </div>
                </div>
                <div>
                  <div className="text-neutral-500">Reserved</div>
                  <div className="mt-0.5 text-lg font-bold text-amber-800">
                    {report.tokens.currentlyReserved}
                  </div>
                </div>
                <div>
                  <div className="text-neutral-500">Consumed</div>
                  <div className="mt-0.5 text-lg font-bold text-[#1F4E3D]">
                    {report.tokens.lifetimeConsumedOnPromotions}
                  </div>
                </div>
                <div>
                  <div className="text-neutral-500">Active Cmps</div>
                  <div className="mt-0.5 text-lg font-bold text-neutral-900">
                    {report.promotions.activeCampaigns}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-neutral-200 bg-white p-4">
              <h3 className="text-xs font-bold uppercase text-neutral-500">Tokens by Level</h3>
              <ul className="mt-2 space-y-1.5 text-sm">
                {report.promotions.byLevel.map((row) => (
                  <li key={row.levelId} className="flex justify-between">
                    <span>
                      {row.levelName} ({row.campaignCount})
                    </span>
                    <span className="font-semibold">
                      {row.tokensSpent} spent / {row.tokensReserved} reserved
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-neutral-200 bg-white p-4">
              <h3 className="text-xs font-bold uppercase text-neutral-500">Tokens by District</h3>
              <ul className="mt-2 space-y-1.5 text-sm">
                {report.promotions.byDistrict.map((row) => (
                  <li key={row.districtId} className="flex justify-between">
                    <span>
                      {row.districtName} ({row.campaignCount})
                    </span>
                    <span className="font-semibold">
                      {row.tokensSpent} spent / {row.tokensReserved} reserved
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Campaigns Table */}
          <section className="space-y-3 rounded-xl border border-neutral-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-neutral-900">All Campaigns</h2>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="SCHEDULED">Scheduled</option>
                <option value="PAUSED">Paused</option>
                <option value="SUSPENDED">Suspended</option>
                <option value="COMPLETED">Completed</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead>
                  <tr className="border-b border-neutral-200 text-xs uppercase text-neutral-500">
                    <th className="py-2 pr-3 font-medium">Farm / Farmer</th>
                    <th className="py-2 pr-3 font-medium">Level / District</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 text-right font-medium">Spent / Res</th>
                    <th className="py-2 pr-3 text-right font-medium">Impr / Clicks</th>
                    <th className="py-2 text-right font-medium">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {campaigns.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-neutral-900">{c.farm.name}</div>
                        <div className="text-xs text-neutral-500">
                          {c.farmer.fullName || c.farmer.email}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-xs">
                        <div className="font-medium">{c.promotionLevel.name}</div>
                        <div className="text-neutral-500">{c.targetDistrict.nameEn}</div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-semibold">
                          {c.status}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-right text-xs">
                        {c.totalSpentTokens} / {c.remainingReservedTokens}
                      </td>
                      <td className="py-2.5 pr-3 text-right text-xs">
                        {c._count?.searchImpressions ?? 0} / {c._count?.farmClicks ?? 0}
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1">
                          {c.status === 'ACTIVE' ? (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void runAction(c.id, 'PAUSE')}
                                className="rounded border border-neutral-300 px-2 py-1 text-[11px] font-medium"
                              >
                                Pause
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void runAction(c.id, 'SUSPEND')}
                                className="rounded border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-medium text-red-700"
                              >
                                Suspend
                              </button>
                            </>
                          ) : null}
                          {c.status === 'PAUSED' || c.status === 'SUSPENDED' ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void runAction(c.id, 'RESUME')}
                              className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-800"
                            >
                              Resume
                            </button>
                          ) : null}
                          {c.status !== 'CANCELLED' && c.status !== 'COMPLETED' ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void runAction(c.id, 'CANCEL')}
                              className="rounded border border-red-200 px-2 py-1 text-[11px] font-medium text-red-700"
                            >
                              Cancel
                            </button>
                          ) : null}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void compensate(c.id)}
                            className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-900"
                          >
                            Compensate
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

export default function AdminMonetizationCampaignsPage() {
  return (
    <OpsShell mode="admin">
      {({ accessToken }) => (accessToken ? <AdminCampaignsInner accessToken={accessToken} /> : null)}
    </OpsShell>
  );
}
