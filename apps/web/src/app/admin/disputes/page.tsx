"use client";

import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  CountUp,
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
import { useAdminDisputes } from "@/hooks/use-admin-disputes";
import { useAuth } from "@/hooks/use-auth";

export default function AdminDisputesPage() {
  const { user, loading: authLoading } = useAuth();
  const q = useAdminDisputes("DISPUTED");
  const { showToast } = useToast();
  const [finalQuantities, setFinalQuantities] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});

  if (authLoading || q.loading) return <LoadingState label="Loading disputes..." cards={2} />;
  if (!user || (user.systemRole !== "ADMIN" && user.systemRole !== "SUPER_ADMIN")) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-12">
        <Card tone="peach" className="space-y-3 shadow-brutal-xl">
          <Badge tone="urgent">Restricted</Badge>
          <h1 className="text-4xl text-ink">Admin Dispute Resolution</h1>
          <p className="text-sm font-semibold text-ink/80">Admin access required.</p>
        </Card>
      </main>
    );
  }

  return (
    <main className="overflow-x-clip">
      <PageBanner
        tone="orange"
        badge={<Badge tone="ink">Two-Party Reconciliation</Badge>}
        title={
          <>
            Dispute Resolution (<CountUp target={q.total} />)
          </>
        }
        subtitle="Inspect immutable handover timelines and settle stock cleanly as COMPLETED or CANCELLED."
        actions={
          <div className="w-full sm:w-52">
            <Select
              aria-label="Filter disputes"
              data-testid="disputes-status-filter"
              value={q.statusFilter}
              onChange={(e) => q.setStatusFilter(e.target.value)}
              className="mt-0"
            >
              <option value="DISPUTED">Open Disputes</option>
              <option value="ALL">All Disputed History</option>
            </Select>
          </div>
        }
      />

      <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
        {q.error && <ErrorBanner message={q.error} data-testid="disputes-error" />}
        {q.notice && <NoticeBanner data-testid="disputes-notice">{q.notice}</NoticeBanner>}

        {q.items.length === 0 ? (
          <EmptyState
            title="No disputes found"
            description="Quantity mismatches or 24-hour unconfirmed handovers appear here with their full append-only event log."
            data-testid="disputes-empty"
          />
        ) : (
          <section data-testid="disputes-list" className="space-y-5">
            {q.items.map((item, idx) => {
              const busy = q.busyId === item.id;
              const qtyVal =
                finalQuantities[item.id] ?? item.donorReportedQuantity ?? item.requestedQuantity;
              const reasonVal = reasons[item.id] ?? "";
              return (
                <Reveal key={item.id} delayMs={Math.min(idx * 65, 260)}>
                  <Card
                    as="article"
                    tone={item.status === "DISPUTED" ? "peach" : "cream"}
                    interactive
                    data-testid={`dispute-card-${item.id}`}
                    className="space-y-4"
                  >
                    <header className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-3xl text-ink">
                        {item.donationTitle} ({item.requestedQuantity} {item.quantityUnit} reserved)
                      </h2>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusChip status={item.status} data-testid={`dispute-status-${item.id}`} />
                        {item.status === "COMPLETED" && (
                          <Stamp label="Resolved" tone="avail" size="sm" />
                        )}
                      </div>
                    </header>

                    <div className="grid grid-cols-1 gap-2 rounded-[16px] border-2 border-ink bg-cream p-3 text-xs font-bold sm:grid-cols-2">
                      <p>
                        Food Donor: <span className="text-forest">{item.donorDisplayName}</span>
                      </p>
                      <p>
                        Recipient Org: <span className="text-res">{item.recipientDisplayName}</span>
                      </p>
                      <p>
                        Donor reported handover: <strong>{item.donorReportedQuantity ?? "—"}</strong>{" "}
                        {item.quantityUnit}
                      </p>
                      <p>
                        Current collected: <strong>{item.collectedQuantity}</strong>{" "}
                        {item.quantityUnit}
                      </p>
                    </div>

                    {item.decisionReason && (
                      <p className="rounded-[14px] border-2 border-ink bg-gold p-3 text-xs font-bold">
                        <strong className="uppercase">Dispute Note:</strong> {item.decisionReason}
                      </p>
                    )}

                    <div
                      data-testid={`dispute-events-${item.id}`}
                      className="space-y-2 rounded-[16px] border-2 border-ink bg-cream p-3 text-xs"
                    >
                      <p className="font-extrabold uppercase tracking-wide text-ink/75">
                        Immutable Collection Event Timeline
                      </p>
                      <ul className="space-y-1.5 font-semibold">
                        {item.events.map((ev) => (
                          <li key={ev.id} className="border-l-4 border-forest pl-2.5">
                            <code className="font-extrabold">{ev.eventType}</code> (
                            {ev.fromStatus ?? "—"} → {ev.toStatus})
                            {ev.observedQuantity ? ` · qty=${ev.observedQuantity}` : ""}
                            {ev.notes ? ` · ${ev.notes}` : ""} ·{" "}
                            {new Date(ev.createdAt).toLocaleString()}
                          </li>
                        ))}
                      </ul>
                    </div>

                    {item.status === "DISPUTED" && (
                      <div className="space-y-3 border-t-2 border-ink/15 pt-4">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <FieldLabel label={`Final Verified Quantity (${item.quantityUnit})`}>
                            <Input
                              type="number"
                              step="any"
                              min="0.001"
                              max={item.requestedQuantity}
                              data-testid={`dispute-final-qty-${item.id}`}
                              value={qtyVal}
                              onChange={(e) =>
                                setFinalQuantities((prev) => ({
                                  ...prev,
                                  [item.id]: e.target.value,
                                }))
                              }
                            />
                          </FieldLabel>
                          <FieldLabel label="Resolution Reason" hint="Min 5 chars">
                            <Input
                              type="text"
                              data-testid={`dispute-reason-${item.id}`}
                              value={reasonVal}
                              onChange={(e) =>
                                setReasons((prev) => ({ ...prev, [item.id]: e.target.value }))
                              }
                              placeholder="Evidence reviewed with both parties"
                            />
                          </FieldLabel>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="forest"
                            size="sm"
                            disabled={busy || reasonVal.trim().length < 5}
                            data-testid={`dispute-resolve-complete-${item.id}`}
                            onClick={async () => {
                              const ok = await q.resolve(item.id, {
                                outcome: "COMPLETED",
                                finalQuantity: Number(qtyVal),
                                reason: reasonVal.trim(),
                              });
                              if (ok) showToast("Dispute resolved as COMPLETED");
                            }}
                          >
                            Resolve as COMPLETED
                          </Button>
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={busy || reasonVal.trim().length < 5}
                            data-testid={`dispute-resolve-cancel-${item.id}`}
                            onClick={async () => {
                              const ok = await q.resolve(item.id, {
                                outcome: "CANCELLED",
                                reason: reasonVal.trim(),
                              });
                              if (ok) showToast("Dispute resolved as CANCELLED & stock released");
                            }}
                          >
                            Resolve as CANCELLED (Release Stock)
                          </Button>
                        </div>
                      </div>
                    )}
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
