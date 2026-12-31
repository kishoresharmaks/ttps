'use client';

import {
  CheckCircleIcon,
  EnvelopeSimpleIcon,
  EyeIcon,
  MapPinIcon,
  PhoneIcon,
  WhatsappLogoIcon,
} from '@phosphor-icons/react';
import { useCallback, useEffect, useState } from 'react';
import { FarmerShell } from '../../../components/FarmerShell';
import { portalApiRequest } from '../../../lib/portal-api';

interface NotificationMetadata {
  action?: 'profile_viewed' | 'call_clicked' | 'whatsapp_clicked';
  platform?: 'web' | 'mobile';
  isLoggedIn?: boolean;
  visitorName?: string;
  visitorPhone?: string | null;
  visitorEmail?: string | null;
  visitorLocation?: string;
  farmId?: string;
  farmName?: string;
}

interface NotificationRow {
  id: string;
  eventType: string;
  title: string;
  body: string;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
  metadata: NotificationMetadata | null;
}

const FILTER_TABS = [
  { key: 'ALL', label: 'All' },
  { key: 'UNREAD', label: 'Unread' },
  { key: 'FARM_CALL_LEAD', label: 'Call Inquiries' },
  { key: 'FARM_WHATSAPP_LEAD', label: 'WhatsApp Leads' },
  { key: 'FARM_PROFILE_VIEWED', label: 'Profile Views' },
] as const;

function FarmerNotificationsInner({ accessToken }: { accessToken: string }) {
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [filter, setFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await portalApiRequest<{ unreadCount: number; items: NotificationRow[] }>(
        '/notifications',
        { accessToken }
      );
      setItems(res.items ?? []);
      setUnreadCount(res.unreadCount ?? 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load notifications');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    queueMicrotask(() => { void loadNotifications(); });
  }, [loadNotifications]);

  async function markRead(id: string) {
    try {
      await portalApiRequest(`/notifications/${id}/read`, {
        method: 'POST',
        accessToken,
      });
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore
    }
  }

  async function markAllRead() {
    setBusy(true);
    try {
      await portalApiRequest('/notifications/read-all', { method: 'POST', accessToken });
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } finally {
      setBusy(false);
    }
  }

  const filtered = items.filter((n) => {
    if (filter === 'ALL') return true;
    if (filter === 'UNREAD') return !n.isRead;
    return n.eventType === filter;
  });

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900">
            Visitor &amp; Lead Notifications
          </h1>
          <p className="mt-1 text-sm text-neutral-600">
            See every registered customer who visited your farm and every guest Call or WhatsApp inquiry with their contact details.
          </p>
        </div>
        {unreadCount > 0 ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void markAllRead()}
            className="inline-flex items-center gap-1.5 rounded-full border border-neutral-300 bg-white px-4 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 disabled:opacity-50"
          >
            <CheckCircleIcon size={15} weight="bold" /> Mark all read ({unreadCount})
          </button>
        ) : null}
      </div>

      {/* Filter pills */}
      <div className="flex flex-wrap gap-2">
        {FILTER_TABS.map((tab) => {
          const active = filter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? 'border-neutral-900 bg-neutral-900 text-white'
                  : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50'
              }`}
            >
              {tab.label}
              {tab.key === 'UNREAD' && unreadCount > 0 ? ` (${unreadCount})` : ''}
            </button>
          );
        })}
      </div>

      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="rounded-xl border border-neutral-200 bg-white p-10 text-center text-sm text-neutral-500">
          Loading visitor notifications...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-neutral-200 bg-white p-10 text-center text-sm text-neutral-500">
          No notifications match this filter yet.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const meta = item.metadata ?? {};
            const phoneDigits = meta.visitorPhone?.replace(/[^0-9]/g, '') ?? '';
            const isCall = item.eventType === 'FARM_CALL_LEAD';
            const isWhatsapp = item.eventType === 'FARM_WHATSAPP_LEAD';
            const isView = item.eventType === 'FARM_PROFILE_VIEWED';

            const iconBg = isCall
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : isWhatsapp
                ? 'bg-orange-50 text-orange-700 border-orange-200'
                : 'bg-sky-50 text-sky-700 border-sky-200';

            return (
              <div
                key={item.id}
                className={`rounded-2xl border p-4 sm:p-5 transition-colors ${
                  item.isRead
                    ? 'border-neutral-200 bg-white'
                    : 'border-emerald-300 bg-emerald-50/30 shadow-xs'
                }`}
              >
                <div className="flex flex-wrap items-start gap-3.5">
                  <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${iconBg}`}>
                    {isCall ? (
                      <PhoneIcon size={18} weight="fill" />
                    ) : isWhatsapp ? (
                      <WhatsappLogoIcon size={20} weight="fill" />
                    ) : isView ? (
                      <EyeIcon size={18} weight="fill" />
                    ) : (
                      <CheckCircleIcon size={18} weight="fill" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-neutral-900">{item.title}</h3>
                        {meta.isLoggedIn !== undefined ? (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                              meta.isLoggedIn
                                ? 'bg-emerald-100 text-emerald-900'
                                : 'bg-amber-100 text-amber-900'
                            }`}
                          >
                            {meta.isLoggedIn ? 'Verified Member' : 'Guest Lead'}
                          </span>
                        ) : null}
                        {meta.platform ? (
                          <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-neutral-600">
                            {meta.platform}
                          </span>
                        ) : null}
                      </div>
                      <span className="text-xs text-neutral-400">
                        {new Date(item.createdAt).toLocaleString('en-IN', {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}
                      </span>
                    </div>

                    <p className="text-sm text-neutral-700 leading-relaxed">{item.body}</p>

                    {(meta.visitorName || meta.visitorLocation || meta.visitorPhone || meta.visitorEmail) ? (
                      <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-neutral-600">
                        {meta.visitorLocation ? (
                          <span className="inline-flex items-center gap-1">
                            <MapPinIcon size={13} className="text-emerald-700" />
                            {meta.visitorLocation}
                          </span>
                        ) : null}
                        {meta.visitorEmail ? (
                          <span className="inline-flex items-center gap-1">
                            <EnvelopeSimpleIcon size={13} className="text-neutral-500" />
                            {meta.visitorEmail}
                          </span>
                        ) : null}
                      </div>
                    ) : null}

                    <div className="flex flex-wrap items-center gap-2 pt-2">
                      {meta.visitorPhone ? (
                        <a
                          href={`tel:${meta.visitorPhone}`}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#244B35] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1b3827]"
                        >
                          <PhoneIcon size={13} weight="fill" /> Call {meta.visitorPhone}
                        </a>
                      ) : null}
                      {phoneDigits ? (
                        <a
                          href={`https://wa.me/${phoneDigits.length === 10 ? `91${phoneDigits}` : phoneDigits}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#e0740f] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#c8640a]"
                        >
                          <WhatsappLogoIcon size={14} weight="fill" /> WhatsApp Back
                        </a>
                      ) : null}
                      {!item.isRead ? (
                        <button
                          type="button"
                          onClick={() => void markRead(item.id)}
                          className="rounded-full border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
                        >
                          Mark read
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function FarmerNotificationsPage() {
  return (
    <FarmerShell>
      {({ accessToken }) =>
        accessToken ? <FarmerNotificationsInner accessToken={accessToken} /> : null
      }
    </FarmerShell>
  );
}
