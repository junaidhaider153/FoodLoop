"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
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
  Input,
  LoadingState,
  NoticeBanner,
  PageBanner,
  ProgressBar,
  Reveal,
  StatusChip,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/hooks/use-auth";
import { useDonorListings } from "@/hooks/use-donor-listings";
import { useExpiryTriage } from "@/hooks/use-expiry-triage";

export default function DonorListingsPage() {
  const t = useTranslations("donor.listings");
  const { user, loading: authLoading } = useAuth();
  const dl = useDonorListings();
  const triageHook = useExpiryTriage();
  const { showToast } = useToast();
  const [withdrawReasons, setWithdrawReasons] = useState<Record<string, string>>({});

  if (authLoading || dl.loading) return <LoadingState label={t("loading")} cards={3} />;
  if (!user) return <AuthRequiredState message={t("authRequired")} />;

  const publishedCount = dl.listings.filter((l) => l.status === "PUBLISHED").length;

  return (
    <main className="overflow-x-clip">
      <PageBanner
        tone="gold"
        badge={<Badge tone="ink">{t("badge")}</Badge>}
        title={
          <>
            {t("titlePrefix")} (<CountUp target={dl.listings.length} />)
          </>
        }
        subtitle={t("subtitle", { count: publishedCount })}
        actions={
          <ButtonLink
            href="/donor/listings/new"
            variant="forest"
            size="lg"
            data-testid="new-listing-link"
          >
            {t("newListingCta")}
          </ButtonLink>
        }
      />

      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        {dl.error && <ErrorBanner message={dl.error} />}
        {dl.notice && <NoticeBanner>{dl.notice}</NoticeBanner>}

        {dl.listings.length === 0 ? (
          <EmptyState
            title={t("emptyTitle")}
            description={t("emptyDesc")}
            action={
              <ButtonLink href="/donor/listings/new" variant="forest" size="lg">
                {t("emptyCta")}
              </ButtonLink>
            }
          />
        ) : (
          <section className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {dl.listings.map((item, idx) => {
              const avail = Number(item.availableQuantity);
              const total = Number(item.totalQuantity);
              return (
                <Reveal key={item.id} delayMs={Math.min(idx * 70, 280)}>
                  <Card
                    as="article"
                    tone="cream"
                    interactive
                    data-testid={`donor-listing-${item.id}`}
                    className="flex h-full flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <StatusChip
                          status={item.status}
                          data-testid={`donor-listing-status-${item.id}`}
                        />
                        {item.status === "PUBLISHED" && (
                          <CountdownPill targetIso={item.collectionDeadline} />
                        )}
                      </div>

                      <div>
                        <h2 className="text-3xl text-ink">{item.title}</h2>
                        <p className="mt-1 text-xs font-bold text-ink/75">
                          {item.categoryId} · {item.storageCondition}
                        </p>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-extrabold">
                          <span>
                            {t("available", {
                              available: item.availableQuantity,
                              total: item.totalQuantity,
                              unit: item.quantityUnit,
                            })}
                          </span>
                          <span>{t("committed", { committed: item.committedQuantity })}</span>
                        </div>
                        <ProgressBar value={avail} max={total} label={item.title} />
                      </div>

                      <p className="text-xs font-semibold text-ink/75">
                        {t("pickupBy")} {new Date(item.collectionDeadline).toLocaleString()} ·{" "}
                        {t("safetyExpiry")} {new Date(item.foodExpiryAt).toLocaleString()}
                      </p>
                    </div>

                    <div className="space-y-2 border-t-2 border-ink/15 pt-3">
                      {item.status === "DRAFT" && (
                        <Button
                          variant="forest"
                          size="sm"
                          disabled={dl.busy}
                          onClick={async () => {
                            await dl.publishDraft(item.id);
                            showToast(t("toastPublished"));
                          }}
                          className="w-full"
                        >
                          {t("publishNow")}
                        </Button>
                      )}
                      {item.status === "PUBLISHED" && (
                        <div className="flex flex-col gap-2">
                          {triageHook.aiStatus?.effectiveEnabled && (
                            <Button
                              type="button"
                              variant="gold"
                              size="sm"
                              data-testid={`triage-listing-${item.id}`}
                              onClick={() => void triageHook.openForListing(item)}
                            >
                              {t("triageBtn")}
                            </Button>
                          )}
                          <Input
                            type="text"
                            placeholder={t("withdrawPlaceholder")}
                            value={withdrawReasons[item.id] ?? ""}
                            onChange={(e) =>
                              setWithdrawReasons((prev) => ({
                                ...prev,
                                [item.id]: e.target.value,
                              }))
                            }
                            className="mt-0 min-h-10 py-1.5 text-xs"
                          />
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={dl.busy}
                            onClick={async () => {
                              await dl.withdrawListing(item.id, withdrawReasons[item.id] ?? "");
                              showToast(t("toastWithdrawn"));
                            }}
                          >
                            {t("withdrawBtn")}
                          </Button>
                        </div>
                      )}
                    </div>
                  </Card>
                </Reveal>
              );
            })}
          </section>
        )}
      </div>

      <Drawer
        open={triageHook.activeListing !== null}
        onClose={triageHook.close}
        title={
          triageHook.activeListing
            ? t("triageDrawerTitle", { title: triageHook.activeListing.title })
            : t("triageDrawerDefault")
        }
      >
        <div data-testid="expiry-triage-drawer" className="space-y-4">
          {triageHook.loading && <LoadingState label={t("triageLoading")} cards={1} />}
          {triageHook.error && <ErrorBanner message={triageHook.error} />}
          {triageHook.triage && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  tone={
                    triageHook.triage.riskLevel === "HIGH"
                      ? "urgent"
                      : triageHook.triage.riskLevel === "MEDIUM"
                        ? "gold"
                        : "sage"
                  }
                >
                  {t("riskBadge", { level: triageHook.triage.riskLevel })}
                </Badge>
                <Badge tone="cream">
                  {triageHook.triage.source === "llm_enriched" ? t("sourceAi") : t("sourceDet")}
                </Badge>
              </div>

              <p className="text-sm font-bold text-ink">{triageHook.triage.summary}</p>

              <div className="grid grid-cols-2 gap-3 text-xs font-extrabold">
                <Card tone="peach" className="p-3 shadow-brutal-sm">
                  <div className="text-ink/70">{t("windowElapsed")}</div>
                  <div dir="ltr" className="mt-1 inline-block font-display text-2xl">
                    {Math.round(triageHook.triage.windowElapsedRatio * 100)}%
                  </div>
                </Card>
                <Card tone="peach" className="p-3 shadow-brutal-sm">
                  <div className="text-ink/70">{t("unreservedStock")}</div>
                  <div dir="ltr" className="mt-1 inline-block font-display text-2xl">
                    {Math.round(triageHook.triage.unreservedRatio * 100)}%
                  </div>
                </Card>
                <Card tone="sage" className="p-3 shadow-brutal-sm">
                  <div className="text-ink/70">{t("remaining")}</div>
                  <div dir="ltr" className="mt-1 inline-block font-display text-2xl">
                    {triageHook.triage.remainingQuantity} {triageHook.triage.quantityUnit}
                  </div>
                </Card>
                <Card tone="sage" className="p-3 shadow-brutal-sm">
                  <div className="text-ink/70">{t("verifiedNgos")}</div>
                  <div dir="ltr" className="mt-1 inline-block font-display text-2xl">
                    {triageHook.triage.nearbyVerifiedNgoCount}
                  </div>
                </Card>
              </div>

              <div className="space-y-2">
                <h3 className="font-display text-xl uppercase">{t("suggestedActions")}</h3>
                {triageHook.triage.recommendations.map((rec) => (
                  <Card key={rec.code} tone="cream" className="p-3 shadow-brutal-sm">
                    <div className="text-sm font-extrabold text-ink">{rec.title}</div>
                    <p className="mt-1 text-xs font-semibold text-ink/80">{rec.detail}</p>
                  </Card>
                ))}
              </div>

              <NoticeBanner>{t("advisoryNotice")}</NoticeBanner>
            </>
          )}
        </div>
      </Drawer>
    </main>
  );
}
