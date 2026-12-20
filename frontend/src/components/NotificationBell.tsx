import { useQuery } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { Link } from "react-router-dom";
import { apiFetch, type Notification } from "../lib/api";
import { useAuth } from "../lib/auth";

export function NotificationBell() {
  const { user } = useAuth();

  const { data } = useQuery({
    queryKey: ["notifications"],
    queryFn: () =>
      apiFetch<{ notifications: Notification[]; unreadCount: number }>(
        "/notifications"
      ),
    enabled: Boolean(user),
  });

  const unread = data?.unreadCount ?? 0;

  return (
    <Link
      to="/notifications"
      aria-label="Notifications"
      className="relative p-2 rounded-full border-2 border-[var(--border-ink)] bg-[var(--surface-card)] text-[var(--text-main)] hover:bg-fl-gold hover:text-fl-ink transition-colors shadow-fl-sm"
    >
      <Bell className="w-4 h-4" />
      {unread > 0 && (
        <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-[20px] px-1 rounded-full bg-fl-orange text-fl-ink border-2 border-[var(--border-ink)] text-[10px] font-extrabold flex items-center justify-center">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}
