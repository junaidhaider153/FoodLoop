"use client";

import { useState } from "react";
import {
  AuthRequiredState,
  Badge,
  Button,
  ButtonLink,
  Card,
  CountdownPill,
  EmptyState,
  ErrorBanner,
  Input,
  LoadingState,
  NoticeBanner,
  ProgressBar,
  StatusChip,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/hooks/use-auth";
import { useDonorListings } from "@/hooks/use-donor-listings";

export default function DonorListingsPage() {
  const { user, loading: authLoading } = useAuth();
  const dl = useDonorListings();
  const { showToast } = useToast();
  const [withdrawReasons, setWithdrawReasons] = useState<Record<string, string>>({});

  if (authLoading || dl.loading) return <LoadingState label="Loading your listings..." cards={2} />;
  if (!user) return <AuthRequiredState message="Sign in as a Food Donor to manage surplus listings." />;

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:py-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <Badge tone="gold">Food Donor Workspace</Badge>
          <h1 className="text-4xl text-ink sm:text-5xl">My Listings ({dl.listings.length})</h1>
        </div>
        <ButtonLink
          href="/donor/listings/new"
          variant="gold"
          data-testid="new-listing-link"
        >
          + New Surplus Listing
        </ButtonLink>
      </header>

      {dl.error && <ErrorBanner message={dl.error} />}
      {dl.notice && <NoticeBanner>{dl.notice}</NoticeBanner>}

      {dl.listings.length === 0 ? (
        <EmptyState
          title="No surplus listings yet"
          description="Post your first batch in under 45 seconds so verified nearby NGOs can reserve and collect it safely."
          action={
            <ButtonLink href="/donor/listings/new" variant="forest">
              Create your first listing
            </ButtonLink>
          }
        />
      ) : (
        <section className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {dl.listings.map((item) => {
            const avail = Number(item.availableQuantity);
            const total = Number(item.totalQuantity);
            return (
              <Card
                key={item.id}
                as="article"
                tone="cream"
                data-testid={`donor-listing-${item.id}`}
                className="flex flex-col justify-between gap-4"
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
                        Available: {item.availableQuantity} / {item.totalQuantity} {item.quantityUnit}
                      </span>
                      <span>Committed: {item.committedQuantity}</span>
                    </div>
                    <ProgressBar value={avail} max={total} label="Remaining available stock" />
                  </div>

                  <p className="text-xs font-semibold text-ink/75">
                    Pickup by: {new Date(item.collectionDeadline).toLocaleString()} · Safety expiry:{" "}
                    {new Date(item.foodExpiryAt).toLocaleString()}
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
                        showToast(`Published "${item.title}"`);
                      }}
                      className="w-full"
                    >
                      Publish Now
                    </Button>
                  )}
                  {item.status === "PUBLISHED" && (
                    <div className="flex flex-col gap-2">
                      <Input
                        type="text"
                        placeholder="Withdraw reason (min 5 chars)"
                        value={withdrawReasons[item.id] ?? ""}
                        onChange={(e) =>
                          setWithdrawReasons((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        className="mt-0 min-h-10 py-1.5 text-xs"
                      />
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={dl.busy}
                        onClick={async () => {
                          await dl.withdrawListing(item.id, withdrawReasons[item.id] ?? "");
                          showToast(`Withdrew "${item.title}"`);
                        }}
                      >
                        Withdraw Listing
                      </Button>
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </section>
      )}
    </main>
  );
}
