"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { canOpenDispute } from "@foodloop/contracts";
import { useAuth } from "@/hooks/use-auth";
import { useHandover } from "@/hooks/use-handover";

const KEYPAD_DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

export default function DonorHandoverPage() {
  const params = useParams<{ id: string }>();
  const reservationId = typeof params?.id === "string" ? params.id : "";
  const { user, loading: authLoading } = useAuth();
  const h = useHandover(reservationId);

  const [pin, setPin] = useState("");
  const [qrToken, setQrToken] = useState("");
  const [actualQuantity, setActualQuantity] = useState("");
  const [notes, setNotes] = useState("");
  const [disputeReason, setDisputeReason] = useState("");

  if (authLoading || h.loading) return <main className="p-4 text-sm">Loading...</main>;
  if (!user) return <main className="p-4 text-sm">Please login first.</main>;
  if (!h.reservation) {
    return (
      <main className="mx-auto max-w-2xl space-y-3 p-4 text-sm">
        <p role="alert">{h.error ?? "Reservation not found."}</p>
        <Link href="/donor/requests" className="underline">
          Back to Requests
        </Link>
      </main>
    );
  }

  const r = h.reservation;
  const effectiveQty = actualQuantity || r.requestedQuantity;
  const canConfirmHandover =
    !r.donorConfirmedHandoverAt &&
    (r.status === "ACCEPTED" || r.status === "READY_FOR_PICKUP");
  const disputeAllowed = canOpenDispute(r.status, r.donorConfirmedHandoverAt);

  const appendDigit = (digit: string) => {
    setQrToken("");
    setPin((prev) => (prev.length < 6 ? prev + digit : prev));
  };

  const handleHandoverSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedQr = qrToken.trim();
    const trimmedPin = pin.trim();
    await h.confirmDonorHandover({
      ...(trimmedQr ? { qrToken: trimmedQr } : { fallbackPin: trimmedPin }),
      actualQuantity: Number(effectiveQty),
      notes: notes.trim() || undefined,
    });
  };

  const handleDisputeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await h.openDispute(disputeReason.trim());
    if (ok) setDisputeReason("");
  };

  return (
    <main className="mx-auto max-w-lg space-y-4 p-4 text-sm">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Donor Pickup Handover</h1>
        <Link href="/donor/requests" className="border px-2 py-1 text-xs">
          Back to Requests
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
          Recipient Organization: <strong>{r.recipientDisplayName}</strong>
          {r.collectorName ? ` · Collector: ${r.collectorName}` : ""}
        </p>
      </section>

      {canConfirmHandover ? (
        <form onSubmit={(e) => void handleHandoverSubmit(e)} className="space-y-3 border p-3">
          <h2 className="font-semibold">Step 1: Verify Driver 6-Digit PIN</h2>

          <label className="block">
            <span>6-Digit Pickup PIN</span>
            <input
              type="text"
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              data-testid="donor-pin-input"
              value={pin}
              onChange={(e) => {
                setQrToken("");
                setPin(e.target.value.replace(/\D/g, "").slice(0, 6));
              }}
              placeholder="Enter 6-digit PIN"
              className="mt-1 w-full border p-2 text-center font-mono text-2xl tracking-widest"
            />
          </label>

          <div
            aria-label="PIN numeric keypad"
            data-testid="donor-pin-keypad"
            className="grid grid-cols-3 gap-2"
          >
            {KEYPAD_DIGITS.map((d) => (
              <button
                key={d}
                type="button"
                data-testid={`pin-key-${d}`}
                onClick={() => appendDigit(d)}
                className="border py-3 text-lg font-semibold"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              data-testid="pin-key-clear"
              onClick={() => setPin("")}
              className="border py-3 text-xs"
            >
              Clear
            </button>
            <button
              type="button"
              data-testid="pin-key-0"
              onClick={() => appendDigit("0")}
              className="border py-3 text-lg font-semibold"
            >
              0
            </button>
            <button
              type="button"
              data-testid="pin-key-backspace"
              onClick={() => setPin((prev) => prev.slice(0, -1))}
              className="border py-3 text-xs"
            >
              ⌫
            </button>
          </div>

          <details className="border p-2 text-xs">
            <summary className="cursor-pointer font-medium">
              Or paste QR Pass Token instead of PIN
            </summary>
            <input
              type="text"
              data-testid="donor-qr-input"
              value={qrToken}
              onChange={(e) => {
                setPin("");
                setQrToken(e.target.value);
              }}
              placeholder="Paste opaque QR token"
              className="mt-2 w-full border p-2 font-mono text-xs"
            />
          </details>

          <label className="block">
            <span>Actual Quantity Handed Over ({r.quantityUnit})</span>
            <input
              type="number"
              required
              step="any"
              min="0.001"
              max={r.requestedQuantity}
              data-testid="donor-handover-qty"
              value={effectiveQty}
              onChange={(e) => setActualQuantity(e.target.value)}
              className="mt-1 w-full border p-2"
            />
          </label>

          <label className="block">
            <span>Handover Notes (optional)</span>
            <input
              type="text"
              data-testid="donor-handover-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1 w-full border p-2"
            />
          </label>

          <button
            type="submit"
            disabled={h.busy || (!qrToken.trim() && pin.length !== 6)}
            data-testid="donor-handover-submit"
            className="w-full border px-3 py-2 font-medium"
          >
            {h.busy ? "Verifying..." : "Confirm Handover"}
          </button>
        </form>
      ) : (
        <section className="space-y-1 border p-3 text-xs">
          {r.donorConfirmedHandoverAt ? (
            <>
              <p>
                <strong>Handover confirmed:</strong>{" "}
                {new Date(r.donorConfirmedHandoverAt).toLocaleString()} (reported{" "}
                {r.donorReportedQuantity} {r.quantityUnit}).
              </p>
              <p>
                {r.status === "COMPLETED"
                  ? `Recipient confirmed receipt (${r.collectedQuantity} ${r.quantityUnit}). Pickup complete.`
                  : "Waiting for recipient organization to confirm receipt."}
              </p>
            </>
          ) : (
            <p>Handover confirmation is only available for ACCEPTED or READY_FOR_PICKUP reservations.</p>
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
