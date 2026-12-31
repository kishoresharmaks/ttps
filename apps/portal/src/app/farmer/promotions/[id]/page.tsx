'use client';

import { ArrowLeftIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { FarmerShell } from '../../../../components/FarmerShell';
import {
  ConsoleAlert,
  ConsoleLoading,
  ConsolePageHeader,
} from '../../../../components/KumoConsolePrimitives';
import { portalApiRequest } from '../../../../lib/portal-api';

interface CampaignAnalyticsPayload {
  campaign: {
    id: string;
    status: string;
    durationDays: number;
    dailyTokenRate: number;
    totalReservedTokens: number;
    totalSpentTokens: number;
    remainingReservedTokens: number;
    startsAt: string;
    endsAt: string;
    cancelledAt: string | null;
    cancelReason: string | null;
    farm: { id: string; name: string; slug: string };
    promotionLevel: { id: string; name: string; code: string };
    targetDistrict: { id: string; nameEn: string };
    spends: Array<{
      id: string;
      periodIndex: number;
      periodStart: string;
      periodEnd: string;
      tokenAmount: number;
      status: string;
      processedAt: string;
    }>;
  };
  metrics: {
    impressions: number;
    clicks: number;
    ctrPercent: number;
    enquiries: number;
    confirmedBookings: number;
    tokensSpent: number;
    tokensRemainingReserved: number;
  };
}

function CampaignAnalyticsInner({
  accessToken,
  campaignId,
}: {
  accessToken: string;
  campaignId: string;
}) {
  const [data, setData] = useState<CampaignAnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await portalApiRequest<CampaignAnalyticsPayload>(
        `/farmer/promotions/campaigns/${campaignId}`,
        { accessToken }
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load campaign analytics');
    } finally {
      setLoading(false);
    }
  }, [accessToken, campaignId]);

  useEffect(() => {
    queueMicrotask(() => { void load(); });
  }, [load]);

  return (
    <div className="space-y-6 pb-12">
      <Link
        href="/farmer/promotions"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 hover:text-neutral-900"
      >
        <ArrowLeftIcon size={14} />
        Back to Farm Promotions
      </Link>

      {error ? <ConsoleAlert variant="error" description={error} /> : null}

      {loading || !data ? (
        loading ? (
          <ConsoleLoading label="Loading campaign analytics..." />
        ) : null
      ) : (
        <>
          <ConsolePageHeader
            title={`${data.campaign.farm.name} — ${data.campaign.promotionLevel.name}`}
            subtitle={`Target district: ${data.campaign.targetDistrict.nameEn} • Status: ${data.campaign.status} • ${new Date(data.campaign.startsAt).toLocaleDateString('en-IN')} to ${new Date(data.campaign.endsAt).toLocaleDateString('en-IN')}`}
          />

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-neutral-200 bg-white p-4">
              <div className="text-xs font-medium text-neutral-500">Sponsored Impressions</div>
              <div className="mt-1 text-2xl font-bold text-neutral-900">
                {data.metrics.impressions.toLocaleString('en-IN')}
              </div>
              <div className="text-[11px] text-neutral-500">Deduplicated &amp; bot-filtered</div>
            </div>
            <div className="rounded-xl border border-neutral-200 bg-white p-4">
              <div className="text-xs font-medium text-neutral-500">Sponsored Clicks</div>
              <div className="mt-1 text-2xl font-bold text-neutral-900">
                {data.metrics.clicks.toLocaleString('en-IN')}
              </div>
              <div className="text-[11px] text-neutral-500">CTR: {data.metrics.ctrPercent}%</div>
            </div>
            <div className="rounded-xl border border-neutral-200 bg-white p-4">
              <div className="text-xs font-medium text-neutral-500">Contact Enquiries</div>
              <div className="mt-1 text-2xl font-bold text-neutral-900">
                {data.metrics.enquiries.toLocaleString('en-IN')}
              </div>
              <div className="text-[11px] text-neutral-500">
                Confirmed bookings: {data.metrics.confirmedBookings}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
              <div className="text-xs font-medium text-emerald-800">Tokens Consumed</div>
              <div className="mt-1 text-2xl font-bold text-emerald-950">
                {data.metrics.tokensSpent.toLocaleString('en-IN')}
              </div>
              <div className="text-[11px] text-emerald-700">
                Remaining reserved: {data.metrics.tokensRemainingReserved.toLocaleString('en-IN')}
              </div>
            </div>
          </div>

          <section className="rounded-xl border border-neutral-200 bg-white p-5">
            <h2 className="text-base font-semibold text-neutral-900">Daily Settlement History</h2>
            <p className="text-xs text-neutral-500">
              Each 24-hour campaign period settles once at {data.campaign.dailyTokenRate} tokens/day. No per-click or impression fees apply.
            </p>
            {data.campaign.spends.length === 0 ? (
              <p className="mt-4 text-sm text-neutral-500">
                No periods settled yet (scheduled campaign starts automatically).
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[540px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-neutral-200 text-xs uppercase text-neutral-500">
                      <th className="py-2 pr-3 font-medium">Day</th>
                      <th className="py-2 pr-3 font-medium">Delivery Window</th>
                      <th className="py-2 pr-3 font-medium">Status</th>
                      <th className="py-2 text-right font-medium">Tokens Settled</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {data.campaign.spends.map((s) => (
                      <tr key={s.id}>
                        <td className="py-2.5 pr-3 font-medium text-neutral-900">Day {s.periodIndex}</td>
                        <td className="py-2.5 pr-3 text-xs text-neutral-600">
                          {new Date(s.periodStart).toLocaleString('en-IN')} →{' '}
                          {new Date(s.periodEnd).toLocaleString('en-IN')}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">
                            {s.status}
                          </span>
                        </td>
                        <td className="py-2.5 text-right font-semibold text-neutral-900">
                          {s.tokenAmount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default function FarmerCampaignDetailPage() {
  const params = useParams<{ id: string }>();
  return (
    <FarmerShell>
      {({ accessToken }) =>
        accessToken && params?.id ? (
          <CampaignAnalyticsInner accessToken={accessToken} campaignId={params.id} />
        ) : null
      }
    </FarmerShell>
  );
}
