'use client';

import { LayerCard, Surface } from '@cloudflare/kumo';
import {
  ArrowLeftIcon,
  ChartBarIcon,
  CompassIcon,
  EyeIcon,
  PhoneIcon,
  ShareNetworkIcon,
  WhatsappLogoIcon,
} from '@phosphor-icons/react';
import { SupportedLocale } from '@ttps/shared';
import { useEffect, useState } from 'react';
import { FarmerShell } from '../../../components/FarmerShell';
import { AnimatedStatNumber } from '../../../components/FarmerMotion';
import {
  ConsoleAlert,
  ConsoleEmpty,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
} from '../../../components/KumoConsolePrimitives';
import { ApiErrorPayload, portalApiRequest } from '../../../lib/portal-api';

interface FarmerAnalyticsResponse {
  totals: {
    farm_profile_viewed: number;
    call_clicked: number;
    whatsapp_clicked: number;
    directions_clicked: number;
    share_clicked: number;
  };
  perFarm: Array<{
    farmId: string;
    farmName: string;
    farm_profile_viewed: number;
    call_clicked: number;
    whatsapp_clicked: number;
    directions_clicked: number;
    share_clicked: number;
  }>;
}

function FarmerAnalyticsInner({
  accessToken,
}: {
  locale: SupportedLocale;
  accessToken: string | null;
}) {
  const [analytics, setAnalytics] = useState<FarmerAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return portalApiRequest<FarmerAnalyticsResponse>('/farmer/farms/analytics', { accessToken });
      })
      .then((res) => {
        if (active) setAnalytics(res);
      })
      .catch((err) => {
        if (active) setErrorMsg((err as ApiErrorPayload).message || 'Unable to load visitor insights');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken]);

  if (!accessToken) return <ConsoleLoading label="Loading visitor insights..." />;

  const metrics = analytics
    ? [
        { label: 'Profile Views', value: analytics.totals.farm_profile_viewed ?? 0, Icon: EyeIcon },
        { label: 'Call Clicks', value: analytics.totals.call_clicked ?? 0, Icon: PhoneIcon },
        {
          label: 'WhatsApp Clicks',
          value: analytics.totals.whatsapp_clicked ?? 0,
          Icon: WhatsappLogoIcon,
        },
        {
          label: 'Directions Clicks',
          value: analytics.totals.directions_clicked ?? 0,
          Icon: CompassIcon,
        },
        { label: 'Shares', value: analytics.totals.share_clicked ?? 0, Icon: ShareNetworkIcon },
      ]
    : [];

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow="Discovery Insights"
        title="Visitor Views & Contact Intent"
        subtitle="See how often travelers view your published farms or click Call, WhatsApp, Directions, and Share."
        icon={<ChartBarIcon size={20} weight="duotone" />}
        actions={
          <ConsoleLinkButton href="/farmer" variant="secondary">
            <ArrowLeftIcon size={14} />
            <span>Back to Overview</span>
          </ConsoleLinkButton>
        }
      />

      <ConsoleAlert
        variant="info"
        description="Call, WhatsApp, and Directions counts record button clicks (contact intent) on your public listing — they do not confirm completed calls or farm visits."
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {loading && <ConsoleLoading label="Loading visitor metrics..." />}

      {analytics && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {metrics.map((m) => (
              <Surface
                key={m.label}
                className="rounded-xl border border-kumo-fill bg-kumo-base p-4"
              >
                <div className="flex items-center justify-between text-xs font-medium text-kumo-subtle">
                  <span>{m.label}</span>
                  <m.Icon size={15} weight="duotone" className="text-emerald-700" />
                </div>
                <p className="mt-2 text-2xl font-bold tabular-nums text-kumo-strong">
                  <AnimatedStatNumber value={m.value} />
                </p>
              </Surface>
            ))}
          </div>

          <LayerCard>
            <LayerCard.Secondary className="text-sm font-semibold text-kumo-strong">
              By Farm Breakdown ({analytics.perFarm.length})
            </LayerCard.Secondary>
            <LayerCard.Primary className="space-y-3">
              {analytics.perFarm.length === 0 ? (
                <ConsoleEmpty
                  icon={<ChartBarIcon size={28} className="text-kumo-subtle" />}
                  title="No Published Farm Views Yet"
                  description="Once your farm is published in a live district, visitor profile views and contact clicks will appear here."
                />
              ) : (
                <div className="space-y-2.5 text-xs">
                  {analytics.perFarm.map((row) => (
                    <div
                      key={row.farmId}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-kumo-fill bg-kumo-elevated p-3.5"
                    >
                      <div className="font-semibold text-kumo-strong">{row.farmName}</div>
                      <div className="flex flex-wrap items-center gap-4 tabular-nums text-kumo-default">
                        <span>Views: {row.farm_profile_viewed}</span>
                        <span>Call clicks: {row.call_clicked}</span>
                        <span>WhatsApp clicks: {row.whatsapp_clicked}</span>
                        <span>Directions: {row.directions_clicked}</span>
                        <span>Shares: {row.share_clicked}</span>
                      </div>
                      <ConsoleLinkButton href={`/farmer/farms/${row.farmId}`} variant="secondary">
                        Open Farm
                      </ConsoleLinkButton>
                    </div>
                  ))}
                </div>
              )}
            </LayerCard.Primary>
          </LayerCard>
        </>
      )}
    </div>
  );
}

export default function FarmerAnalyticsPage() {
  return (
    <FarmerShell>
      {({ locale, accessToken }) => (
        <FarmerAnalyticsInner locale={locale} accessToken={accessToken} />
      )}
    </FarmerShell>
  );
}
