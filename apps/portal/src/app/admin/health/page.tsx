'use client';

import { Badge, Button, LayerCard } from '@cloudflare/kumo';
import { DatabaseIcon, HeartbeatIcon, QueueIcon, WifiHighIcon } from '@phosphor-icons/react';
import { SupportedLocale, getTranslations } from '@ttps/shared';
import { useCallback, useEffect, useState } from 'react';
import {
  ConsoleAlert,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
} from '../../../components/KumoConsolePrimitives';
import { OpsActorProfile, OpsShell } from '../../../components/OpsShell';
import { ApiErrorPayload, portalApiRequest } from '../../../lib/portal-api';

interface SystemHealthResponse {
  status: 'ok' | 'degraded';
  phase: number;
  uptimeSeconds: number;
  timestamp: string;
  services: { database: 'up' | 'down' | 'not_configured'; redis: 'up' | 'down' | 'not_configured' };
  metrics: {
    totalUsers: number;
    activeSessions: number;
    farmsPendingReview: number;
    pendingRevisions: number;
    pendingMedia: number;
    pendingDddpRequests: number;
    pendingRefunds: number;
    pendingPayouts: number;
  };
}

function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return [days ? `${days}d` : '', hours ? `${hours}h` : '', `${minutes}m`].filter(Boolean).join(' ');
}

function AdminHealthInner({
  locale,
  accessToken,
  actor,
  authLoading,
}: {
  locale: SupportedLocale;
  accessToken: string | null;
  actor: OpsActorProfile | null;
  authLoading: boolean;
}) {
  const t = getTranslations(locale);
  const [health, setHealth] = useState<SystemHealthResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      setHealth(await portalApiRequest<SystemHealthResponse>('/admin/system-health', { accessToken }));
    } catch (err) {
      setError((err as ApiErrorPayload).message || 'Unable to load platform health.');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (actor?.mfaVerified && actor.permissions.includes('audit.read')) {
      void Promise.resolve().then(() => load());
    }
  }, [actor?.mfaVerified, actor?.permissions, load]);

  if (authLoading) return <ConsoleLoading label={t.common.loading} />;
  if (!accessToken || !actor || !actor.mfaVerified) return <ConsoleLinkButton href="/admin/login" variant="primary">{t.opsPortal.signInCta}</ConsoleLinkButton>;
  if (!actor.permissions.includes('audit.read')) return <ConsoleAlert variant="error" title="System health access required" description="Your Admin account does not have permission to view system health." />;

  return <div className="space-y-5">
    <ConsolePageHeader eyebrow={t.opsPortal.adminEyebrow} title="System Health" subtitle="Current service readiness and operational queues. This is a live snapshot, not a historical report." icon={<HeartbeatIcon size={20} weight="duotone" />} actions={<><ConsoleLinkButton href="/admin/analytics" variant="secondary">Analytics</ConsoleLinkButton><Button type="button" variant="secondary" loading={loading} onClick={() => void load()}>Refresh</Button></>} />
    {error && <ConsoleAlert variant="error" description={error} />}
    {health && <>
      <ConsoleSection title="Platform status" description={`Phase ${health.phase} · API uptime ${formatUptime(health.uptimeSeconds)} · checked ${new Date(health.timestamp).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`}>
        <div className="grid gap-3 sm:grid-cols-3">
          <LayerCard className="flex items-center justify-between gap-3 p-4"><span className="flex items-center gap-2 text-sm font-medium"><HeartbeatIcon size={18} />Overall</span><Badge variant={health.status === 'ok' ? 'green' : 'orange'}>{health.status === 'ok' ? 'Healthy' : 'Degraded'}</Badge></LayerCard>
          <LayerCard className="flex items-center justify-between gap-3 p-4"><span className="flex items-center gap-2 text-sm font-medium"><DatabaseIcon size={18} />Database</span><Badge variant={health.services.database === 'up' ? 'green' : health.services.database === 'not_configured' ? 'neutral' : 'orange'}>{health.services.database.replaceAll('_', ' ')}</Badge></LayerCard>
          <LayerCard className="flex items-center justify-between gap-3 p-4"><span className="flex items-center gap-2 text-sm font-medium"><WifiHighIcon size={18} />Redis</span><Badge variant={health.services.redis === 'up' ? 'green' : health.services.redis === 'not_configured' ? 'neutral' : 'orange'}>{health.services.redis.replaceAll('_', ' ')}</Badge></LayerCard>
        </div>
      </ConsoleSection>
      <ConsoleSection title="Current governance queues" description="Items awaiting staff or Admin attention. Counts update when you refresh this page.">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[
            ['Farms pending review', health.metrics.farmsPendingReview],
            ['Pending farm revisions', health.metrics.pendingRevisions],
            ['Farm media awaiting review', health.metrics.pendingMedia],
            ['DDDP support requests', health.metrics.pendingDddpRequests],
            ['Refunds pending action', health.metrics.pendingRefunds],
            ['Partner payouts pending', health.metrics.pendingPayouts],
            ['Active platform users', health.metrics.totalUsers],
            ['Active sessions', health.metrics.activeSessions],
          ].map(([label, value]) => <LayerCard key={label} className="flex items-center justify-between gap-3 p-4"><span className="text-sm text-kumo-subtle">{label}</span><span className="flex items-center gap-2 text-lg font-semibold tabular-nums"><QueueIcon size={17} className="text-kumo-subtle" />{Number(value).toLocaleString()}</span></LayerCard>)}
        </div>
      </ConsoleSection>
    </>}
    {loading && !health && <ConsoleLoading label="Checking service readiness…" />}
  </div>;
}

export default function AdminHealthPage() {
  return <OpsShell mode="admin">{({ locale, accessToken, actor, authLoading }) => <AdminHealthInner locale={locale} accessToken={accessToken} actor={actor} authLoading={authLoading} />}</OpsShell>;
}
