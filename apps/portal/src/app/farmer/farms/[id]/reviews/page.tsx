'use client';

import {
  ChatTextIcon,
  EyeIcon,
  EyeSlashIcon,
  StarIcon,
} from '@phosphor-icons/react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { FarmerShell } from '../../../../../components/FarmerShell';
import { portalApiRequest } from '../../../../../lib/portal-api';

interface FarmReviewRow {
  id: string;
  rating: number;
  comment: string | null;
  hostReply: string | null;
  hostRepliedAt: string | null;
  moderationStatus: 'PUBLISHED' | 'HIDDEN';
  createdAt: string;
  customerName: string;
  bookingCode: string;
  visitDate: string | null;
}

interface FarmReviewsResponse {
  farm: { id: string; name: string };
  summary: {
    averageRating: number | null;
    totalReviews: number;
    publishedCount: number;
    hiddenCount: number;
    breakdown: Record<number, number>;
  };
  items: FarmReviewRow[];
}

function FarmerReviewsInner({
  accessToken,
  farmId,
}: {
  accessToken: string;
  farmId: string;
}) {
  const [data, setData] = useState<FarmReviewsResponse | null>(null);
  const [filter, setFilter] = useState<'ALL' | 'PUBLISHED' | 'HIDDEN'>('ALL');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [openReplyId, setOpenReplyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const loadReviews = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await portalApiRequest<FarmReviewsResponse>(
        `/farmer/farms/${farmId}/reviews`,
        { accessToken }
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load reviews');
    } finally {
      setLoading(false);
    }
  }, [accessToken, farmId]);

  useEffect(() => {
    queueMicrotask(() => { void loadReviews(); });
  }, [loadReviews]);

  const handleToggleVisibility = async (review: FarmReviewRow) => {
    setBusyId(review.id);
    setError(null);
    setMessage(null);
    try {
      const nextStatus = review.moderationStatus === 'PUBLISHED' ? 'HIDDEN' : 'PUBLISHED';
      await portalApiRequest(`/farmer/farms/${farmId}/reviews/${review.id}/moderation`, {
        method: 'PATCH',
        accessToken,
        body: { moderationStatus: nextStatus },
      });
      setMessage(`Review marked ${nextStatus === 'HIDDEN' ? 'hidden' : 'published'}.`);
      await loadReviews();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update review visibility');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveReply = async (reviewId: string) => {
    const reply = (replyDrafts[reviewId] ?? '').trim();
    if (reply.length < 2) return;
    setBusyId(reviewId);
    setError(null);
    setMessage(null);
    try {
      await portalApiRequest(`/farmer/farms/${farmId}/reviews/${reviewId}/reply`, {
        method: 'POST',
        accessToken,
        body: { reply },
      });
      setOpenReplyId(null);
      setMessage('Host reply saved.');
      await loadReviews();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post host reply');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <div className="p-6 text-sm text-neutral-500">Loading reviews...</div>;
  if (!data) return <div className="p-6 text-sm text-red-600">{error || 'Unable to load reviews'}</div>;

  const { summary, items } = data;
  const filtered =
    filter === 'ALL' ? items : items.filter((r) => r.moderationStatus === filter);

  return (
    <div className="space-y-6 pb-12">
      <div>
        <Link href={`/farmer/farms/${farmId}`} className="text-xs font-medium text-neutral-500 hover:underline">
          ← Back to Farm
        </Link>
        <h1 className="mt-1 text-2xl font-bold text-neutral-900">
          {data.farm.name} — Reviews &amp; Ratings
        </h1>
        <p className="mt-1 text-sm text-neutral-600">
          Respond to verified guest reviews and control visibility on your public farm page. All actions are logged for platform audit transparency.
        </p>
      </div>

      {error ? <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div> : null}
      {message ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</div> : null}

      {/* Summary & 5-1 Star Breakdown */}
      <div className="grid gap-4 md:grid-cols-3 rounded-xl border border-neutral-200 bg-white p-5">
        <div className="flex flex-col justify-center">
          <div className="text-4xl font-bold text-neutral-900 tabular-nums">
            {summary.averageRating !== null ? summary.averageRating.toFixed(1) : '—'}
          </div>
          <div className="mt-1 flex items-center gap-1 text-amber-500">
            {[1, 2, 3, 4, 5].map((s) => (
              <StarIcon
                key={s}
                size={16}
                weight={summary.averageRating !== null && s <= Math.round(summary.averageRating) ? 'fill' : 'regular'}
              />
            ))}
          </div>
          <div className="mt-1 text-xs text-neutral-500">
            {summary.publishedCount} published · {summary.hiddenCount} hidden
          </div>
        </div>

        <div className="md:col-span-2 space-y-1.5">
          {[5, 4, 3, 2, 1].map((star) => {
            const count = summary.breakdown[star] ?? 0;
            const pct =
              summary.publishedCount > 0
                ? Math.round((count / summary.publishedCount) * 100)
                : 0;
            return (
              <div key={star} className="flex items-center gap-2 text-xs">
                <span className="w-8 font-medium text-neutral-700">{star}★</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-neutral-100">
                  <div
                    className="h-full rounded-full bg-amber-400 transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="w-8 text-right text-neutral-500 tabular-nums">{count}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {([
          ['ALL', `All (${summary.totalReviews})`],
          ['PUBLISHED', `Published (${summary.publishedCount})`],
          ['HIDDEN', `Hidden (${summary.hiddenCount})`],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
              filter === key
                ? 'border-neutral-900 bg-neutral-900 text-white'
                : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Reviews List */}
      <div className="space-y-4">
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-500">
            No reviews found for this filter yet.
          </div>
        ) : (
          filtered.map((r) => (
            <div key={r.id} className="rounded-xl border border-neutral-200 bg-white p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-neutral-900 text-sm">{r.customerName}</span>
                    <span className="text-amber-500 text-xs font-bold">{'★'.repeat(r.rating)}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        r.moderationStatus === 'PUBLISHED'
                          ? 'bg-emerald-50 text-emerald-800'
                          : 'bg-neutral-100 text-neutral-600'
                      }`}
                    >
                      {r.moderationStatus}
                    </span>
                  </div>
                  <div className="text-xs text-neutral-500">
                    Booking {r.bookingCode} · {new Date(r.createdAt).toLocaleDateString('en-IN')}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => {
                      setOpenReplyId(openReplyId === r.id ? null : r.id);
                      setReplyDrafts((prev) => ({ ...prev, [r.id]: prev[r.id] ?? r.hostReply ?? '' }));
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-50"
                  >
                    <ChatTextIcon size={14} /> {r.hostReply ? 'Edit Reply' : 'Reply'}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => void handleToggleVisibility(r)}
                    className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-50"
                  >
                    {r.moderationStatus === 'PUBLISHED' ? (
                      <>
                        <EyeSlashIcon size={14} /> Hide
                      </>
                    ) : (
                      <>
                        <EyeIcon size={14} /> Unhide
                      </>
                    )}
                  </button>
                </div>
              </div>

              {r.comment ? <p className="text-sm text-neutral-800 leading-relaxed">{r.comment}</p> : null}

              {r.hostReply && openReplyId !== r.id ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950">
                  <div className="font-semibold mb-0.5">Your Official Host Reply</div>
                  <div>{r.hostReply}</div>
                </div>
              ) : null}

              {openReplyId === r.id ? (
                <div className="space-y-2 border-t border-neutral-100 pt-3">
                  <textarea
                    rows={3}
                    value={replyDrafts[r.id] ?? ''}
                    onChange={(e) =>
                      setReplyDrafts((prev) => ({ ...prev, [r.id]: e.target.value }))
                    }
                    placeholder="Write a warm, helpful reply to your guest..."
                    className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setOpenReplyId(null)}
                      className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-semibold"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => void handleSaveReply(r.id)}
                      className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800"
                    >
                      Post Reply
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default function FarmerFarmReviewsPage() {
  const params = useParams<{ id: string }>();
  const farmId = params?.id ?? '';

  return (
    <FarmerShell>
      {({ accessToken }) =>
        accessToken && farmId ? (
          <FarmerReviewsInner accessToken={accessToken} farmId={farmId} />
        ) : null
      }
    </FarmerShell>
  );
}
