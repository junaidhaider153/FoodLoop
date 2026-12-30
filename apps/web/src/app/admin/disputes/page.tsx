"use client";

import { useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useAdminDisputes } from "@/hooks/use-admin-disputes";

export default function AdminDisputesPage() {
  const { user, loading: authLoading } = useAuth();
  const q = useAdminDisputes("DISPUTED");
  const [finalQuantities, setFinalQuantities] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});

  if (authLoading || q.loading) return <main className="p-4 text-sm">Loading...</main>;
  if (!user || (user.systemRole !== "ADMIN" && user.systemRole !== "SUPER_ADMIN")) {
    return <main className="p-4 text-sm">Admin access required.</main>;
  }

  return (
    <main className="mx-auto max-w-4xl space-y-4 p-4 text-sm">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Admin Dispute Resolution ({q.total})</h1>
        <select
          aria-label="Filter disputes"
          data-testid="disputes-status-filter"
          value={q.statusFilter}
          onChange={(e) => q.setStatusFilter(e.target.value)}
          className="border p-1 text-sm"
        >
          <option value="DISPUTED">Open Disputes</option>
          <option value="ALL">All Disputed History</option>
        </select>
      </header>

      {q.error && (
        <p role="alert" data-testid="disputes-error" className="border p-2">
          {q.error}
        </p>
      )}
      {q.notice && (
        <p role="status" data-testid="disputes-notice" className="border p-2">
          {q.notice}
        </p>
      )}

      {q.items.length === 0 ? (
        <p data-testid="disputes-empty">No disputes found for this filter.</p>
      ) : (
        <section data-testid="disputes-list" className="space-y-4">
          {q.items.map((item) => {
            const busy = q.busyId === item.id;
            const qtyVal =
              finalQuantities[item.id] ?? item.donorReportedQuantity ?? item.requestedQuantity;
            const reasonVal = reasons[item.id] ?? "";
            return (
              <article
                key={item.id}
                data-testid={`dispute-card-${item.id}`}
                className="space-y-3 border p-3"
              >
                <header className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="font-semibold">
                    {item.donationTitle} ({item.requestedQuantity} {item.quantityUnit} reserved)
                  </h2>
                  <span data-testid={`dispute-status-${item.id}`} className="border px-2 py-0.5 text-xs">
                    {item.status}
                  </span>
                </header>

                <p className="text-xs">
                  Food Donor: <strong>{item.donorDisplayName}</strong> · Recipient Organization:{" "}
                  <strong>{item.recipientDisplayName}</strong>
                </p>
                <p className="text-xs">
                  Donor reported handover: <strong>{item.donorReportedQuantity ?? "—"}</strong>{" "}
                  {item.quantityUnit} · Current collected: <strong>{item.collectedQuantity}</strong>{" "}
                  {item.quantityUnit}
                </p>
                {item.decisionReason && (
                  <p className="border p-2 text-xs">
                    <strong>Dispute note:</strong> {item.decisionReason}
                  </p>
                )}

                <div data-testid={`dispute-events-${item.id}`} className="space-y-1 border p-2 text-xs">
                  <p className="font-medium">Immutable Collection Event Timeline</p>
                  <ul className="space-y-1">
                    {item.events.map((ev) => (
                      <li key={ev.id}>
                        <code>{ev.eventType}</code> ({ev.fromStatus ?? "—"} → {ev.toStatus})
                        {ev.observedQuantity ? ` · qty=${ev.observedQuantity}` : ""}
                        {ev.notes ? ` · ${ev.notes}` : ""} ·{" "}
                        {new Date(ev.createdAt).toLocaleString()}
                      </li>
                    ))}
                  </ul>
                </div>

                {item.status === "DISPUTED" && (
                  <div className="space-y-2 border-t pt-2">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <label className="block">
                        <span>Final Verified Quantity ({item.quantityUnit})</span>
                        <input
                          type="number"
                          step="any"
                          min="0.001"
                          max={item.requestedQuantity}
                          data-testid={`dispute-final-qty-${item.id}`}
                          value={qtyVal}
                          onChange={(e) =>
                            setFinalQuantities((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          className="mt-1 w-full border p-1"
                        />
                      </label>
                      <label className="block">
                        <span>Resolution Reason (min 5 chars)</span>
                        <input
                          type="text"
                          data-testid={`dispute-reason-${item.id}`}
                          value={reasonVal}
                          onChange={(e) =>
                            setReasons((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          placeholder="Evidence reviewed & confirmed with both parties"
                          className="mt-1 w-full border p-1"
                        />
                      </label>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy || reasonVal.trim().length < 5}
                        data-testid={`dispute-resolve-complete-${item.id}`}
                        onClick={() =>
                          void q.resolve(item.id, {
                            outcome: "COMPLETED",
                            finalQuantity: Number(qtyVal),
                            reason: reasonVal.trim(),
                          })
                        }
                        className="border px-3 py-1 text-xs font-medium"
                      >
                        Resolve as COMPLETED
                      </button>
                      <button
                        type="button"
                        disabled={busy || reasonVal.trim().length < 5}
                        data-testid={`dispute-resolve-cancel-${item.id}`}
                        onClick={() =>
                          void q.resolve(item.id, {
                            outcome: "CANCELLED",
                            reason: reasonVal.trim(),
                          })
                        }
                        className="border px-3 py-1 text-xs"
                      >
                        Resolve as CANCELLED (Release Stock)
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </section>
      )}
    </main>
  );
}
