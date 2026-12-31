'use client';

import {
  ChartBarIcon,
  CoinsIcon,
  PlusCircleIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { FarmerShell } from '../../../components/FarmerShell';
import {
  ConsoleAlert,
  ConsoleLoading,
  ConsolePageHeader,
} from '../../../components/KumoConsolePrimitives';
import { portalApiRequest } from '../../../lib/portal-api';

interface PromotionCampaignRow {
  id: string;
  status: 'SCHEDULED' | 'ACTIVE' | 'PAUSED' | 'SUSPENDED' | 'COMPLETED' | 'CANCELLED';
  durationDays: number;
  dailyTokenRate: number;
  totalReservedTokens: number;
  totalSpentTokens: number;
  remainingReservedTokens: number;
  startsAt: string;
  endsAt: string;
  cancelledAt: string | null;
  cancelReason: string | null;
  farm: {
    id: string;
    name: string;
    slug: string;
    media?: Array<{ url: string }>;
  };
  promotionLevel: { id: string; code: string; name: string; priority: number };
  targetDistrict: { id: string; nameEn: string; nameTa: string };
  _count?: { searchImpressions: number; farmClicks: number };
}

const STATUS_TABS = [
  { key: 'ALL', label: 'All Campaigns' },
  { key: 'ACTIVE', label: 'Active' },
  { key: 'SCHEDULED', label: 'Scheduled' },
  { key: 'COMPLETED', label: 'Completed' },
  { key: 'CANCELLED', label: 'Cancelled' },
] as const;

const STATUS_STYLES: Record<string, string> = {
  ACTIVE: 'bg-emerald-100 text-emerald-900',
  SCHEDULED: 'bg-blue-100 text-blue-900',
  PAUSED: 'bg-amber-100 text-amber-900',
  SUSPENDED: 'bg-red-100 text-red-900',
  COMPLETED: 'bg-neutral-200 text-neutral-800',
  CANCELLED: 'bg-neutral-100 text-neutral-600',
};

function FarmerPromotionsInner({ accessToken }: { accessToken: string }) {
  const [campaigns, setCampaigns] = useState<PromotionCampaignRow[]>([]);
  const [tab, setTab] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<PromotionCampaignRow | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  const loadCampaigns = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await portalApiRequest<PromotionCampaignRow[]>(
        '/farmer/promotions/campaigns',
        { accessToken }
      );
      setCampaigns(rows ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load promotion campaigns');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    queueMicrotask(() => { void loadCampaigns(); });
  }, [loadCampaigns]);

  async function confirmCancel() {
    if (!cancelTarget) return;
    setCancelling(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await portalApiRequest<{ tokensRefunded: number }>(
        `/farmer/promotions/campaigns/${cancelTarget.id}/cancel`,
        {
          method: 'POST',
          accessToken,
          body: { reason: cancelReason.trim() || undefined },
        }
      );
      setSuccess(
        `Campaign cancelled. ${res.tokensRefunded.toLocaleString('en-IN')} unconsumed reserved tokens were returned to your wallet.`
      );
      setCancelTarget(null);
      setCancelReason('');
      await loadCampaigns();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel campaign');
    } finally {
      setCancelling(false);
    }
  }

  const filtered = campaigns.filter((c) => (tab === 'ALL' ? true : c.status === tab));

  return (
    <div className="space-y-6 pb-12">
      <ConsolePageHeader
        title="Farm Promotions"
        subtitle="Manage optional sponsored placements in district search results. Organic discovery remains free."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link
              href="/farmer/tokens"
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-sm font-medium text-neutral-800 hover:bg-neutral-50"
            >
              <CoinsIcon size={16} weight="duotone" />
              Token Wallet
            </Link>
            <Link
              href="/farmer/promotions/new"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1F4E3D] px-3.5 py-2 text-sm font-semibold text-white hover:bg-[#173B2E]"
            >
              <PlusCircleIcon size={16} weight="duotone" />
              Create Campaign
            </Link>
          </div>
        }
      />

      {error ? <ConsoleAlert variant="error" description={error} /> : null}
      {success ? <ConsoleAlert variant="success" description={success} /> : null}

      <div className="flex flex-wrap gap-2">
        {STATUS_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === t.key
                ? 'bg-[#1F4E3D] text-white'
                : 'border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <ConsoleLoading label="Loading campaigns..." />
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-neutral-300 bg-white p-10 text-center">
          <p className="text-sm font-medium text-neutral-700">No campaigns in this view yet.</p>
          <p className="mt-1 text-xs text-neutral-500">
            Launch a Search Boost, Featured Farm, or Premium Promotion whenever you want extra visibility.
          </p>
          <Link
            href="/farmer/promotions/new"
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#1F4E3D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#173B2E]"
          >
            <PlusCircleIcon size={14} weight="duotone" />
            Create First Campaign
          </Link>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {filtered.map((c) => {
            const canCancel = c.status === 'ACTIVE' || c.status === 'SCHEDULED' || c.status === 'PAUSED';
            const progress =
              c.totalReservedTokens > 0
                ? Math.min(100, Math.round((c.totalSpentTokens / c.totalReservedTokens) * 100))
                : 0;
            return (
              <div
                key={c.id}
                className="flex flex-col justify-between rounded-xl border border-neutral-200 bg-white p-5 shadow-sm"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          STATUS_STYLES[c.status] ?? 'bg-neutral-100 text-neutral-700'
                        }`}
                      >
                        {c.status}
                      </span>
                      <h3 className="mt-2 text-base font-bold text-neutral-900">{c.farm.name}</h3>
                      <p className="text-xs text-neutral-600">
                        {c.promotionLevel.name} • {c.targetDistrict.nameEn}
                      </p>
                    </div>
                    <div className="text-right text-xs text-neutral-500">
                      <div className="font-semibold text-neutral-900">{c.dailyTokenRate} tokens/day</div>
                      <div>{c.durationDays} day{c.durationDays === 1 ? '' : 's'}</div>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg bg-neutral-50 p-3 text-center text-xs">
                    <div>
                      <div className="text-neutral-500">Reserved</div>
                      <div className="mt-0.5 font-bold text-neutral-900">{c.totalReservedTokens}</div>
                    </div>
                    <div>
                      <div className="text-neutral-500">Spent</div>
                      <div className="mt-0.5 font-bold text-neutral-900">{c.totalSpentTokens}</div>
                    </div>
                    <div>
                      <div className="text-neutral-500">Refundable</div>
                      <div className="mt-0.5 font-bold text-emerald-700">
                        {c.remainingReservedTokens}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-neutral-100">
                    <div
                      className="h-full rounded-full bg-[#1F4E3D]"
                      style={{ width: `${progress}%` }}
                    />
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500">
                    <span>
                      {new Date(c.startsAt).toLocaleDateString('en-IN')} →{' '}
                      {new Date(c.endsAt).toLocaleDateString('en-IN')}
                    </span>
                    <span>
                      {c._count?.searchImpressions ?? 0} impressions • {c._count?.farmClicks ?? 0}{' '}
                      clicks
                    </span>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-neutral-100 pt-3">
                  <Link
                    href={`/farmer/promotions/${c.id}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
                  >
                    <ChartBarIcon size={14} weight="duotone" />
                    View Analytics
                  </Link>
                  {canCancel ? (
                    <button
                      type="button"
                      onClick={() => {
                        setCancelTarget(c);
                        setCancelReason('');
                      }}
                      className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                    >
                      Cancel Campaign
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {cancelTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start gap-2.5 text-amber-800">
              <WarningCircleIcon size={22} weight="duotone" className="shrink-0" />
              <div>
                <h3 className="text-base font-bold text-neutral-900">Cancel Promotion Campaign?</h3>
                <p className="mt-1 text-xs text-neutral-600">
                  Stopping <strong>{cancelTarget.farm.name}</strong> ({cancelTarget.promotionLevel.name}) immediately ends future sponsored delivery.
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-1.5 rounded-xl bg-emerald-50 p-3.5 text-xs text-emerald-950">
              <div className="flex justify-between">
                <span>Already consumed (non-refundable)</span>
                <strong>{cancelTarget.totalSpentTokens} tokens</strong>
              </div>
              <div className="flex justify-between text-sm font-bold text-emerald-800">
                <span>Returned to Available Wallet</span>
                <span>+{cancelTarget.remainingReservedTokens} tokens</span>
              </div>
            </div>

            <label className="mt-4 block text-xs font-medium text-neutral-700">
              Reason (optional)
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g., Seasonal pause"
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              />
            </label>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={cancelling}
                onClick={() => setCancelTarget(null)}
                className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700"
              >
                Keep Active
              </button>
              <button
                type="button"
                disabled={cancelling}
                onClick={() => void confirmCancel()}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {cancelling ? 'Cancelling...' : 'Confirm Cancel & Refund'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function FarmerPromotionsPage() {
  return (
    <FarmerShell>
      {({ accessToken }) => (accessToken ? <FarmerPromotionsInner accessToken={accessToken} /> : null)}
    </FarmerShell>
  );
}
