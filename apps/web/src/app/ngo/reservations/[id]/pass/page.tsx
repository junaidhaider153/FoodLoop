"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { canIssuePickupPass, canOpenDispute } from "@foodloop/contracts";
import { useAuth } from "@/hooks/use-auth";
import { useHandover } from "@/hooks/use-handover";
import { generateQrMatrix } from "@/lib/qr-svg";

export default function NgoPickupPassPage() {
  const params = useParams<{ id: string }>();
  const reservationId = typeof params?.id === "string" ? params.id : "";
  const { user, loading: authLoading } = useAuth();
  const h = useHandover(reservationId);

  const [receiptQty, setReceiptQty] = useState("");
  const [receiptNotes, setReceiptNotes] = useState("");
  const [disputeReason, setDisputeReason] = useState("");

  const qrMatrix = useMemo(
    () => (h.pass ? generateQrMatrix(h.pass.qrToken) : null),
    [h.pass]
  );

  if (authLoading || h.loading) return <main className="p-4 text-sm">Loading...</main>;
  if (!user) return <main className="p-4 text-sm">Please login first.</main>;
  if (!h.reservation) {
    return (
      <main className="mx-auto max-w-2xl space-y-3 p-4 text-sm">
        <p role="alert">{h.error ?? "Reservation not found."}</p>
        <Link href="/ngo/reservations" className="underline">
          Back to Reservations
        </Link>
      </main>
    );
  }

  const r = h.reservation;
  const passAllowed = canIssuePickupPass(r.status, r.donorConfirmedHandoverAt);
  const canConfirmReceipt =
    Boolean(r.donorConfirmedHandoverAt) &&
    !r.recipientConfirmedReceiptAt &&
    (r.status === "ACCEPTED" || r.status === "READY_FOR_PICKUP");
  const disputeAllowed = canOpenDispute(r.status, r.donorConfirmedHandoverAt);
  const effectiveReceiptQty = receiptQty || r.donorReportedQuantity || r.requestedQuantity;

  const handleReceiptSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await h.confirmRecipientReceipt({
      actualQuantity: Number(effectiveReceiptQty),
      notes: receiptNotes.trim() || undefined,
    });
  };

  const handleDisputeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await h.openDispute(disputeReason.trim());
    if (ok) setDisputeReason("");
  };

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4 text-sm">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Delegated Pickup Pass</h1>
        <Link href="/ngo/reservations" className="border px-2 py-1 text-xs">
          Back to Reservations
        </Link>
      </header>

      {h.error && (
        <p role="alert" data-testid="handover-error" className="border p-2">
          {h.error}
        </p>
      )}
      {h.notice && (
        <p role="status" data-testid="handover-notice" className="border p-2">
          {h.notice}
        </p>
      )}

      <section className="space-y-1 border p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">
            {r.donationTitle} — {r.requestedQuantity} {r.quantityUnit}
          </h2>
          <span data-testid="handover-status" className="border px-2 py-0.5 text-xs font-medium">
            {r.status}
          </span>
        </div>
        <p className="text-xs">
          Food Donor: <strong>{r.donorDisplayName}</strong> · Pickup Deadline:{" "}
          {new Date(r.collectionDeadline).toLocaleString()}
        </p>
        {r.pickupLocation.exactAddress && (
          <p data-testid="pickup-exact-address" className="border p-2 text-xs">
            <strong>Exact Pickup Address:</strong> {r.pickupLocation.exactAddress},{" "}
            {r.pickupLocation.city}
            {r.pickupLocation.pickupInstructions ? ` — ${r.pickupLocation.pickupInstructions}` : ""}
          </p>
        )}
      </section>

      {passAllowed && (
        <section className="space-y-3 border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Single-Use Pickup Code (Driver Needs No Account)</h2>
            <button
              type="button"
              disabled={h.busy}
              data-testid="issue-pickup-pass-btn"
              onClick={() => void h.issuePass()}
              className="border px-3 py-1 font-medium"
            >
              {h.busy ? "Generating..." : h.pass ? "Rotate Pickup Pass" : "Generate Pickup Pass"}
            </button>
          </div>

          {h.pass && (
            <div data-testid="pickup-pass-card" className="space-y-3 border p-3">
              <div>
                <p className="text-xs">6-Digit Fallback PIN (give to donor at pickup):</p>
                <p
                  data-testid="pickup-pass-pin"
                  className="font-mono text-3xl font-bold tracking-widest"
                >
                  {h.pass.fallbackPin}
                </p>
              </div>

              {qrMatrix && (
                <div>
                  <p className="text-xs">Opaque QR Pass (zero PII):</p>
                  <svg
                    data-testid="pickup-pass-qr"
                    role="img"
                    aria-label="Delegated pickup pass QR code"
                    viewBox={`0 0 ${qrMatrix.length + 8} ${qrMatrix.length + 8}`}
                    className="h-44 w-44 border bg-white p-1"
                  >
                    <rect width="100%" height="100%" fill="#ffffff" />
                    {qrMatrix.map((row, rIdx) =>
                      row.map((dark, cIdx) =>
                        dark ? (
                          <rect
                            key={`${rIdx}-${cIdx}`}
                            x={cIdx + 4}
                            y={rIdx + 4}
                            width={1}
                            height={1}
                            fill="#000000"
                          />
                        ) : null
                      )
                    )}
                  </svg>
                </div>
              )}

              <p className="break-all text-xs">
                Token: <code data-testid="pickup-pass-token">{h.pass.qrToken}</code>
              </p>
              <p className="text-xs">
                Valid until: {new Date(h.pass.expiresAt).toLocaleString()}
              </p>

              {h.whatsappShareUrl && (
                <a
                  href={h.whatsappShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="pickup-pass-whatsapp"
                  className="inline-block border px-3 py-1 text-xs font-medium underline"
                >
                  Share Pass to Driver via WhatsApp
                </a>
              )}
            </div>
          )}
        </section>
      )}

      {r.donorConfirmedHandoverAt && (
        <section className="space-y-3 border p-3">
          <h2 className="font-semibold">Step 2: Confirm Food Receipt</h2>
          <p className="text-xs">
            Donor confirmed handover at {new Date(r.donorConfirmedHandoverAt).toLocaleString()}
            {r.donorReportedQuantity
              ? ` — reported quantity: ${r.donorReportedQuantity} ${r.quantityUnit}`
              : ""}
            .
          </p>

          {canConfirmReceipt ? (
            <form onSubmit={(e) => void handleReceiptSubmit(e)} className="space-y-2">
              <label className="block">
                <span>Actual Quantity Received ({r.quantityUnit})</span>
                <input
                  type="number"
                  required
                  step="any"
                  min="0.001"
                  max={r.requestedQuantity}
                  data-testid="recipient-confirm-qty"
                  value={effectiveReceiptQty}
                  onChange={(e) => setReceiptQty(e.target.value)}
                  className="mt-1 w-full border p-2"
                />
              </label>
              <label className="block">
                <span>Receipt Notes (optional)</span>
                <input
                  type="text"
                  data-testid="recipient-confirm-notes"
                  value={receiptNotes}
                  onChange={(e) => setReceiptNotes(e.target.value)}
                  className="mt-1 w-full border p-2"
                />
              </label>
              <button
                type="submit"
                disabled={h.busy}
                data-testid="recipient-confirm-submit"
                className="border px-3 py-2 font-medium"
              >
                {h.busy ? "Confirming..." : "Confirm Receipt & Complete Pickup"}
              </button>
            </form>
          ) : (
            <p className="text-xs">
              Final recorded collected quantity: <strong>{r.collectedQuantity} {r.quantityUnit}</strong>
            </p>
          )}
        </section>
      )}

      {disputeAllowed && (
        <form onSubmit={(e) => void handleDisputeSubmit(e)} className="space-y-2 border p-3">
          <h2 className="font-semibold">Report Handover Issue (Open Dispute)</h2>
          <label className="block">
            <span>Reason (min 10 characters)</span>
            <textarea
              required
              minLength={10}
              data-testid="dispute-reason"
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
              className="mt-1 w-full border p-2"
              rows={2}
            />
          </label>
          <button
            type="submit"
            disabled={h.busy}
            data-testid="dispute-submit"
            className="border px-3 py-1 text-xs"
          >
            Open Dispute
          </button>
        </form>
      )}
    </main>
  );
}
