"use client";

import { useState } from "react";
import { canCancelReservation } from "@foodloop/contracts";
import {
  AuthRequiredState,
  Badge,
  Button,
  ButtonLink,
  Card,
  CountUp,
  CountdownPill,
  EmptyState,
  ErrorBanner,
  Input,
  LoadingState,
  NoticeBanner,
  PageBanner,
  Reveal,
  Select,
  Stamp,
  StatusChip,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/hooks/use-auth";
import { useReservations } from "@/hooks/use-reservations";

export default function DonorRequestsPage() {
  const { user, loading: authLoading } = useAuth();
  const res = useReservations("");
  const { showToast } = useToast();
  const [reasons, setReasons] = useState<Record<string, string>>({});

  if (authLoading || res.loading) {
    return <LoadingState label="Loading incoming requests..." cards={2} />;
  }
  if (!user) return <AuthRequiredState message="Sign in as a Food Donor to review NGO reservation requests." />;

  return (
    <main className="overflow-x-clip">
      <PageBanner
        tone="peach"
        badge={<Badge tone="orange">Incoming Queue</Badge>}
        title={
          <>
            Reservation Requests (<CountUp target={res.total} />)
          </>
        }
        subtitle="Accept holds within 15 minutes to unlock your exact pickup address for the verified NGO."
        actions={
          <div className="w-full sm:w-56">
            <Select
              aria-label="Filter reservations by status"
              value={res.statusFilter}
              onChange={(e) => res.setStatusFilter(e.target.value)}
              className="mt-0"
            >
              <option value="">All statuses</option>
              <option value="REQUESTED">Requested (Pending Hold)</option>
              <option value="ACCEPTED">Accepted</option>
              <option value="READY_FOR_PICKUP">Ready for Pickup</option>
              <option value="COMPLETED">Completed</option>
              <option value="DISPUTED">Disputed</option>
              <option value="CANCELLED">Cancelled</option>
              <option value="DECLINED">Declined</option>
              <option value="EXPIRED">Expired</option>
            </Select>
          </div>
        }
      />

      <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
        {res.error && <ErrorBanner message={res.error} />}
        {res.notice && <NoticeBanner>{res.notice}</NoticeBanner>}

        {res.items.length === 0 ? (
          <EmptyState
            title="No reservation requests"
            description="When verified Recipient Organizations claim your published surplus listings, their holds appear here."
            action={
              <ButtonLink href="/donor/listings" variant="gold">
                View My Listings
              </ButtonLink>
            }
          />
        ) : (
          <section className="space-y-4">
            {res.items.map((item, idx) => {
              const busy = res.busyId === item.id;
              const cancellable = canCancelReservation(item.status, item.donorConfirmedHandoverAt);
              return (
                <Reveal key={item.id} delayMs={Math.min(idx * 65, 260)}>
                  <Card
                    as="article"
                    tone={item.status === "REQUESTED" ? "gold" : "cream"}
                    interactive
                    data-testid={`donor-request-${item.id}`}
                    className="space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusChip
                          status={item.status}
                          data-testid={`reservation-status-${item.id}`}
                        />
                        {item.status === "COMPLETED" && (
                          <Stamp label="Completed" tone="avail" size="sm" />
                        )}
                      </div>
                      {item.holdExpiresAt && item.status === "REQUESTED" ? (
                        <CountdownPill targetIso={item.holdExpiresAt} prefix="Hold:" />
                      ) : (
                        <CountdownPill targetIso={item.collectionDeadline} prefix="Pickup:" />
                      )}
                    </div>

                    <div>
                      <h2 className="text-3xl text-ink">
                        {item.donationTitle} — {item.requestedQuantity} {item.quantityUnit}
                      </h2>
                      <p className="mt-1 text-sm font-bold text-ink/80">
                        Recipient Organization: {item.recipientDisplayName}
                        {item.collectorName ? ` · Collector: ${item.collectorName}` : ""}
                        {item.collectorPhone ? ` (${item.collectorPhone})` : ""}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t-2 border-ink/15 pt-3">
                      {item.status === "REQUESTED" && (
                        <>
                          <Button
                            variant="forest"
                            size="sm"
                            disabled={busy}
                            data-testid={`accept-reservation-${item.id}`}
                            onClick={async () => {
                              await res.accept(item.id);
                              showToast("Reservation accepted — pickup address unlocked for NGO");
                            }}
                          >
                            Accept
                          </Button>
                          <Input
                            type="text"
                            placeholder="Decline / cancel reason (optional)"
                            value={reasons[item.id] ?? ""}
                            onChange={(e) =>
                              setReasons((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            className="mt-0 min-h-9 max-w-xs flex-1 py-1 text-xs"
                          />
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={busy}
                            onClick={async () => {
                              await res.decline(item.id, reasons[item.id] || undefined);
                              showToast("Reservation declined and stock released");
                            }}
                          >
                            Decline
                          </Button>
                        </>
                      )}
                      {item.status === "ACCEPTED" && (
                        <Button
                          variant="gold"
                          size="sm"
                          disabled={busy}
                          data-testid={`ready-reservation-${item.id}`}
                          onClick={async () => {
                            await res.markReady(item.id);
                            showToast("Marked ready for pickup");
                          }}
                        >
                          Mark Ready for Pickup
                        </Button>
                      )}
                      {(item.status === "ACCEPTED" ||
                        item.status === "READY_FOR_PICKUP" ||
                        item.status === "COMPLETED" ||
                        item.status === "DISPUTED") && (
                        <ButtonLink
                          href={`/donor/handover/${item.id}`}
                          variant="orange"
                          size="sm"
                          data-testid={`open-handover-${item.id}`}
                        >
                          {item.donorConfirmedHandoverAt
                            ? "Handover Details"
                            : "Confirm Handover (PIN)"}
                        </ButtonLink>
                      )}
                      {cancellable && item.status !== "REQUESTED" && (
                        <Button
                          variant="cream"
                          size="sm"
                          disabled={busy}
                          onClick={async () => {
                            await res.cancel(item.id, reasons[item.id] || undefined);
                            showToast("Reservation cancelled");
                          }}
                        >
                          Cancel
                        </Button>
                      )}
                    </div>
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
