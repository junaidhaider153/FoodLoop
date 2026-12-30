"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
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
  const t = useTranslations("ngo.discover");
  const { user, loading: authLoading } = useAuth();
  const d = useDiscovery();
  const { showToast } = useToast();

  if (authLoading) return <LoadingState label={t("loading")} cards={3} />;
  if (!user) return <AuthRequiredState message={t("authRequired")} />;

  const handleReserveSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const created = await d.submitReservation();
    if (created) {
      showToast(t("toastReserved", { qty: created.requestedQuantity, unit: created.quantityUnit }));
    }
  };

  return (
    <main className="overflow-x-clip">
      <PageBanner
        tone="sage"
        badge={<Badge tone="avail">{t("badge")}</Badge>}
        title={
          <>
            {t("titlePrefix")} (<CountUp target={d.total} />)
          </>
        }
        subtitle={t("subtitle")}
        actions={
          <ButtonLink href="/ngo/reservations" variant="cream" size="sm">
            {t("myReservations")}
          </ButtonLink>
        }
      />

      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <Card tone="peach" elevated={false} as="section" aria-label={t("titlePrefix")}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <FieldLabel label={t("cityLabel")}>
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
                {d.cityId === "custom" && <option value="custom">{t("currentGps")}</option>}
              </Select>
            </FieldLabel>

            <FieldLabel label={t("radiusLabel")}>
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

            <FieldLabel label={t("categoryLabel")}>
              <Select
                data-testid="discover-category"
                value={d.categoryId}
                onChange={(e) => d.setCategoryId(e.target.value as FoodCategoryId | "")}
              >
                <option value="">{t("allCategories")}</option>
                {d.categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.displayName}
                  </option>
                ))}
              </Select>
            </FieldLabel>

            <FieldLabel label={t("sortLabel")}>
              <Select
                data-testid="discover-sort"
                value={d.sort}
                onChange={(e) => d.setSort(e.target.value as DiscoverySort)}
              >
                <option value="nearest">{t("sortDistance")}</option>
                <option value="soonest_deadline">{t("sortDeadline")}</option>
                <option value="newest">{t("sortNewest")}</option>
              </Select>
            </FieldLabel>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              variant="cream"
              size="sm"
              disabled={d.geoBusy}
              onClick={d.useBrowserLocation}
              data-testid="discover-use-location"
            >
              {d.geoBusy ? t("locating") : t("useMyLocation")}
            </Button>
            <Button
              variant="gold"
              size="sm"
              disabled={d.loading}
              onClick={() => void d.refresh()}
              data-testid="discover-refresh"
            >
              {t("refresh")}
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
                  {t("viewReservation")}
                </Link>
              )}
            </div>
          </NoticeBanner>
        )}

        <Drawer
          open={Boolean(d.activeReserve)}
          onClose={d.closeReserveSheet}
          title={
            d.activeReserve
              ? t("reserveTitle", { title: d.activeReserve.donation.title })
              : t("reserveFallback")
          }
          subtitle={
            d.activeReserve
              ? t("availableSummary", {
                  available: d.activeReserve.donation.availableQuantity,
                  unit: d.activeReserve.donation.quantityUnit,
                  area: d.activeReserve.donation.areaPublicLabel,
                  city: d.activeReserve.donation.city,
                })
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
                label={t("qtyLabel", { unit: d.activeReserve.donation.quantityUnit })}
                hint={t("qtyHint", { max: d.activeReserve.donation.availableQuantity })}
              >
                <Input
                  type="number"
                  dir="ltr"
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
                <FieldLabel label={t("collectorNameLabel")} hint={t("optionalHint")}>
                  <Input
                    type="text"
                    data-testid="reserve-collector-name"
                    value={d.activeReserve.collectorName}
                    onChange={(e) => d.updateReserveField("collectorName", e.target.value)}
                    placeholder={t("collectorNamePlaceholder")}
                  />
                </FieldLabel>
                <FieldLabel label={t("collectorPhoneLabel")} hint={t("optionalHint")}>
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
                {t("retryKeyLabel")}{" "}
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
                  {d.reserveBusy ? t("submittingHold") : t("confirmReservation")}
                </Button>
                <Button
                  type="button"
                  variant="cream"
                  size="lg"
                  onClick={d.closeReserveSheet}
                  data-testid="reserve-close"
                >
                  {t("cancel")}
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
            title={t("emptyTitle")}
            description={t("emptyDesc")}
            data-testid="discover-empty"
            action={
              <Button variant="gold" onClick={() => d.setRadiusMeters(50_000)}>
                {t("expand50km")}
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
                          {item.autoAcceptVerifiedNgos ? t("instantAccept") : t("available")}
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
                            {t("leftCount", {
                              available: item.availableQuantity,
                              total: item.totalQuantity,
                              unit: item.quantityUnit,
                            })}
                          </span>
                          <span>{item.categoryId}</span>
                        </div>
                        <ProgressBar value={avail} max={total} label={item.title} />
                      </div>

                      <p className="text-xs font-semibold text-ink/75">
                        {t("storagePrefix")} {item.storageCondition} · {t("pickupByPrefix")}{" "}
                        {new Date(item.collectionDeadline).toLocaleString()}
                      </p>

                      {item.allergens.length > 0 && (
                        <p className="rounded-[12px] border border-ink/30 bg-peach px-2.5 py-1 text-xs font-bold">
                          {t("allergensPrefix")} {item.allergens.join(", ")}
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
                      {t("reservePortions")}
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
