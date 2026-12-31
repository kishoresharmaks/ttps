'use client';

import { BellIcon, BellRingingIcon, CheckIcon } from '@phosphor-icons/react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { portalApiRequest, readPortalTokens } from '../lib/portal-api';

interface PortalNotificationItem {
  id: string;
  eventType: string;
  title: string;
  body: string;
  isRead: boolean;
  actionUrl: string | null;
  createdAt: string;
}

const POLL_INTERVAL_MS = 30_000;
const DESKTOP_OPT_IN_KEY = 'ttps.portal.desktopNotifications';
const ICON_URL = '/favicon.svg';

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

async function showBrowserNotification(
  title: string,
  body: string,
  actionUrl?: string | null,
  onFallbackClick?: () => void
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const options: NotificationOptions = {
    body,
    icon: ICON_URL,
    badge: ICON_URL,
    data: { url: actionUrl || '/' },
  };

  // Mobile browsers (Android Chrome) REQUIRE ServiceWorkerRegistration.showNotification()
  if ('serviceWorker' in navigator) {
    try {
      const reg =
        (await navigator.serviceWorker.getRegistration('/')) ??
        (await navigator.serviceWorker.register('/sw.js'));
      const ready = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<ServiceWorkerRegistration>((resolve) => setTimeout(() => resolve(reg), 2000)),
      ]);
      if (ready && typeof ready.showNotification === 'function') {
        await ready.showNotification(title, options);
        return true;
      }
    } catch {
      // fall through to desktop Notification constructor
    }
  }

  try {
    const notif = new Notification(title, options);
    if (onFallbackClick) {
      notif.onclick = () => {
        window.focus();
        onFallbackClick();
      };
    }
    return true;
  } catch {
    return false;
  }
}

