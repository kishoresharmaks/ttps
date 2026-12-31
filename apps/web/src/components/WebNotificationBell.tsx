'use client';

import { Bell, Check } from 'lucide-react';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { getPublicApiBaseUrl, readWebCustomerTokens } from '../lib/public-api';

interface WebNotificationItem {
  id: string;
  eventType: string;
  title: string;
  body: string;
  isRead: boolean;
  actionUrl: string | null;
  createdAt: string;
}

const POLL_INTERVAL_MS = 30_000;
const DESKTOP_OPT_IN_KEY = 'ttps.web.desktopNotifications';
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
  actionUrl?: string | null
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const options: NotificationOptions = {
    body,
    icon: ICON_URL,
    badge: ICON_URL,
    data: { url: actionUrl || '/' },
  };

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
      // fall through
    }
  }

  try {
    new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}

export function WebNotificationBell() {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [items, setItems] = React.useState<WebNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = React.useState(0);
  const [desktopEnabled, setDesktopEnabled] = React.useState(false);
  const [desktopSupported, setDesktopSupported] = React.useState(false);
  const [testFeedback, setTestFeedback] = React.useState<string | null>(null);
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const seenIdsRef = React.useRef<Set<string> | null>(null);

  React.useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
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
    return () => {
      active = false;
    };
  }, []);

  const fetchNotifications = React.useCallback(async () => {
    const tokens = readWebCustomerTokens();
    if (!tokens?.accessToken) return;
    try {
      const res = await fetch(`${getPublicApiBaseUrl()}/notifications`, {
        headers: { Authorization: `Bearer ${tokens.accessToken}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        unreadCount?: number;
        items?: WebNotificationItem[];
      };
      const nextItems = Array.isArray(data.items) ? data.items : [];
      setUnreadCount(data.unreadCount ?? 0);
      setItems(nextItems);

      if (seenIdsRef.current === null) {
        seenIdsRef.current = new Set(nextItems.map((n) => n.id));
      } else {
        const fresh = nextItems.filter((n) => !n.isRead && !seenIdsRef.current!.has(n.id));
        for (const n of nextItems) seenIdsRef.current.add(n.id);
        if (
          fresh.length > 0 &&
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted' &&
          window.localStorage.getItem(DESKTOP_OPT_IN_KEY) === '1'
        ) {
          const latest = fresh[0]!;
          void showBrowserNotification(latest.title, latest.body, latest.actionUrl);
        }
      }
    } catch {
      // ignore background poll errors
    }
  }, []);

  React.useEffect(() => {
    void Promise.resolve().then(fetchNotifications);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchNotifications();
      }
    }, POLL_INTERVAL_MS);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void fetchNotifications();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [fetchNotifications]);

  React.useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  async function sendTestAlert() {
    setTestFeedback(null);
    const shown = await showBrowserNotification(
      'TTPS — Test Alert',
      'Browser notifications are working on this device!',
      window.location.pathname
    );
    setTestFeedback(shown ? 'Test notification sent!' : 'Blocked by browser settings.');
  }

  async function toggleDesktop() {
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
      const perm = await Notification.requestPermission();
      const ok = perm === 'granted';
      window.localStorage.setItem(DESKTOP_OPT_IN_KEY, ok ? '1' : '0');
      setDesktopEnabled(ok);
      if (ok) {
        await sendTestAlert();
      }
    } else {
      setTestFeedback('Permission denied in browser site settings.');
    }
  }

  async function handleOpenItem(item: WebNotificationItem) {
    const tokens = readWebCustomerTokens();
    if (!item.isRead && tokens?.accessToken) {
      await fetch(`${getPublicApiBaseUrl()}/notifications/${item.id}/read`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokens.accessToken}` },
      }).catch(() => {});
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    if (item.actionUrl && item.actionUrl.startsWith('/')) {
      setOpen(false);
      router.push(item.actionUrl);
    }
  }

  async function handleMarkAllRead() {
    const tokens = readWebCustomerTokens();
    if (!tokens?.accessToken) return;
    await fetch(`${getPublicApiBaseUrl()}/notifications/read-all`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.accessToken}` },
    }).catch(() => {});
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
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
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition hover:bg-white/20"
      >
        <Bell className="h-4 w-4 text-[#D7A85B]" />
        {unreadCount > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="absolute right-0 top-full z-50 mt-2 w-80 max-w-[92vw] overflow-hidden rounded-2xl border border-neutral-200 bg-white text-neutral-900 shadow-2xl">
          <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
            <div>
              <h3 className="text-sm font-bold">Notifications</h3>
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
                <Check className="h-3 w-3" />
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
                    onClick={() => void toggleDesktop()}
                    className={`rounded-full px-2.5 py-0.5 font-semibold ${
                      desktopEnabled ? 'bg-emerald-100 text-emerald-900' : 'bg-[#1F4E3D] text-white'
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

          <div className="max-h-80 overflow-y-auto divide-y divide-neutral-100">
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
                  <p className="line-clamp-2 text-[11px] text-neutral-600">{item.body}</p>
                </button>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
