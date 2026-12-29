"use client";

import Link from "next/link";
import type { FormEvent } from "react";
import type { FoodCategoryId } from "@foodloop/contracts";
import { useAuth } from "@/hooks/use-auth";
import {
  PUNJAB_CITY_PRESETS,
  useDiscovery,
  type DiscoverySort,
} from "@/hooks/use-discovery";

function formatDistance(meters: number): string {
  if (meters < 1000) return `${meters} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export default function NgoDiscoverPage() {
  const { user, loading: authLoading } = useAuth();
  const d = useDiscovery();

  if (authLoading) return <main className="p-4 text-sm">Loading...</main>;
  if (!user) return <main className="p-4 text-sm">Please login first.</main>;

  const handleReserveSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await d.submitReservation();
  };

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4 text-sm">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Nearby Surplus Food ({d.total})</h1>
        <Link href="/ngo/reservations" className="border px-2 py-1 text-xs">
          My Reservations
        </Link>
      </header>

      <p className="text-xs">
        Locations shown are approximate (~400m area privacy). Exact pickup address is shared once
        your reservation is accepted.
      </p>

      <section aria-label="Discovery filters" className="grid grid-cols-1 gap-2 border p-3 sm:grid-cols-2">
        <label className="block">
          <span>City / Area</span>
          <select
            data-testid="discover-city"
            value={d.cityId}
            onChange={(e) => d.selectCity(e.target.value)}
            className="mt-1 w-full border p-2"
          >
            {PUNJAB_CITY_PRESETS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
            {d.cityId === "custom" && <option value="custom">Current GPS Location</option>}
          </select>
        </label>

        <label className="block">
          <span>Search Radius</span>
          <select
            data-testid="discover-radius"
            value={String(d.radiusMeters)}
            onChange={(e) => d.setRadiusMeters(Number(e.target.value))}
            className="mt-1 w-full border p-2"
          >
            <option value="2000">2 km</option>
            <option value="5000">5 km</option>
            <option value="10000">10 km</option>
            <option value="25000">25 km</option>
            <option value="50000">50 km</option>
          </select>
        </label>

        <label className="block">
          <span>Food Category</span>
          <select
            data-testid="discover-category"
            value={d.categoryId}
            onChange={(e) => d.setCategoryId(e.target.value as FoodCategoryId | "")}
            className="mt-1 w-full border p-2"
          >
            <option value="">All Categories</option>
            {d.categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.displayName}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span>Sort By</span>
          <select
            data-testid="discover-sort"
            value={d.sort}
            onChange={(e) => d.setSort(e.target.value as DiscoverySort)}
            className="mt-1 w-full border p-2"
          >
            <option value="nearest">Nearest First</option>
            <option value="soonest_deadline">Soonest Pickup Deadline</option>
            <option value="newest">Newest Published</option>
          </select>
        </label>

        <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
          <button
            type="button"
            disabled={d.geoBusy}
            onClick={d.useBrowserLocation}
            data-testid="discover-use-location"
            className="border px-2 py-1 text-xs"
          >
            {d.geoBusy ? "Locating..." : "Use My Location"}
          </button>
          <button
            type="button"
            disabled={d.loading}
            onClick={() => void d.refresh()}
            data-testid="discover-refresh"
            className="border px-2 py-1 text-xs"
          >
            Refresh
          </button>
        </div>
      </section>

      {d.error && (
        <p role="alert" data-testid="discover-error" className="border p-2">
          {d.error}
        </p>
      )}
      {d.notice && (
        <div role="status" data-testid="reserve-success" className="flex flex-wrap items-center justify-between gap-2 border p-2">
          <span>{d.notice}</span>
          {d.lastReservation && (
            <Link href="/ngo/reservations" className="underline">
              View Reservation
            </Link>
          )}
        </div>
      )}

      {d.activeReserve && (
        <form
          onSubmit={(e) => void handleReserveSubmit(e)}
          data-testid="reserve-sheet"
          className="space-y-3 border-2 p-3"
        >
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">
              Reserve: {d.activeReserve.donation.title} (Available:{" "}
              {d.activeReserve.donation.availableQuantity} {d.activeReserve.donation.quantityUnit})
            </h2>
            <button
              type="button"
              onClick={d.closeReserveSheet}
              data-testid="reserve-close"
              className="border px-2 py-1 text-xs"
            >
              Close
            </button>
          </header>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <label className="block">
              <span>Quantity ({d.activeReserve.donation.quantityUnit})</span>
              <input
                type="number"
                required
                step="any"
                min="0.001"
                max={d.activeReserve.donation.availableQuantity}
                data-testid="reserve-qty-input"
                value={d.activeReserve.requestedQuantity}
                onChange={(e) => d.updateReserveField("requestedQuantity", e.target.value)}
                className="mt-1 w-full border p-2"
              />
            </label>
            <label className="block">
              <span>Collector Name (optional)</span>
              <input
                type="text"
                data-testid="reserve-collector-name"
                value={d.activeReserve.collectorName}
                onChange={(e) => d.updateReserveField("collectorName", e.target.value)}
                className="mt-1 w-full border p-2"
              />
            </label>
            <label className="block">
              <span>Collector Phone (optional)</span>
              <input
                type="tel"
                data-testid="reserve-collector-phone"
                value={d.activeReserve.collectorPhone}
                onChange={(e) => d.updateReserveField("collectorPhone", e.target.value)}
                className="mt-1 w-full border p-2"
              />
            </label>
          </div>

          <p className="text-xs">
            Retry-safe key: <code data-testid="reserve-idempotency-key">{d.activeReserve.idempotencyKey}</code>
          </p>

          <button
            type="submit"
            disabled={d.reserveBusy}
            data-testid="reserve-submit"
            className="border px-3 py-2 font-medium"
          >
            {d.reserveBusy ? "Submitting Hold..." : "Confirm Reservation"}
          </button>
        </form>
      )}

      {d.loading ? (
        <p>Searching nearby surplus listings...</p>
      ) : d.items.length === 0 ? (
        <p data-testid="discover-empty">No available listings found within this radius.</p>
      ) : (
        <section data-testid="discover-list" className="space-y-3">
          {d.items.map((item) => (
            <article
              key={item.id}
              data-testid={`discover-item-${item.id}`}
              className="space-y-2 border p-3"
            >
              <header className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-semibold">{item.title}</h2>
                <span className="text-xs">
                  {formatDistance(item.distanceMeters)} · {item.areaPublicLabel}, {item.city}
                </span>
              </header>
              <p className="text-xs">
                Food Donor: <strong>{item.donorDisplayName}</strong> · Available:{" "}
                <strong>
                  {item.availableQuantity} / {item.totalQuantity} {item.quantityUnit}
                </strong>
                {item.autoAcceptVerifiedNgos ? " · Instant Accept" : ""}
              </p>
              <p className="text-xs">
                Category: {item.categoryId} · Storage: {item.storageCondition} · Pickup by:{" "}
                {new Date(item.collectionDeadline).toLocaleString()}
              </p>
              {item.allergens.length > 0 && (
                <p className="text-xs">Allergens: {item.allergens.join(", ")}</p>
              )}
              <button
                type="button"
                data-testid={`reserve-open-${item.id}`}
                onClick={() => d.openReserveSheet(item)}
                className="border px-3 py-1 text-xs font-medium"
              >
                Reserve
              </button>
            </article>
          ))}
        </section>
      )}
    </main>
  );
}
