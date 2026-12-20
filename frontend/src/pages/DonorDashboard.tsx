import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence } from "framer-motion";
import { Plus, RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import { ListingCard } from "../components/ListingCard";
import { StatCounter } from "../components/StatCounter";
import { apiFetch, type Listing } from "../lib/api";

export function DonorDashboard() {
  const queryClient = useQueryClient();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["listings", "mine"],
    queryFn: () => apiFetch<{ listings: Listing[] }>("/listings/mine"),
  });

  const listings = data?.listings ?? [];
  const activeCount = listings.filter(
    (l) => l.status === "AVAILABLE" || l.status === "RESERVED"
  ).length;
  const collectedMeals = listings.reduce((sum, l) => {
    const collected = (l.reservations ?? [])
      .filter((r) => r.status === "COLLECTED")
      .reduce((s, r) => s + r.quantity, 0);
    return sum + collected;
  }, 0);

  return (
    <div className="max-w-[1240px] mx-auto px-6 py-10 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="fl-heading text-5xl sm:text-6xl text-[var(--text-main)]">
            Donor Dashboard
          </h1>
          <p className="mt-1.5 text-sm sm:text-base font-medium text-[var(--text-muted)]">
            Track your surplus food listings and live NGO reservations.
          </p>
        </div>

        <Link to="/donor/new" className="fl-btn fl-btn-orange text-base">
          <Plus className="w-4 h-4" />
          New listing
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <StatCounter value={listings.length} label="Total Listings" />
        <StatCounter value={activeCount} label="Active Listings" />
        <StatCounter value={collectedMeals} label="Meals Collected" />
      </div>

      {isLoading ? (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-56 rounded-[26px] border-2.5 border-[var(--border-ink)]/30 bg-[var(--surface-sage)]/50 animate-pulse"
            />
          ))}
        </div>
      ) : isError ? (
        <div className="fl-card p-6 bg-fl-urgent/10 flex items-center justify-between gap-4">
          <p className="text-sm font-bold text-fl-urgent">
            {error instanceof Error ? error.message : "Failed to load listings"}
          </p>
          <button
            type="button"
            onClick={() => refetch()}
            className="fl-btn fl-btn-cream fl-btn-sm"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      ) : listings.length === 0 ? (
        <div className="fl-box bg-[var(--surface-sage)] p-12 text-center space-y-4">
          <p className="fl-heading text-3xl text-[var(--text-main)]">
            Nothing posted yet.
          </p>
          <p className="text-[var(--text-muted)] text-sm font-medium">
            Post your first surplus batch in seconds using AI Smart Fill.
          </p>
          <Link to="/donor/new" className="fl-btn fl-btn-orange">
            <Plus className="w-4 h-4" /> Create your first listing
          </Link>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          <AnimatePresence>
            {listings.map((listing) => {
              const activeRes = (listing.reservations ?? []).filter(
                (r) => r.status === "RESERVED" || r.status === "COLLECTED"
              );
              return (
                <ListingCard
                  key={listing.id}
                  listing={listing}
                  to={`/donor/listings/${listing.id}`}
                  onExpire={() =>
                    queryClient.invalidateQueries({
                      queryKey: ["listings", "mine"],
                    })
                  }
                  footer={
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-[var(--text-muted)] font-semibold truncate">
                        {activeRes.length > 0
                          ? `Reserved by ${activeRes
                              .map((r) => r.ngo?.name || "NGO")
                              .join(", ")}`
                          : "No reservations yet"}
                      </span>
                      <Link
                        to={`/donor/listings/${listing.id}`}
                        className="font-extrabold text-fl-forest dark:text-fl-gold underline shrink-0"
                      >
                        Manage →
                      </Link>
                    </div>
                  }
                />
              );
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
