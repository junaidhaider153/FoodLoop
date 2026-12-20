import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { toast } from "sonner";
import { useAuth } from "./auth";

export const POLLING_INTERVAL_MS = 30_000;

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || "").trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim();

export const hasRealtimeConfig = Boolean(supabaseUrl && supabaseAnonKey);

let supabaseClient: SupabaseClient | null = null;

function getSupabaseClient(): SupabaseClient | null {
  if (!hasRealtimeConfig) return null;
  if (!supabaseClient) {
    supabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return supabaseClient;
}

interface ListingCreatedPayload {
  id?: string;
  title?: string;
  quantityAvailable?: number;
  unit?: string;
  category?: string;
}

interface ListingUpdatedPayload {
  id?: string;
  status?: string;
  quantityAvailable?: number;
}

interface NotificationPayload {
  id?: string;
  message?: string;
  type?: string;
  listingId?: string | null;
}

export function useRealtime() {
  const { token, user } = useAuth();
  const queryClient = useQueryClient();

  useEffect(() => {
    const setPolling = (enabled: boolean) => {
      const current = queryClient.getDefaultOptions();
      queryClient.setDefaultOptions({
        ...current,
        queries: {
          ...current.queries,
          refetchInterval: enabled ? POLLING_INTERVAL_MS : false,
        },
      });
    };

    if (!token || !user) {
      setPolling(!hasRealtimeConfig);
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      setPolling(true);
      return;
    }

    let publicStatus = "INIT";
    let userStatus = "INIT";
    let fallbackTimer: ReturnType<typeof setInterval> | null = null;

    const startFallbackPolling = () => {
      setPolling(true);
      if (!fallbackTimer) {
        fallbackTimer = setInterval(() => {
          queryClient.invalidateQueries({ queryKey: ["listings"] });
          queryClient.invalidateQueries({ queryKey: ["reservations"] });
          queryClient.invalidateQueries({ queryKey: ["notifications"] });
          queryClient.invalidateQueries({ queryKey: ["stats"] });
        }, POLLING_INTERVAL_MS);
      }
    };

    const stopFallbackPolling = () => {
      setPolling(false);
      if (fallbackTimer) {
        clearInterval(fallbackTimer);
        fallbackTimer = null;
      }
    };

    const syncConnectionState = () => {
      if (publicStatus === "SUBSCRIBED" && userStatus === "SUBSCRIBED") {
        stopFallbackPolling();
      } else if (
        publicStatus === "CHANNEL_ERROR" ||
        publicStatus === "TIMED_OUT" ||
        publicStatus === "CLOSED" ||
        userStatus === "CHANNEL_ERROR" ||
        userStatus === "TIMED_OUT" ||
        userStatus === "CLOSED"
      ) {
        startFallbackPolling();
      }
    };

    const publicChannel = client
      .channel("foodloop:public")
      .on("broadcast", { event: "listing:created" }, ({ payload }) => {
        const listing = (payload ?? {}) as ListingCreatedPayload;
        queryClient.invalidateQueries({ queryKey: ["listings"] });
        if (user.role === "NGO" && listing.title) {
          toast.success(
            `New surplus listed: ${listing.title} (${listing.quantityAvailable ?? ""} ${listing.unit ?? ""})`.trim()
          );
        }
      })
      .on("broadcast", { event: "listing:updated" }, ({ payload }) => {
        const listing = (payload ?? {}) as ListingUpdatedPayload;
        queryClient.invalidateQueries({ queryKey: ["listings"] });
        queryClient.invalidateQueries({ queryKey: ["stats"] });
        if (listing.id) {
          queryClient.invalidateQueries({ queryKey: ["listing", listing.id] });
        }
      })
      .subscribe((status) => {
        publicStatus = status;
        syncConnectionState();
      });

    const userChannel = client
      .channel(`foodloop:user:${user.id}`)
      .on("broadcast", { event: "notification:new" }, ({ payload }) => {
        const notification = (payload ?? {}) as NotificationPayload;
        queryClient.invalidateQueries({ queryKey: ["notifications"] });
        if (notification.message) {
          toast.info(notification.message, { duration: 5000 });
        }
      })
      .on("broadcast", { event: "reservation:updated" }, () => {
        queryClient.invalidateQueries({ queryKey: ["reservations"] });
        queryClient.invalidateQueries({ queryKey: ["listings"] });
        queryClient.invalidateQueries({ queryKey: ["stats"] });
      })
      .subscribe((status) => {
        userStatus = status;
        syncConnectionState();
      });

    return () => {
      if (fallbackTimer) {
        clearInterval(fallbackTimer);
        fallbackTimer = null;
      }
      void client.removeChannel(publicChannel);
      void client.removeChannel(userChannel);
    };
  }, [token, user, queryClient]);
}
