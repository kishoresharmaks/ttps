'use client';

import { Badge, Button, Input } from '@cloudflare/kumo';
import { StarIcon } from '@phosphor-icons/react';
import { CursorPaginationMeta, SupportedLocale, getTranslations } from '@ttps/shared';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  CursorNavState,
  CursorPaginationBar,
  buildCursorQueryParams,
  resetCursorNav,
} from '../../../components/CursorPaginationBar';
import {
  ConsoleAlert,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
} from '../../../components/KumoConsolePrimitives';
import { OpsActorProfile, OpsShell } from '../../../components/OpsShell';
import { ApiErrorPayload, portalApiRequest } from '../../../lib/portal-api';

interface AdminReviewItem {
  id: string;
  rating: number;
  comment: string | null;
  moderationStatus: 'PUBLISHED' | 'HIDDEN';
  createdAt: string;
  farm: { id: string; name: string; slug: string };
  customer: { id: string; fullName: string | null; email: string | null };
  booking: { id: string; bookingCode: string };
}

function AdminReviewsInner({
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
  const [reviews, setReviews] = useState<AdminReviewItem[]>([]);
  const [pagination, setPagination] = useState<CursorPaginationMeta | null>(null);
  const [nav, setNav] = useState<CursorNavState>(() => resetCursorNav(25));
  const [moderationFilter, setModerationFilter] = useState<'' | 'PUBLISHED' | 'HIDDEN'>('');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || !actor?.mfaVerified) return;
    let active = true;
    const params = buildCursorQueryParams(nav, {
      moderationStatus: moderationFilter,
    });

    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return portalApiRequest<{ items: AdminReviewItem[]; pagination: CursorPaginationMeta }>(
          `/admin/reviews?${params.toString()}`,
          { accessToken }
        );
      })
      .then((res) => {
        if (!active) return;
        setReviews(res.items);
        setPagination(res.pagination);
      })
      .catch((err) => {
        if (active) setErrorMsg((err as ApiErrorPayload).message || 'Unable to load guest reviews');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [accessToken, actor?.mfaVerified, moderationFilter, nav, reloadTick]);

  async function handleModerateReview(reviewId: string, status: 'PUBLISHED' | 'HIDDEN') {
    if (!accessToken) return;
    if (reason.trim().length < 3) {
      setErrorMsg('Enter an audit reason (at least 3 characters) before updating review visibility.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/admin/reviews/${reviewId}/moderate`, {
        method: 'PATCH',
        accessToken,
        body: { status, reason: reason.trim() },
      });
      setStatusMsg(`Review visibility updated to ${status}.`);
      setReason('');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to update review visibility');
    } finally {
      setBusy(false);
    }
  }

  if (authLoading) return <ConsoleLoading label={t.common.loading} />;
  if (!accessToken || !actor || !actor.mfaVerified) {
    return (
      <ConsoleLinkButton href="/admin/login" variant="primary">
        {t.opsPortal.signInCta}
      </ConsoleLinkButton>
    );
  }

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={t.opsPortal.adminEyebrow}
        title="Verified Guest Reviews"
        subtitle="Review feedback submitted after completed farm visits and hide or restore reviews with an audit note."
        icon={<StarIcon size={20} weight="duotone" />}
        actions={
          <ConsoleLinkButton href="/admin/bookings" variant="secondary">
            View Bookings
          </ConsoleLinkButton>
        }
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

      <ConsoleSection title="Moderation Reason (Required)">
        <Input
          type="text"
          className="w-full"
          placeholder="Enter why you are hiding or restoring a guest review..."
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </ConsoleSection>

      <ConsoleSection
        title={`Guest Reviews (${pagination?.total ?? reviews.length})`}
        actions={
          <select
            aria-label="Filter reviews by visibility"
            value={moderationFilter}
            onChange={(e) => {
              setModerationFilter(e.target.value as '' | 'PUBLISHED' | 'HIDDEN');
              setNav((prev) => resetCursorNav(prev.limit));
            }}
            className="rounded-lg border border-kumo-fill bg-kumo-base px-2.5 py-1.5 text-xs text-kumo-default"
          >
            <option value="">All Reviews</option>
            <option value="PUBLISHED">Published Only</option>
            <option value="HIDDEN">Hidden Only</option>
          </select>
        }
      >
        {loading && <ConsoleLoading label={t.common.loading} />}

        {!loading && reviews.length === 0 ? (
          <p className="text-xs text-kumo-subtle">No verified booking reviews found for this filter.</p>
        ) : (
          <div className="space-y-3 text-xs">
            {reviews.map((rev) => (
              <div
                key={rev.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-kumo-fill bg-kumo-elevated p-3.5"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 font-semibold text-kumo-strong">
                    <span className="font-mono">{rev.booking.bookingCode}</span>
                    <span>·</span>
                    <Link href={`/admin/farms/${rev.farm.id}`} className="hover:underline">
                      {rev.farm.name}
                    </Link>
                    <Badge variant="blue">{rev.rating} / 5</Badge>
                    <Badge variant={rev.moderationStatus === 'PUBLISHED' ? 'green' : 'red'}>
                      {rev.moderationStatus}
                    </Badge>
                  </div>
                  <div className="text-kumo-subtle">
                    By {rev.customer.fullName || rev.customer.email || 'Guest'} ·{' '}
                    {new Date(rev.createdAt).toLocaleString()}
                  </div>
                  {rev.comment && <p className="text-kumo-default">{rev.comment}</p>}
                </div>

                {rev.moderationStatus === 'PUBLISHED' ? (
                  <Button
                    size="xs"
                    variant="secondary-destructive"
                    disabled={busy}
                    onClick={() => void handleModerateReview(rev.id, 'HIDDEN')}
                  >
                    Hide Review
                  </Button>
                ) : (
                  <Button
                    size="xs"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void handleModerateReview(rev.id, 'PUBLISHED')}
                  >
                    Restore Review
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}

        <CursorPaginationBar
          itemCount={reviews.length}
          pagination={pagination}
          nav={nav}
          loading={loading}
          itemLabel="reviews"
          onChange={setNav}
        />
      </ConsoleSection>
    </div>
  );
}

export default function AdminReviewsPage() {
  return (
    <OpsShell mode="admin">
      {({ locale, accessToken, actor, authLoading }) => (
        <AdminReviewsInner
          locale={locale}
          accessToken={accessToken}
          actor={actor}
          authLoading={authLoading}
        />
      )}
    </OpsShell>
  );
}