export function PortalNotificationBell() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<PortalNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [desktopEnabled, setDesktopEnabled] = useState(false);
  const [desktopSupported, setDesktopSupported] = useState(false);
  const [testFeedback, setTestFeedback] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const seenIdsRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active || typeof window === 'undefined') return;
      const supported = 'Notification' in window;
      setDesktopSupported(supported);
      if (supported) {
        const saved = window.localStorage.getItem(DESKTOP_OPT_IN_KEY) === '1';
        setDesktopEnabled(saved && Notification.permission === 'granted');
        if ('serviceWorker' in navigator) {
          navigator.serviceWorker.register('/sw.js').catch(() => {});
        }
      }
    });
    return () => { active = false; };
  }, []);

  const fetchNotifications = useCallback(async () => {
    const tokens = readPortalTokens();
    if (!tokens?.accessToken) return;
    try {
      const res = await portalApiRequest<{
        unreadCount: number;
        items: PortalNotificationItem[];
      }>('/notifications', { accessToken: tokens.accessToken });
      const nextItems = Array.isArray(res.items) ? res.items : [];
      setUnreadCount(res.unreadCount ?? 0);
      setItems(nextItems);

      if (seenIdsRef.current === null) {
        seenIdsRef.current = new Set(nextItems.map((n) => n.id));
      } else {
        const freshUnread = nextItems.filter(
          (n) => !n.isRead && !seenIdsRef.current!.has(n.id)
        );
        for (const n of nextItems) seenIdsRef.current.add(n.id);
        if (
          freshUnread.length > 0 &&
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted' &&
          window.localStorage.getItem(DESKTOP_OPT_IN_KEY) === '1'
        ) {
          const latest = freshUnread[0]!;
          void showBrowserNotification(latest.title, latest.body, latest.actionUrl, () => {
            if (latest.actionUrl) router.push(latest.actionUrl);
          });
        }
      }
    } catch {
      // silent background poll failure
    }
  }, [router]);

  useEffect(() => {
    queueMicrotask(() => { void fetchNotifications(); });
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchNotifications();
      }
    }, POLL_INTERVAL_MS);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void fetchNotifications();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [fetchNotifications]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  async function sendTestAlert() {
    setTestFeedback(null);
    const shown = await showBrowserNotification(
      'TTPS Portal — Test Alert',
      'Browser notifications are working on this device!',
      window.location.pathname
    );
    setTestFeedback(shown ? 'Test notification sent!' : 'Blocked by browser settings.');
  }

  async function toggleDesktopAlerts() {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    setTestFeedback(null);
    if (desktopEnabled) {
      window.localStorage.setItem(DESKTOP_OPT_IN_KEY, '0');
      setDesktopEnabled(false);
      return;
    }
    if (Notification.permission === 'granted') {
      window.localStorage.setItem(DESKTOP_OPT_IN_KEY, '1');
      setDesktopEnabled(true);
      await sendTestAlert();
      return;
    }
    if (Notification.permission !== 'denied') {
      const result = await Notification.requestPermission();
      const ok = result === 'granted';
      window.localStorage.setItem(DESKTOP_OPT_IN_KEY, ok ? '1' : '0');
      setDesktopEnabled(ok);
      if (ok) {
        await sendTestAlert();
      }
    } else {
      setTestFeedback('Permission denied in browser site settings.');
    }
  }

  async function handleOpenItem(item: PortalNotificationItem) {
    const tokens = readPortalTokens();
    if (!item.isRead && tokens?.accessToken) {
      try {
        await portalApiRequest(`/notifications/${item.id}/read`, {
          method: 'POST',
          accessToken: tokens.accessToken,
        });
        setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)));
        setUnreadCount((c) => Math.max(0, c - 1));
      } catch {
        // ignore
      }
    }
    if (item.actionUrl) {
      setOpen(false);
      router.push(item.actionUrl);
    }
  }

  async function handleMarkAllRead() {
    const tokens = readPortalTokens();
    if (!tokens?.accessToken) return;
    try {
      await portalApiRequest('/notifications/read-all', {
        method: 'POST',
        accessToken: tokens.accessToken,
      });
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          setTestFeedback(null);
          if (next) void fetchNotifications();
        }}
        aria-label="Notifications"
        aria-expanded={open}
        className="relative inline-flex h-8 w-8 items-center justify-center rounded-lg border border-kumo-fill bg-kumo-elevated text-kumo-strong transition hover:bg-kumo-base"
      >
        {unreadCount > 0 ? (
          <BellRingingIcon size={16} weight="duotone" className="text-emerald-700" />
        ) : (
          <BellIcon size={16} weight="duotone" />
        )}
        {unreadCount > 0 ? (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="absolute right-0 top-full z-50 mt-2 w-80 max-w-[92vw] overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xl">
          <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
            <div>
              <h3 className="text-sm font-bold text-neutral-900">Notifications</h3>
              <p className="text-[11px] text-neutral-500">
                {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}
              </p>
            </div>
            {unreadCount > 0 ? (
              <button
                type="button"
                onClick={() => void handleMarkAllRead()}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-50"
              >
                <CheckIcon size={12} weight="bold" />
                Mark all read
              </button>
            ) : null}
          </div>

          {desktopSupported ? (
            <div className="border-b border-neutral-100 bg-neutral-50 px-4 py-2 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-neutral-600">
                  {desktopEnabled ? 'Browser alerts enabled' : 'Get device pop-up alerts'}
                </span>
                <div className="flex items-center gap-1.5">
                  {desktopEnabled ? (
                    <button
                      type="button"
                      onClick={() => void sendTestAlert()}
                      className="rounded-full border border-neutral-300 bg-white px-2 py-0.5 font-semibold text-neutral-800 hover:bg-neutral-100"
                    >
                      Test
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => void toggleDesktopAlerts()}
                    className={`rounded-full px-2.5 py-0.5 font-semibold transition ${
                      desktopEnabled
                        ? 'bg-emerald-100 text-emerald-900 hover:bg-emerald-200'
                        : 'bg-neutral-900 text-white hover:bg-neutral-800'
                    }`}
                  >
                    {desktopEnabled ? 'On' : 'Enable'}
                  </button>
                </div>
              </div>
              {testFeedback ? (
                <p className="mt-1 text-[10px] font-medium text-emerald-700">{testFeedback}</p>
              ) : null}
            </div>
          ) : null}

          <div className="max-h-96 overflow-y-auto divide-y divide-neutral-100">
            {items.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-neutral-500">
                No notifications yet.
              </div>
            ) : (
              items.slice(0, 20).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void handleOpenItem(item)}
                  className={`flex w-full flex-col gap-0.5 px-4 py-3 text-left transition hover:bg-neutral-50 ${
                    item.isRead ? 'bg-white' : 'bg-emerald-50/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-neutral-900">{item.title}</span>
                    <span className="shrink-0 text-[10px] text-neutral-400">
                      {formatRelativeTime(item.createdAt)}
                    </span>
                  </div>
                  <p className="line-clamp-2 text-[11px] leading-relaxed text-neutral-600">
                    {item.body}
                  </p>
                </button>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
