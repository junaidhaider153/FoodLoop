"use client";

import { useState, type FormEvent } from "react";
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
  FieldLabel,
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

export default function NgoReservationsPage() {
  const { user, loading: authLoading } = useAuth();
  const res = useReservations("");
  const { showToast } = useToast();

  const [donationId, setDonationId] = useState("");
  const [requestedQuantity, setRequestedQuantity] = useState("30");
  const [collectorName, setCollectorName] = useState("");
  const [collectorPhone, setCollectorPhone] = useState("");

  if (authLoading || res.loading) {
    return <LoadingState label="Loading your reservations..." cards={2} />;
  }
  if (!user) return <AuthRequiredState message="Sign in as a Recipient Organization to view reservations." />;

  const handleReserve = async (e: FormEvent) => {
    e.preventDefault();
    const created = await res.createReservation({
      donationId: donationId.trim(),
      requestedQuantity: Number(requestedQuantity),
      collectorName: collectorName.trim() || undefined,
      collectorPhone: collectorPhone.trim() || undefined,
    });
    if (created) {
      setDonationId("");
      showToast(`Reserved ${created.requestedQuantity} ${created.quantityUnit}`);
    }
  };

  return (
    <main className="overflow-x-clip">
      <PageBanner
        tone="peach"
        badge={<Badge tone="res">Recipient Organization</Badge>}
        title={
          <>
            My Reservations (<CountUp target={res.total} />)
          </>
        }
        subtitle="Track pending holds, unlock exact donor addresses upon acceptance, and generate driver pickup passes."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ButtonLink href="/ngo/discover" variant="gold" size="sm">
              Discover Nearby
            </ButtonLink>
            <div className="w-44">
              <Select
                aria-label="Filter reservations by status"
                value={res.statusFilter}
                onChange={(e) => res.setStatusFilter(e.target.value)}
                className="mt-0 min-h-9 py-1 text-xs"
              >
                <option value="">All statuses</option>
                <option value="REQUESTED">Requested</option>
                <option value="ACCEPTED">Accepted</option>
                <option value="READY_FOR_PICKUP">Ready for Pickup</option>
                <option value="COMPLETED">Completed</option>
                <option value="DISPUTED">Disputed</option>
                <option value="CANCELLED">Cancelled</option>
                <option value="DECLINED">Declined</option>
                <option value="EXPIRED">Expired</option>
              </Select>
            </div>
          </div>
        }
      />

      <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
        {res.error && <ErrorBanner message={res.error} />}
        {res.notice && <NoticeBanner>{res.notice}</NoticeBanner>}

        {res.items.length === 0 ? (
          <EmptyState
            title="No outgoing reservations yet"
            description="Browse nearby surplus food listings and claim portions with automatic double-booking protection."
            action={
              <ButtonLink href="/ngo/discover" variant="forest" size="lg">
                Find Nearby Surplus
              </ButtonLink>
            }
          />
        ) : (
          <section className="space-y-4">
            {res.items.map((item, idx) => {
              const cancellable = canCancelReservation(item.status, item.donorConfirmedHandoverAt);
              const showPassLink =
                item.status === "ACCEPTED" ||
                item.status === "READY_FOR_PICKUP" ||
                item.status === "COMPLETED" ||
                item.status === "DISPUTED";
              return (
                <Reveal key={item.id} delayMs={Math.min(idx * 65, 260)}>
                  <Card
                    as="article"
                    tone={
                      item.status === "ACCEPTED" || item.status === "READY_FOR_PICKUP"
                        ? "sage"
                        : "cream"
                    }
                    interactive
                    data-testid={`ngo-reservation-${item.id}`}
                    className="space-y-3"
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
                      <p className="mt-1 text-xs font-extrabold text-ink/80">
                        Food Donor: {item.donorDisplayName} · Area:{" "}
                        {item.pickupLocation.areaPublicLabel}, {item.pickupLocation.city}
                      </p>
                    </div>

                    {item.pickupLocation.exactAddress ? (
                      <div className="rounded-[16px] border-2 border-ink bg-gold p-3 text-xs font-bold text-ink">
                        <span className="uppercase tracking-wide">Exact Pickup Address:</span>{" "}
                        {item.pickupLocation.exactAddress}
                        {item.pickupLocation.pickupInstructions
                          ? ` (${item.pickupLocation.pickupInstructions})`
                          : ""}
                      </div>
                    ) : (
                      <p className="rounded-[14px] border border-ink/30 bg-peach px-3 py-2 text-xs font-semibold text-ink/80">
                        Exact street address unlocks once the donor accepts your reservation.
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 border-t-2 border-ink/15 pt-3">
                      {showPassLink && (
                        <ButtonLink
                          href={`/ngo/reservations/${item.id}/pass`}
                          variant="forest"
                          size="sm"
                          data-testid={`open-pass-${item.id}`}
                        >
                          {item.donorConfirmedHandoverAt
                            ? "Confirm Receipt / Details"
                            : "Pickup Pass (QR + PIN)"}
                        </ButtonLink>
                      )}
                      {cancellable && (
                        <Button
                          variant="cream"
                          size="sm"
                          disabled={res.busyId === item.id}
                          data-testid={`cancel-reservation-${item.id}`}
                          onClick={async () => {
                            await res.cancel(item.id, "Cancelled by recipient organization");
                            showToast("Reservation cancelled and stock returned");
                          }}
                        >
                          Cancel Reservation
                        </Button>
                      )}
                    </div>
                  </Card>
                </Reveal>
              );
            })}
          </section>
        )}

        <details className="rounded-[24px] border-[2.5px] border-ink bg-peach p-4 shadow-brutal-sm">
          <summary className="cursor-pointer font-display-heading text-xl text-ink">
            Direct Reserve by Listing UUID (Fallback)
          </summary>
          <form onSubmit={(e) => void handleReserve(e)} className="mt-4 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FieldLabel label="Donation UUID">
                <Input
                  type="text"
                  required
                  value={donationId}
                  onChange={(e) => setDonationId(e.target.value)}
                  placeholder="Paste published listing UUID"
                />
              </FieldLabel>
              <FieldLabel label="Quantity">
                <Input
                  type="number"
                  required
                  step="any"
                  min="0.001"
                  value={requestedQuantity}
                  onChange={(e) => setRequestedQuantity(e.target.value)}
                />
              </FieldLabel>
              <FieldLabel label="Collector Name" hint="Optional">
                <Input
                  type="text"
                  value={collectorName}
                  onChange={(e) => setCollectorName(e.target.value)}
                />
              </FieldLabel>
              <FieldLabel label="Collector Phone" hint="Optional">
                <Input
                  type="tel"
                  value={collectorPhone}
                  onChange={(e) => setCollectorPhone(e.target.value)}
                />
              </FieldLabel>
            </div>
            <Button type="submit" variant="orange" disabled={res.busyId === "create"}>
              {res.busyId === "create" ? "Reserving..." : "Reserve Portions"}
            </Button>
          </form>
        </details>
      </div>
    </main>
  );
}
