"use client";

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
  const { user, loading: authLoading } = useAuth();
  const dl = useDonorListings();
  const triageHook = useExpiryTriage();
  const { showToast } = useToast();
  const [withdrawReasons, setWithdrawReasons] = useState<Record<string, string>>({});

  if (authLoading || dl.loading) return <LoadingState label="Loading your listings..." cards={3} />;
  if (!user) return <AuthRequiredState message="Sign in as a Food Donor to manage surplus listings." />;

  const publishedCount = dl.listings.filter((l) => l.status === "PUBLISHED").length;

  return (
    <main className="overflow-x-clip">
      <PageBanner
        tone="gold"
        badge={<Badge tone="ink">Food Donor Workspace</Badge>}
        title={
          <>
            My Listings (<CountUp target={dl.listings.length} />)
          </>
        }
        subtitle={`${publishedCount} live right now · Row-locked stock updates in real time as verified NGOs reserve portions.`}
        actions={
          <ButtonLink
            href="/donor/listings/new"
            variant="forest"
            size="lg"
            data-testid="new-listing-link"
          >
            + New Surplus Listing
          </ButtonLink>
        }
      />

      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        {dl.error && <ErrorBanner message={dl.error} />}
        {dl.notice && <NoticeBanner>{dl.notice}</NoticeBanner>}

        {dl.listings.length === 0 ? (
          <EmptyState
            title="No surplus listings yet"
            description="Post your first batch in under 45 seconds so verified nearby NGOs can reserve and collect it safely."
            action={
              <ButtonLink href="/donor/listings/new" variant="forest" size="lg">
                Create your first listing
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
                            Available: {item.availableQuantity} / {item.totalQuantity}{" "}
                            {item.quantityUnit}
                          </span>
                          <span>Committed: {item.committedQuantity}</span>
                        </div>
                        <ProgressBar value={avail} max={total} label="Remaining available stock" />
                      </div>

                      <p className="text-xs font-semibold text-ink/75">
                        Pickup by: {new Date(item.collectionDeadline).toLocaleString()} · Safety
                        expiry: {new Date(item.foodExpiryAt).toLocaleString()}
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
                            showToast("Surplus listing published live!");
                          }}
                          className="w-full"
                        >
                          Publish Now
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
                              Expiry-Risk Triage
                            </Button>
                          )}
                          <Input
                            type="text"
                            placeholder="Withdraw reason (min 5 chars)"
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
                              showToast("Listing withdrawn & unhanded-over holds released");
                            }}
                          >
                            Withdraw Listing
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
            ? `Expiry Triage: ${triageHook.activeListing.title}`
            : "Expiry-Risk Triage"
        }
      >
        <div data-testid="expiry-triage-drawer" className="space-y-4">
          {triageHook.loading && <LoadingState label="Analyzing pickup window & nearby NGOs..." cards={1} />}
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
                  Risk: {triageHook.triage.riskLevel}
                </Badge>
                <Badge tone="cream">
                  {triageHook.triage.source === "llm_enriched"
                    ? "AI Enriched (Read-Only)"
                    : "Deterministic Triage"}
                </Badge>
              </div>

              <p className="text-sm font-bold text-ink">{triageHook.triage.summary}</p>

              <div className="grid grid-cols-2 gap-3 text-xs font-extrabold">
                <Card tone="peach" className="p-3 shadow-brutal-sm">
                  <div className="text-ink/70">Window Elapsed</div>
                  <div className="mt-1 font-display text-2xl">
                    {Math.round(triageHook.triage.windowElapsedRatio * 100)}%
                  </div>
                </Card>
                <Card tone="peach" className="p-3 shadow-brutal-sm">
                  <div className="text-ink/70">Unreserved Stock</div>
                  <div className="mt-1 font-display text-2xl">
                    {Math.round(triageHook.triage.unreservedRatio * 100)}%
                  </div>
                </Card>
                <Card tone="sage" className="p-3 shadow-brutal-sm">
                  <div className="text-ink/70">Remaining</div>
                  <div className="mt-1 font-display text-2xl">
                    {triageHook.triage.remainingQuantity} {triageHook.triage.quantityUnit}
                  </div>
                </Card>
                <Card tone="sage" className="p-3 shadow-brutal-sm">
                  <div className="text-ink/70">Verified NGOs (10km)</div>
                  <div className="mt-1 font-display text-2xl">
                    {triageHook.triage.nearbyVerifiedNgoCount}
                  </div>
                </Card>
              </div>

              <div className="space-y-2">
                <h3 className="font-display text-xl uppercase">Suggested Actions</h3>
                {triageHook.triage.recommendations.map((rec) => (
                  <Card key={rec.code} tone="cream" className="p-3 shadow-brutal-sm">
                    <div className="text-sm font-extrabold text-ink">{rec.title}</div>
                    <p className="mt-1 text-xs font-semibold text-ink/80">{rec.detail}</p>
                  </Card>
                ))}
              </div>

              <NoticeBanner>
                Advisory only — FoodLoop never auto-modifies listings or certifies food safety.
              </NoticeBanner>
            </>
          )}
        </div>
      </Drawer>
    </main>
  );
}
