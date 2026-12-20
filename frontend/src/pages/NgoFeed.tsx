import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence } from "framer-motion";
import { List, Map, RefreshCw } from "lucide-react";
import { ListingCard } from "../components/ListingCard";
import { MapView } from "../components/MapView";
import { apiFetch, type Listing } from "../lib/api";
import { useAuth } from "../lib/auth";

export function NgoFeed() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [view, setView] = useState<"list" | "map">("list");
  const [category, setCategory] = useState<string>("all");
  const [maxDistanceKm, setMaxDistanceKm] = useState<string>("");

  const queryParams = new URLSearchParams();
  if (category !== "all") queryParams.set("category", category);
  if (maxDistanceKm) queryParams.set("maxDistanceKm", maxDistanceKm);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["listings", "feed", category, maxDistanceKm],
    queryFn: () =>
      apiFetch<{ listings: Listing[] }>(
        `/listings${queryParams.toString() ? `?${queryParams.toString()}` : ""}`
      ),
  });

  const listings = data?.listings ?? [];

  return (
    <div className="max-w-[1240px] mx-auto px-6 py-10 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="fl-heading text-5xl sm:text-6xl text-[var(--text-main)]">
            Available Surplus Feed
          </h1>
          <p className="mt-1.5 text-sm sm:text-base font-medium text-[var(--text-muted)]">
            Sorted by soonest pickup deadline. Reserve before items expire.
          </p>
        </div>

        <div className="inline-flex rounded-full border-2.5 border-[var(--border-ink)] bg-[var(--surface-card)] p-1 shadow-fl-sm">
          <button
            type="button"
            onClick={() => setView("list")}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-extrabold transition-colors ${
              view === "list"
                ? "bg-fl-forest text-fl-cream"
                : "text-[var(--text-main)]"
            }`}
          >
            <List className="w-3.5 h-3.5" /> List
          </button>
          <button
            type="button"
            onClick={() => setView("map")}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-extrabold transition-colors ${
              view === "map"
                ? "bg-fl-forest text-fl-cream"
                : "text-[var(--text-main)]"
            }`}
          >
            <Map className="w-3.5 h-3.5" /> Map
          </button>
        </div>
      </div>

      <div className="fl-card bg-[var(--surface-sage)] p-4 flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2">
          <label className="text-xs font-extrabold uppercase tracking-wide text-[var(--text-main)]">
            Category
          </label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="fl-input py-1.5 px-3 text-xs w-auto"
          >
            <option value="all">All categories</option>
            <option value="bakery">Bakery</option>
            <option value="cooked">Cooked</option>
            <option value="produce">Produce</option>
            <option value="packaged">Packaged</option>
            <option value="other">Other</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-extrabold uppercase tracking-wide text-[var(--text-main)]">
            Max Distance
          </label>
          <select
            value={maxDistanceKm}
            onChange={(e) => setMaxDistanceKm(e.target.value)}
            className="fl-input py-1.5 px-3 text-xs w-auto"
          >
            <option value="">Any distance</option>
            <option value="3">Within 3 km</option>
            <option value="5">Within 5 km</option>
            <option value="10">Within 10 km</option>
            <option value="25">Within 25 km</option>
          </select>
        </div>

        <div className="ml-auto fl-chip bg-fl-gold text-fl-ink">
          {listings.length} listing{listings.length === 1 ? "" : "s"} available
        </div>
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
            {error instanceof Error ? error.message : "Failed to load feed"}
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
        <div className="fl-box bg-[var(--surface-sage)] p-12 text-center space-y-2">
          <p className="fl-heading text-3xl text-[var(--text-main)]">
            No matching surplus right now.
          </p>
          <p className="text-sm font-medium text-[var(--text-muted)]">
            Try widening your category or distance filters — new batches appear
            here live.
          </p>
        </div>
      ) : view === "map" ? (
        <div className="rounded-[26px] overflow-hidden border-2.5 border-[var(--border-ink)] shadow-fl-card">
          <MapView
            listings={listings}
            userLat={user?.lat}
            userLng={user?.lng}
            heightClass="h-[520px]"
          />
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          <AnimatePresence>
            {listings.map((listing) => (
              <ListingCard
                key={listing.id}
                listing={listing}
                to={`/ngo/listings/${listing.id}`}
                onExpire={() =>
                  queryClient.invalidateQueries({ queryKey: ["listings"] })
                }
              />
            ))}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
