"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { canCancelReservation } from "@foodloop/contracts";
import { useAuth } from "@/hooks/use-auth";
import { useReservations } from "@/hooks/use-reservations";

export default function NgoReservationsPage() {
  const { user, loading: authLoading } = useAuth();
  const res = useReservations("");

  const [donationId, setDonationId] = useState("");
  const [requestedQuantity, setRequestedQuantity] = useState("30");
  const [collectorName, setCollectorName] = useState("");
  const [collectorPhone, setCollectorPhone] = useState("");

  if (authLoading || res.loading) return <main className="p-4 text-sm">Loading...</main>;
  if (!user) return <main className="p-4 text-sm">Please login first.</main>;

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
    }
  };

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4 text-sm">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">My Reservations ({res.total})</h1>
        <select
          aria-label="Filter reservations by status"
          value={res.statusFilter}
          onChange={(e) => res.setStatusFilter(e.target.value)}
          className="border p-1 text-sm"
        >
          <option value="">All</option>
          <option value="REQUESTED">Requested</option>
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

      <form onSubmit={(e) => void handleReserve(e)} className="space-y-2 border p-3">
        <h2 className="font-medium">Reserve Surplus Listing by ID (Phase 1 Direct Reserve)</h2>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="block">
            <span>Donation UUID</span>
            <input
              type="text"
              required
              value={donationId}
              onChange={(e) => setDonationId(e.target.value)}
              placeholder="Paste published listing UUID"
              className="mt-1 w-full border p-2"
            />
          </label>
          <label className="block">
            <span>Quantity</span>
            <input
              type="number"
              required
              step="any"
              min="0.001"
              value={requestedQuantity}
              onChange={(e) => setRequestedQuantity(e.target.value)}
              className="mt-1 w-full border p-2"
            />
          </label>
          <label className="block">
            <span>Collector Name (optional)</span>
            <input
              type="text"
              value={collectorName}
              onChange={(e) => setCollectorName(e.target.value)}
              className="mt-1 w-full border p-2"
            />
          </label>
          <label className="block">
            <span>Collector Phone (optional)</span>
            <input
              type="tel"
              value={collectorPhone}
              onChange={(e) => setCollectorPhone(e.target.value)}
              className="mt-1 w-full border p-2"
            />
          </label>
        </div>
        <button
          type="submit"
          disabled={res.busyId === "create"}
          className="border px-3 py-1 font-medium"
        >
          {res.busyId === "create" ? "Reserving..." : "Reserve Portions"}
        </button>
      </form>

      {res.items.length === 0 ? (
        <p>No outgoing reservations yet.</p>
      ) : (
        <section className="space-y-3">
          {res.items.map((item) => {
            const cancellable = canCancelReservation(item.status, item.donorConfirmedHandoverAt);
            return (
              <article key={item.id} data-testid={`ngo-reservation-${item.id}`} className="space-y-2 border p-3">
                <header className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="font-semibold">
                    {item.donationTitle} — {item.requestedQuantity} {item.quantityUnit}
                  </h2>
                  <span data-testid={`reservation-status-${item.id}`} className="text-xs">{item.status}</span>
                </header>
                <p className="text-xs">
                  Food Donor: <strong>{item.donorDisplayName}</strong> · Area:{" "}
                  {item.pickupLocation.areaPublicLabel}, {item.pickupLocation.city}
                </p>
                {item.pickupLocation.exactAddress ? (
                  <p className="border p-2 text-xs">
                    <strong>Exact Pickup Address:</strong> {item.pickupLocation.exactAddress}
                    {item.pickupLocation.pickupInstructions
                      ? ` (${item.pickupLocation.pickupInstructions})`
                      : ""}
                  </p>
                ) : (
                  <p className="text-xs">
                    Exact street address is revealed once the donor accepts your reservation.
                  </p>
                )}
                {item.holdExpiresAt && item.status === "REQUESTED" && (
                  <p className="text-xs">
                    Hold expires: {new Date(item.holdExpiresAt).toLocaleString()}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  {(item.status === "ACCEPTED" ||
                    item.status === "READY_FOR_PICKUP" ||
                    item.status === "COMPLETED" ||
                    item.status === "DISPUTED") && (
                    <Link
                      href={`/ngo/reservations/${item.id}/pass`}
                      data-testid={`open-pass-${item.id}`}
                      className="border px-2 py-1 text-xs font-medium"
                    >
                      {item.donorConfirmedHandoverAt
                        ? "Confirm Receipt / Details"
                        : "Pickup Pass (QR + PIN)"}
                    </Link>
                  )}
                  {cancellable && (
                    <button
                      type="button"
                      disabled={res.busyId === item.id}
                      data-testid={`cancel-reservation-${item.id}`}
                      onClick={() => void res.cancel(item.id, "Cancelled by recipient organization")}
                      className="border px-2 py-1 text-xs"
                    >
                      Cancel Reservation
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
