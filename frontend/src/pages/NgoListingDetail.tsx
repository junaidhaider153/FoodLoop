import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, MapPin, Phone, Store } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { Countdown } from "../components/Countdown";
import { ReserveDialog } from "../components/ReserveDialog";
import { StatusBadge } from "../components/StatusBadge";
import { apiFetch, type Listing } from "../lib/api";
import { capitalize, formatDateTime } from "../lib/format";

export function NgoListingDetail() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["listing", id],
    queryFn: () => apiFetch<{ listing: Listing }>(`/listings/${id}`),
    enabled: Boolean(id),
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

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <Link
        to="/ngo"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-emerald-600"
      >
        <ArrowLeft className="w-4 h-4" /> Back to live feed
      </Link>

      <div className="grid md:grid-cols-5 gap-6 items-start">
        <div className="md:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <StatusBadge status={listing.status} />
              <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 dark:bg-slate-800">
                {capitalize(listing.category)}
              </span>
            </div>
            <Countdown
              deadline={listing.deadline}
              onExpire={() =>
                queryClient.invalidateQueries({ queryKey: ["listing", id] })
              }
            />
          </div>

          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              {listing.title}
            </h1>
            {listing.description && (
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {listing.description}
              </p>
            )}
          </div>

          <div className="space-y-2 text-sm text-slate-600 dark:text-slate-300 pt-2 border-t border-slate-100 dark:border-slate-800">
            {listing.donor && (
              <div className="flex items-center gap-2">
                <Store className="w-4 h-4 text-emerald-600" />
                <span className="font-semibold">{listing.donor.name}</span>
                {listing.donor.businessType && (
                  <span className="text-xs text-slate-400">
                    ({listing.donor.businessType})
                  </span>
                )}
              </div>
            )}
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-emerald-600" />
              <span>{listing.pickupAddress}</span>
            </div>
            {listing.donor?.phone && (
              <div className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-emerald-600" />
                <span>{listing.donor.phone}</span>
              </div>
            )}
            <div className="text-xs text-slate-500">
              Pickup deadline: {formatDateTime(listing.deadline)}
            </div>
          </div>

          {listing.allergens.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {listing.allergens.map((a) => (
                <span
                  key={a}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800"
                >
                  Allergen: {a}
                </span>
              ))}
            </div>
          )}

          {listing.safetyNote && (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-3 flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{listing.safetyNote}</span>
            </div>
          )}
        </div>

        <div className="md:col-span-2">
          <ReserveDialog listing={listing} />
        </div>
      </div>
    </div>
  );
}
