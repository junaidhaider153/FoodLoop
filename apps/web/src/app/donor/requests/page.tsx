"use client";

import Link from "next/link";
import { useState } from "react";
import { canCancelReservation } from "@foodloop/contracts";
import { useAuth } from "@/hooks/use-auth";
import { useReservations } from "@/hooks/use-reservations";

export default function DonorRequestsPage() {
  const { user, loading: authLoading } = useAuth();
  const res = useReservations("");
  const [reasons, setReasons] = useState<Record<string, string>>({});

  if (authLoading || res.loading) return <main className="p-4 text-sm">Loading...</main>;
  if (!user) return <main className="p-4 text-sm">Please login first.</main>;

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4 text-sm">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Incoming Reservation Requests ({res.total})</h1>
        <select
          aria-label="Filter reservations by status"
          value={res.statusFilter}
          onChange={(e) => res.setStatusFilter(e.target.value)}
          className="border p-1 text-sm"
        >
          <option value="">All</option>
          <option value="REQUESTED">Requested (Pending Hold)</option>
          <option value="ACCEPTED">Accepted</option>
          <option value="READY_FOR_PICKUP">Ready for Pickup</option>
          <option value="COMPLETED">Completed</option>
          <option value="CANCELLED">Cancelled</option>
          <option value="DECLINED">Declined</option>
          <option value="EXPIRED">Expired</option>
        </select>
      </header>

      {res.error && <p role="alert" className="border p-2">{res.error}</p>}
      {res.notice && <p role="status" className="border p-2">{res.notice}</p>}

      {res.items.length === 0 ? (
        <p>No reservation requests found.</p>
      ) : (
        <section className="space-y-3">
          {res.items.map((item) => {
            const busy = res.busyId === item.id;
            const cancellable = canCancelReservation(item.status, item.donorConfirmedHandoverAt);
            return (
              <article key={item.id} data-testid={`donor-request-${item.id}`} className="space-y-2 border p-3">
                <header className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="font-semibold">
                    {item.donationTitle} — {item.requestedQuantity} {item.quantityUnit}
                  </h2>
                  <span data-testid={`reservation-status-${item.id}`} className="text-xs">{item.status}</span>
                </header>
                <p className="text-xs">
                  Recipient Organization: <strong>{item.recipientDisplayName}</strong>
                  {item.collectorName ? ` · Collector: ${item.collectorName}` : ""}
                  {item.collectorPhone ? ` (${item.collectorPhone})` : ""}
                </p>
                {item.holdExpiresAt && item.status === "REQUESTED" && (
                  <p className="text-xs">
                    Hold expires: {new Date(item.holdExpiresAt).toLocaleString()}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {item.status === "REQUESTED" && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        data-testid={`accept-reservation-${item.id}`}
                        onClick={() => void res.accept(item.id)}
                        className="border px-2 py-1 text-xs font-medium"
                      >
                        Accept
                      </button>
                      <input
                        type="text"
                        placeholder="Decline / cancel reason (optional)"
                        value={reasons[item.id] ?? ""}
                        onChange={(e) =>
                          setReasons((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        className="border p-1 text-xs"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void res.decline(item.id, reasons[item.id] || undefined)}
                        className="border px-2 py-1 text-xs"
                      >
                        Decline
                      </button>
                    </>
                  )}
                  {item.status === "ACCEPTED" && (
                    <button
                      type="button"
                      disabled={busy}
                      data-testid={`ready-reservation-${item.id}`}
                      onClick={() => void res.markReady(item.id)}
                      className="border px-2 py-1 text-xs font-medium"
                    >
                      Mark Ready for Pickup
                    </button>
                  )}
                  {(item.status === "ACCEPTED" ||
                    item.status === "READY_FOR_PICKUP" ||
                    item.status === "COMPLETED" ||
                    item.status === "DISPUTED") && (
                    <Link
                      href={`/donor/handover/${item.id}`}
                      data-testid={`open-handover-${item.id}`}
                      className="border px-2 py-1 text-xs font-medium"
                    >
                      {item.donorConfirmedHandoverAt ? "Handover Details" : "Confirm Handover (PIN)"}
                    </Link>
                  )}
                  {cancellable && item.status !== "REQUESTED" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void res.cancel(item.id, reasons[item.id] || undefined)}
                      className="border px-2 py-1 text-xs"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}
    </main>
  );
}
