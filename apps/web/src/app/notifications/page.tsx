"use client";

import {
  AuthRequiredState,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  LoadingState,
  NoticeBanner,
  SkeletonCard,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/hooks/use-auth";
import { useNotifications } from "@/hooks/use-notifications";

export default function NotificationsPage() {
  const { user, loading: authLoading } = useAuth();
  const n = useNotifications(Boolean(user));
  const { showToast } = useToast();

  if (authLoading) return <LoadingState label="Loading notifications..." cards={2} />;
  if (!user) return <AuthRequiredState message="Sign in to view your FoodLoop alert inbox." />;

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:py-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <Badge tone="gold">In-App &amp; PWA Web Push</Badge>
          <h1 className="text-4xl text-ink sm:text-5xl">
            Notifications (
            <span data-testid="notifications-unread-count">{n.unreadCount}</span> unread)
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border-2 border-ink bg-cream px-3 py-1.5 text-xs font-extrabold">
            <input
              type="checkbox"
              checked={n.unreadOnly}
              onChange={(e) => n.setUnreadOnly(e.target.checked)}
              className="accent-forest"
            />
            <span>Unread only</span>
          </label>
          <Button
            variant="orange"
            size="sm"
            onClick={() => void n.enableWebPush()}
            data-testid="push-enable-btn"
          >
            Enable Push Alerts
          </Button>
          <Button variant="cream" size="sm" onClick={() => void n.refresh()}>
            Refresh
          </Button>
        </div>
      </header>

      {n.error && <ErrorBanner message={n.error} />}
      {n.pushStatus && <NoticeBanner data-testid="push-status">{n.pushStatus}</NoticeBanner>}

      {n.loading ? (
        <div className="space-y-3">
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
        </div>
      ) : n.items.length === 0 ? (
        <EmptyState
          title="All caught up"
          description="Nearby listing alerts, reservation updates, and handover notifications appear here in real time."
          data-testid="notifications-empty"
        />
      ) : (
        <section data-testid="notifications-list" className="space-y-3">
          {n.items.map((item) => (
            <Card
              key={item.id}
              as="article"
              tone={item.readAt ? "cream" : "sage"}
              elevated={!item.readAt}
              data-testid={`notification-item-${item.id}`}
              className="space-y-2"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-2xl text-ink">{item.title}</h2>
                <span className="text-xs font-bold text-ink/70">
                  {new Date(item.createdAt).toLocaleString()}
                </span>
              </div>
              <p className="text-sm font-semibold text-ink/85">{item.body}</p>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-ink/15 pt-2 text-xs font-extrabold">
                <div className="flex items-center gap-2">
                  <Badge tone={item.readAt ? "peach" : "gold"}>
                    {item.readAt ? "Read" : "Unread"}
                  </Badge>
                  <span className="text-ink/70">{item.eventType}</span>
                </div>
                {!item.readAt && (
                  <Button
                    variant="forest"
                    size="sm"
                    disabled={n.busyId === item.id}
                    data-testid={`notification-mark-read-${item.id}`}
                    onClick={async () => {
                      await n.markRead(item.id);
                      showToast("Marked notification read");
                    }}
                  >
                    Mark as read
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </section>
      )}
    </main>
  );
}
