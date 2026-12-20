import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Loader2, XCircle } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Countdown } from "../components/Countdown";
import { StatusBadge } from "../components/StatusBadge";
import { StatusTimeline } from "../components/StatusTimeline";
import { apiFetch, type Listing } from "../lib/api";
import { formatDateTime } from "../lib/format";

export function DonorListingDetail() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [pickupCodes, setPickupCodes] = useState<Record<string, string>>({});

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["listing", id],
    queryFn: () => apiFetch<{ listing: Listing }>(`/listings/${id}`),
    enabled: Boolean(id),
  });

  const cancelMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/listings/${id}/cancel`, {
        method: "PATCH",
      }),
    onSuccess: () => {
      toast.success("Listing cancelled.");
      queryClient.invalidateQueries({ queryKey: ["listing", id] });
      queryClient.invalidateQueries({ queryKey: ["listings"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const collectMutation = useMutation({
    mutationFn: ({
      reservationId,
      code,
    }: {
      reservationId: string;
      code: string;
    }) =>
      apiFetch(`/reservations/${reservationId}/collect`, {
        method: "PATCH",
        body: JSON.stringify({ pickupCode: code }),
      }),
    onSuccess: () => {
      toast.success("Pickup confirmed!");
      queryClient.invalidateQueries({ queryKey: ["listing", id] });
      queryClient.invalidateQueries({ queryKey: ["listings"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (isLoading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8 space-y-4">
        <div className="h-8 w-40 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
        <div className="h-64 bg-slate-200 dark:bg-slate-800 rounded-2xl animate-pulse" />
      </div>
    );
  }

  if (isError || !data?.listing) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-700 text-sm">
          {error instanceof Error ? error.message : "Listing not found"}
        </div>
      </div>
    );
  }

  const listing = data.listing;
  const reservations = listing.reservations ?? [];
  const canCancel =
    listing.status === "AVAILABLE" || listing.status === "RESERVED";

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <Link
        to="/donor"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-emerald-600"
      >
        <ArrowLeft className="w-4 h-4" /> Back to dashboard
      </Link>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <StatusBadge status={listing.status} />
              <Countdown
                deadline={listing.deadline}
                onExpire={() =>
                  queryClient.invalidateQueries({ queryKey: ["listing", id] })
                }
              />
            </div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              {listing.title}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {listing.pickupAddress} • Deadline: {formatDateTime(listing.deadline)}
            </p>
          </div>

          {canCancel && (
            <button
              type="button"
              disabled={cancelMutation.isPending}
              onClick={() => cancelMutation.mutate()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 text-xs font-semibold"
            >
              {cancelMutation.isPending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <XCircle className="w-3.5 h-3.5" />
              )}
              Cancel listing
            </button>
          )}
        </div>

        <StatusTimeline
          status={listing.status}
          hasReservations={reservations.some((r) => r.status !== "CANCELLED")}
        />

        <div className="grid sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800 text-sm">
          <div>
            <div className="text-xs text-slate-500">Quantity Remaining</div>
            <div className="font-bold">
              {listing.quantityAvailable} / {listing.quantityTotal} {listing.unit}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Category</div>
            <div className="font-semibold capitalize">{listing.category}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Allergens</div>
            <div className="font-semibold">
              {listing.allergens.length > 0
                ? listing.allergens.join(", ")
                : "None listed"}
            </div>
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          Reservations
        </h2>

        {reservations.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No NGOs have reserved from this listing yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 pr-4">NGO</th>
                  <th className="py-2 pr-4">Quantity</th>
                  <th className="py-2 pr-4">Pickup Code</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {reservations.map((res) => (
                  <tr key={res.id}>
                    <td className="py-3 pr-4 font-medium">
                      {res.ngo?.name || "NGO"}
                    </td>
                    <td className="py-3 pr-4">
                      {res.quantity} {listing.unit}
                    </td>
                    <td className="py-3 pr-4 font-mono font-bold">
                      {res.pickupCode}
                    </td>
                    <td className="py-3 pr-4">
                      <StatusBadge status={res.status} />
                    </td>
                    <td className="py-3">
                      {res.status === "RESERVED" ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            maxLength={4}
                            placeholder="Code"
                            value={pickupCodes[res.id] ?? ""}
                            onChange={(e) =>
                              setPickupCodes((prev) => ({
                                ...prev,
                                [res.id]: e.target.value,
                              }))
                            }
                            className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs font-mono"
                          />
                          <button
                            type="button"
                            disabled={collectMutation.isPending}
                            onClick={() =>
                              collectMutation.mutate({
                                reservationId: res.id,
                                code: pickupCodes[res.id] ?? "",
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Confirm pickup
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
