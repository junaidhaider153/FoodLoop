"use client";

import { useAuth } from "@/hooks/use-auth";
import { useNotifications } from "@/hooks/use-notifications";

export default function NotificationsPage() {
  const { user, loading: authLoading } = useAuth();
  const n = useNotifications(Boolean(user));

  if (authLoading) return <main className="p-4 text-sm">Loading...</main>;
  if (!user) return <main className="p-4 text-sm">Please login first.</main>;

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4 text-sm">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">
          Notifications (<span data-testid="notifications-unread-count">{n.unreadCount}</span> unread)
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1 text-xs">
            <input
              type="checkbox"
              checked={n.unreadOnly}
              onChange={(e) => n.setUnreadOnly(e.target.checked)}
            />
            <span>Unread only</span>
          </label>
          <button
            type="button"
            onClick={() => void n.enableWebPush()}
            data-testid="push-enable-btn"
            className="border px-2 py-1 text-xs"
          >
            Enable Push Alerts
          </button>
          <button
            type="button"
            onClick={() => void n.refresh()}
            className="border px-2 py-1 text-xs"
          >
            Refresh
          </button>
        </div>
      </header>

      {n.error && <p role="alert" className="border p-2">{n.error}</p>}
      {n.pushStatus && (
        <p role="status" data-testid="push-status" className="border p-2">
          {n.pushStatus}
        </p>
      )}

      {n.loading ? (
        <p>Loading notifications...</p>
      ) : n.items.length === 0 ? (
        <p data-testid="notifications-empty">No notifications yet.</p>
      ) : (
        <section data-testid="notifications-list" className="space-y-2">
          {n.items.map((item) => (
            <article
              key={item.id}
              data-testid={`notification-item-${item.id}`}
              className="space-y-1 border p-3"
            >
              <header className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-semibold">{item.title}</h2>
                <span className="text-xs">{new Date(item.createdAt).toLocaleString()}</span>
              </header>
              <p>{item.body}</p>
              <div className="flex items-center justify-between text-xs">
                <span>
                  {item.eventType} · {item.readAt ? "Read" : "Unread"}
                </span>
                {!item.readAt && (
                  <button
                    type="button"
                    disabled={n.busyId === item.id}
                    data-testid={`notification-mark-read-${item.id}`}
                    onClick={() => void n.markRead(item.id)}
                    className="border px-2 py-1"
                  >
                    Mark as read
                  </button>
                )}
              </div>
            </article>
          ))}
        </section>
      )}
    </main>
  );
}
