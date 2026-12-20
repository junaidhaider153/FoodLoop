import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, MapPin, RotateCcw, Store } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Countdown } from "../components/Countdown";
import { QrCodeBox } from "../components/QrCodeBox";
import { StatusBadge } from "../components/StatusBadge";
import { apiFetch, type Reservation } from "../lib/api";
import { formatDateTime } from "../lib/format";

export function MyReservations() {
  const queryClient = useQueryClient();

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["reservations", "mine"],
    queryFn: () =>
      apiFetch<{ reservations: Reservation[] }>("/reservations/mine"),
  });

  const collectMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/reservations/${id}/collect`, {
        method: "PATCH",
        body: JSON.stringify({}),
      }),
    onSuccess: () => {
      toast.success("Marked as picked up!");
      queryClient.invalidateQueries({ queryKey: ["reservations"] });
      queryClient.invalidateQueries({ queryKey: ["listings"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const releaseMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/reservations/${id}/cancel`, {
        method: "PATCH",
      }),
    onSuccess: () => {
      toast.success("Reservation released back to the feed.");
      queryClient.invalidateQueries({ queryKey: ["reservations"] });
      queryClient.invalidateQueries({ queryKey: ["listings"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const reservations = data?.reservations ?? [];

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          My Reservations
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Show your pickup code or QR code to the donor and mark items as picked up.
        </p>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-40 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse"
            />
          ))}
        </div>
      ) : isError ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-700 text-sm">
          {error instanceof Error ? error.message : "Failed to load reservations"}
        </div>
      ) : reservations.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-12 text-center space-y-3">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            You haven&apos;t reserved any food yet.
          </p>
          <Link
            to="/ngo"
            className="inline-block px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold"
          >
            Browse Live Feed
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {reservations.map((res) => {
            const listing = res.listing;
            return (
              <div
                key={res.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5"
              >
                <div className="space-y-2.5 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={res.status} />
                    {listing && res.status === "RESERVED" && (
                      <Countdown deadline={listing.deadline} />
                    )}
                  </div>

                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    {listing?.title || "Listing"}{" "}
                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                      ({res.quantity} {listing?.unit || "meals"})
                    </span>
                  </h2>

                  {listing && (
                    <div className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                      {listing.donor && (
                        <div className="flex items-center gap-1.5">
                          <Store className="w-3.5 h-3.5" />
                          <span>{listing.donor.name}</span>
                        </div>
                      )}
                      <div className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5" />
                        <span>{listing.pickupAddress}</span>
                      </div>
                      <div>Deadline: {formatDateTime(listing.deadline)}</div>
                    </div>
                  )}

                  {res.status === "RESERVED" && (
                    <div className="flex flex-wrap gap-2 pt-2">
                      <button
                        type="button"
                        disabled={collectMutation.isPending}
                        onClick={() => collectMutation.mutate(res.id)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Mark as picked up
                      </button>
                      <button
                        type="button"
                        disabled={releaseMutation.isPending}
                        onClick={() => releaseMutation.mutate(res.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Release
                      </button>
                    </div>
                  )}
                </div>

                <QrCodeBox code={res.pickupCode} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
