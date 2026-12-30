"use client";

import Link from "next/link";
import type { FormEvent } from "react";
import type { FoodCategoryId } from "@foodloop/contracts";
import {
  AuthRequiredState,
  Badge,
  Button,
  ButtonLink,
  Card,
  CountUp,
  CountdownPill,
  Drawer,
  EmptyState,
  ErrorBanner,
  FieldLabel,
  Input,
  LoadingState,
  NoticeBanner,
  PageBanner,
  ProgressBar,
  Reveal,
  Select,
  SkeletonCard,
  useToast,
} from "@/components/ui";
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
  const { showToast } = useToast();

  if (authLoading) return <LoadingState label="Loading nearby surplus..." cards={3} />;
  if (!user) {
    return (
      <AuthRequiredState message="Sign in as a verified Recipient Organization to discover nearby surplus food." />
    );
  }

  const handleReserveSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const created = await d.submitReservation();
    if (created) {
      showToast(`Reserved ${created.requestedQuantity} ${created.quantityUnit}!`);
    }
  };

  return (
    <main className="overflow-x-clip">
      <PageBanner
        tone="sage"
        badge={<Badge tone="avail">~400m Fuzzed PostGIS Discovery</Badge>}
        title={
          <>
            Nearby Surplus (<CountUp target={d.total} />)
          </>
        }
        subtitle="Neighborhood areas shown are approximate for donor privacy. Exact street address unlocks immediately after donor acceptance."
        actions={
          <ButtonLink href="/ngo/reservations" variant="cream" size="sm">
            My Reservations
          </ButtonLink>
        }
      />

      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <Card tone="peach" elevated={false} as="section" aria-label="Discovery filters">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <FieldLabel label="City / Area">
              <Select
                data-testid="discover-city"
                value={d.cityId}
                onChange={(e) => d.selectCity(e.target.value)}
              >
                {PUNJAB_CITY_PRESETS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
                {d.cityId === "custom" && <option value="custom">Current GPS Location</option>}
              </Select>
            </FieldLabel>

            <FieldLabel label="Search Radius">
              <Select
                data-testid="discover-radius"
                value={String(d.radiusMeters)}
                onChange={(e) => d.setRadiusMeters(Number(e.target.value))}
              >
                <option value="2000">2 km</option>
                <option value="5000">5 km</option>
                <option value="10000">10 km</option>
                <option value="25000">25 km</option>
                <option value="50000">50 km</option>
              </Select>
            </FieldLabel>

            <FieldLabel label="Food Category">
              <Select
                data-testid="discover-category"
                value={d.categoryId}
                onChange={(e) => d.setCategoryId(e.target.value as FoodCategoryId | "")}
              >
                <option value="">All Categories</option>
                {d.categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.displayName}
                  </option>
                ))}
              </Select>
            </FieldLabel>

            <FieldLabel label="Sort By">
              <Select
                data-testid="discover-sort"
                value={d.sort}
                onChange={(e) => d.setSort(e.target.value as DiscoverySort)}
              >
                <option value="nearest">Nearest First</option>
                <option value="soonest_deadline">Soonest Pickup Deadline</option>
                <option value="newest">Newest Published</option>
              </Select>
            </FieldLabel>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              variant="cream"
              size="sm"
              disabled={d.geoBusy}
              onClick={d.useBrowserLocation}
              data-testid="discover-use-location"
            >
              {d.geoBusy ? "Locating..." : "Use My Location"}
            </Button>
            <Button
              variant="gold"
              size="sm"
              disabled={d.loading}
              onClick={() => void d.refresh()}
              data-testid="discover-refresh"
            >
              Refresh
            </Button>
          </div>
        </Card>

        {d.error && !d.activeReserve && (
          <ErrorBanner message={d.error} data-testid="discover-error" />
        )}

        {d.notice && (
          <NoticeBanner data-testid="reserve-success">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{d.notice}</span>
              {d.lastReservation && (
                <Link href="/ngo/reservations" className="underline">
                  View Reservation
                </Link>
              )}
            </div>
          </NoticeBanner>
        )}

        <Drawer
          open={Boolean(d.activeReserve)}
          onClose={d.closeReserveSheet}
          title={d.activeReserve ? `Reserve: ${d.activeReserve.donation.title}` : "Reserve"}
          subtitle={
            d.activeReserve
              ? `Available: ${d.activeReserve.donation.availableQuantity} ${d.activeReserve.donation.quantityUnit} · ${d.activeReserve.donation.areaPublicLabel}, ${d.activeReserve.donation.city}`
              : undefined
          }
        >
          {d.activeReserve && (
            <form
              onSubmit={(e) => void handleReserveSubmit(e)}
              data-testid="reserve-sheet"
              className="space-y-4"
            >
              {d.error && <ErrorBanner message={d.error} data-testid="discover-error" />}

              <FieldLabel
                label={`Quantity (${d.activeReserve.donation.quantityUnit})`}
                hint={`Max ${d.activeReserve.donation.availableQuantity}`}
              >
                <Input
                  type="number"
                  required
                  step="any"
                  min="0.001"
                  max={d.activeReserve.donation.availableQuantity}
                  data-testid="reserve-qty-input"
                  value={d.activeReserve.requestedQuantity}
                  onChange={(e) => d.updateReserveField("requestedQuantity", e.target.value)}
                />
              </FieldLabel>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FieldLabel label="Collector Name" hint="Optional">
                  <Input
                    type="text"
                    data-testid="reserve-collector-name"
                    value={d.activeReserve.collectorName}
                    onChange={(e) => d.updateReserveField("collectorName", e.target.value)}
                    placeholder="Driver / volunteer"
                  />
                </FieldLabel>
                <FieldLabel label="Collector Phone" hint="Optional">
                  <Input
                    type="tel"
                    dir="ltr"
                    data-testid="reserve-collector-phone"
                    value={d.activeReserve.collectorPhone}
                    onChange={(e) => d.updateReserveField("collectorPhone", e.target.value)}
                    placeholder="+92300..."
                  />
                </FieldLabel>
              </div>

              <div className="rounded-[14px] border-2 border-ink bg-peach px-3 py-2 text-xs font-bold">
                Retry-safe key (kept across network retries):{" "}
                <code dir="ltr" data-testid="reserve-idempotency-key" className="break-all font-mono">
                  {d.activeReserve.idempotencyKey}
                </code>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="submit"
                  variant="forest"
                  size="lg"
                  disabled={d.reserveBusy}
                  data-testid="reserve-submit"
                  className="flex-1"
                >
                  {d.reserveBusy ? "Submitting Hold..." : "Confirm Reservation"}
                </Button>
                <Button
                  type="button"
                  variant="cream"
                  size="lg"
                  onClick={d.closeReserveSheet}
                  data-testid="reserve-close"
                >
                  Cancel
                </Button>
              </div>
            </form>
          )}
        </Drawer>

        {d.loading ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            <SkeletonCard tone="cream" />
            <SkeletonCard tone="sage" />
            <SkeletonCard tone="peach" />
          </div>
        ) : d.items.length === 0 ? (
          <EmptyState
            title="No listings in this radius"
            description="Try expanding your search radius or switching city presets to check nearby verified donors."
            data-testid="discover-empty"
            action={
              <Button variant="gold" onClick={() => d.setRadiusMeters(50_000)}>
                Expand to 50 km
              </Button>
            }
          />
        ) : (
          <section
            data-testid="discover-list"
            className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3"
          >
            {d.items.map((item, idx) => {
              const avail = Number(item.availableQuantity);
              const total = Number(item.totalQuantity);
              return (
                <Reveal key={item.id} delayMs={Math.min(idx * 65, 260)}>
                  <Card
                    as="article"
                    tone="cream"
                    interactive
                    data-testid={`discover-item-${item.id}`}
                    className="flex h-full flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge tone={item.autoAcceptVerifiedNgos ? "gold" : "avail"}>
                          {item.autoAcceptVerifiedNgos ? "Instant Accept" : "Available"}
                        </Badge>
                        <CountdownPill targetIso={item.collectionDeadline} />
                      </div>

                      <div>
                        <h2 className="text-3xl text-ink">{item.title}</h2>
                        <p className="mt-1 text-xs font-extrabold text-forest">
                          {item.donorDisplayName} ·{" "}
                          <span dir="ltr" className="inline-block">
                            {formatDistance(item.distanceMeters)}
                          </span>{" "}
                          · {item.areaPublicLabel}, {item.city}
                        </p>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-extrabold">
                          <span>
                            {item.availableQuantity} / {item.totalQuantity} {item.quantityUnit} left
                          </span>
                          <span>{item.categoryId}</span>
                        </div>
                        <ProgressBar value={avail} max={total} label="Remaining portions" />
                      </div>

                      <p className="text-xs font-semibold text-ink/75">
                        Storage: {item.storageCondition} · Pickup by{" "}
                        {new Date(item.collectionDeadline).toLocaleString()}
                      </p>

                      {item.allergens.length > 0 && (
                        <p className="rounded-[12px] border border-ink/30 bg-peach px-2.5 py-1 text-xs font-bold">
                          Allergens: {item.allergens.join(", ")}
                        </p>
                      )}
                    </div>

                    <Button
                      variant="orange"
                      size="md"
                      data-testid={`reserve-open-${item.id}`}
                      onClick={() => d.openReserveSheet(item)}
                      className="w-full"
                    >
                      Reserve Portions
                    </Button>
                  </Card>
                </Reveal>
              );
            })}
          </section>
        )}
      </div>
    </main>
  );
}
