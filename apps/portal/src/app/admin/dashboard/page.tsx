'use client';

import { Badge, LayerCard } from '@cloudflare/kumo';
import {
  CalendarCheckIcon,
  ChartBarIcon,
  CurrencyInrIcon,
  HeartbeatIcon,
  MapPinIcon,
  ShieldCheckIcon,
  UsersIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import {
  ConsoleAlert,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
} from '../../../components/KumoConsolePrimitives';
import { OpsActorProfile, OpsShell } from '../../../components/OpsShell';
import { ApiErrorPayload, portalApiRequest } from '../../../lib/portal-api';

interface AdminDashboardOverview {
  status: 'ok' | 'degraded';
  timestamp: string;
  services: { database: string; redis: string };
  users: { total: number; active: number; activeSessions: number };
  districts: { live: number; onboarding: number; closed: number };
  farms: {
    total: number;
    published: number;
    pendingReview: number;
    pausedOrSuspended: number;
    byStatus: Array<{ status: string; count: number }>;
  };
  bookings: {
    total: number;
    confirmed: number;
    pendingPayment: number;
    checkedIn: number;
    completed: number;
    cancelled: number;
  };
  finance: {
    capturedPaymentsCount: number;
    grossCollectedPaise: number;
    pendingRefunds: number;
    pendingPayouts: number;
  };
  queues: {
    pendingRevisions: number;
    pendingMedia: number;
    pendingDddpRequests: number;
    openTickets: number;
  };
}

function formatInr(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function MetricCard({
  label,
  value,
  sub,
  href,
}: {
  label: string;
  value: string | number;
  sub?: string;
  href?: string;
}) {
  const inner = (
    <LayerCard className="p-4 transition-colors hover:border-kumo-strong">
      <p className="text-xs font-medium text-kumo-subtle">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-kumo-default">{value}</p>
      {sub ? <p className="mt-1 text-xs text-kumo-subtle">{sub}</p> : null}
    </LayerCard>
  );
  if (href) {
    return (
      <a href={href} className="block focus:outline-none focus-visible:ring-2 focus-visible:ring-kumo-brand rounded-lg">
        {inner}
      </a>
    );
  }
  return inner;
}

function AdminDashboardInner({
  accessToken,
  actor,
  authLoading,
}: {
  accessToken: string | null;
  actor: OpsActorProfile | null;
  authLoading: boolean;
}) {
  const [data, setData] = useState<AdminDashboardOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const canView = Boolean(actor?.permissions.includes('audit.read'));

  useEffect(() => {
    if (!accessToken || !actor?.mfaVerified || !canView) return;
    let active = true;
    queueMicrotask(() => {
      if (active) { setLoading(true); setErrorMsg(null); }
    });
    portalApiRequest<AdminDashboardOverview>('/admin/dashboard/overview', {
      accessToken,
    })
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setErrorMsg((err as ApiErrorPayload).message || 'Unable to load dashboard metrics.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, actor?.mfaVerified, canView, reloadTick]);

  if (authLoading) return <ConsoleLoading label="Verifying admin session…" />;
  if (!accessToken || !actor || !actor.mfaVerified) {
    return <ConsoleLoading label="Redirecting to MFA sign-in…" />;
  }
  if (!canView) {
    return (
      <ConsoleAlert
        variant="error"
        title="Dashboard access restricted"
        description="Your Admin account requires audit.read permission to view platform overview metrics."
      />
    );
  }

  return (
    <div className="space-y-6">
      <ConsolePageHeader
        title="Admin Overview Dashboard"
        subtitle="Live operational metrics across users, farms, districts, bookings, revenue, and review queues."
        actions={
          <div className="flex flex-wrap gap-2">
            <ConsoleLinkButton href="/admin/analytics" variant="secondary">
              <ChartBarIcon size={14} /> Analytics
            </ConsoleLinkButton>
            <ConsoleLinkButton href="/admin/settings" variant="secondary">
              <ShieldCheckIcon size={14} /> Security &amp; MFA
            </ConsoleLinkButton>
            <button
              type="button"
              onClick={() => setReloadTick((n) => n + 1)}
              className="rounded-lg border border-kumo-fill bg-kumo-base px-3 py-1.5 text-xs font-medium text-kumo-default hover:bg-kumo-tint"
            >
              Refresh
            </button>
          </div>
        }
      />

      {errorMsg ? <ConsoleAlert variant="error" title="Error loading metrics" description={errorMsg} /> : null}
      {loading && !data ? <ConsoleLoading label="Loading live dashboard metrics…" /> : null}

      {data ? (
        <>
          <section className="flex flex-wrap items-center gap-3 text-xs text-kumo-subtle">
            <Badge variant={data.status === 'ok' ? 'primary' : 'destructive'}>
              <HeartbeatIcon size={12} /> System: {data.status.toUpperCase()}
            </Badge>
            <span>DB: {data.services.database}</span>
            <span>Redis: {data.services.redis}</span>
            <span>Updated: {new Date(data.timestamp).toLocaleTimeString()}</span>
          </section>

          <ConsoleSection title="Core Platform Metrics" description="Real-time database counts.">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <MetricCard
                label="Published Farms"
                value={data.farms.published}
                sub={`${data.farms.total} total · ${data.farms.pendingReview} pending review`}
                href="/admin"
              />
              <MetricCard
                label="Active Users"
                value={data.users.active}
                sub={`${data.users.total} total · ${data.users.activeSessions} live sessions`}
                href="/admin/users"
              />
              <MetricCard
                label="Live Districts"
                value={data.districts.live}
                sub={`${data.districts.onboarding} onboarding · ${data.districts.closed} closed`}
                href="/admin/districts"
              />
              <MetricCard
                label="Gross Collected"
                value={formatInr(data.finance.grossCollectedPaise)}
                sub={`${data.finance.capturedPaymentsCount} captured payments`}
                href="/admin/revenue"
              />
            </div>
          </ConsoleSection>

          <ConsoleSection title="Bookings & Finance" description="Visit lifecycle and pending settlement items.">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <MetricCard
                label="Confirmed Bookings"
                value={data.bookings.confirmed}
                sub={`${data.bookings.total} total · ${data.bookings.checkedIn} checked-in`}
                href="/admin/bookings"
              />
              <MetricCard
                label="Completed Visits"
                value={data.bookings.completed}
                sub={`${data.bookings.pendingPayment} awaiting payment · ${data.bookings.cancelled} cancelled`}
                href="/admin/bookings"
              />
              <MetricCard
                label="Pending Refunds"
                value={data.finance.pendingRefunds}
                sub="Requested or approved"
                href="/admin/finance"
              />
              <MetricCard
                label="Pending Payouts"
                value={data.finance.pendingPayouts}
                sub="Pending, approved, or held"
                href="/admin/finance"
              />
            </div>
          </ConsoleSection>

          <ConsoleSection title="Action Queues" description="Items requiring staff or admin review.">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <MetricCard
                label="Farm Edit Requests"
                value={data.queues.pendingRevisions}
                href="/admin/revisions"
              />
              <MetricCard
                label="Pending Media Moderation"
                value={data.queues.pendingMedia}
                href="/admin"
              />
              <MetricCard
                label="DDDP Support Requests"
                value={data.queues.pendingDddpRequests}
                href="/admin/dddp"
              />
              <MetricCard
                label="Open Tickets & Appeals"
                value={data.queues.openTickets}
                href="/admin/tickets"
              />
            </div>
          </ConsoleSection>

          <ConsoleSection title="Quick Navigation" description="Jump directly to portal operations.">
            <div className="flex flex-wrap gap-2">
              <ConsoleLinkButton href="/admin" variant="secondary">
                <MapPinIcon size={14} /> Review Queue
              </ConsoleLinkButton>
              <ConsoleLinkButton href="/admin/bookings" variant="secondary">
                <CalendarCheckIcon size={14} /> Bookings
              </ConsoleLinkButton>
              <ConsoleLinkButton href="/admin/users" variant="secondary">
                <UsersIcon size={14} /> Users &amp; Invites
              </ConsoleLinkButton>
              <ConsoleLinkButton href="/admin/finance" variant="secondary">
                <CurrencyInrIcon size={14} /> Finance Ops
              </ConsoleLinkButton>
              <ConsoleLinkButton href="/admin/tickets" variant="secondary">
                <WarningCircleIcon size={14} /> Tickets
              </ConsoleLinkButton>
              <ConsoleLinkButton href="/admin/health" variant="secondary">
                <HeartbeatIcon size={14} /> System Health
              </ConsoleLinkButton>
            </div>
          </ConsoleSection>
        </>
      ) : null}
    </div>
  );
}

export default function AdminDashboardPage() {
  return (
    <OpsShell mode="admin">
      {({ accessToken, actor, authLoading }) => (
        <AdminDashboardInner
          accessToken={accessToken}
          actor={actor}
          authLoading={authLoading}
        />
      )}
    </OpsShell>
  );
}
