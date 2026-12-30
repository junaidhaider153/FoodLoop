"use client";

import { useParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { canOpenDispute } from "@foodloop/contracts";
import {
  AuthRequiredState,
  Badge,
  Button,
  ButtonLink,
  Card,
  ErrorBanner,
  ErrorState,
  FieldLabel,
  Input,
  LoadingState,
  NoticeBanner,
  PageBanner,
  Reveal,
  Stamp,
  StatusChip,
  Textarea,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/hooks/use-auth";
import { useHandover } from "@/hooks/use-handover";

const KEYPAD_DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

export default function DonorHandoverPage() {
  const params = useParams<{ id: string }>();
  const reservationId = typeof params?.id === "string" ? params.id : "";
  const { user, loading: authLoading } = useAuth();
  const h = useHandover(reservationId);
  const { showToast } = useToast();

  const [pin, setPin] = useState("");
  const [qrToken, setQrToken] = useState("");
  const [actualQuantity, setActualQuantity] = useState("");
  const [notes, setNotes] = useState("");
  const [disputeReason, setDisputeReason] = useState("");

  if (authLoading || h.loading) return <LoadingState label="Loading handover details..." cards={1} />;
  if (!user) return <AuthRequiredState message="Sign in as the Food Donor to confirm pickup handover." />;
  if (!h.reservation) {
    return (
      <ErrorState
        title="Reservation not found"
        message={h.error ?? "We could not load this reservation."}
        backHref="/donor/requests"
        backLabel="Back to Requests"
      />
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
    const res = await h.confirmDonorHandover({
      ...(trimmedQr ? { qrToken: trimmedQr } : { fallbackPin: trimmedPin }),
      actualQuantity: Number(effectiveQty),
      notes: notes.trim() || undefined,
    });
    if (res) {
      showToast("Donor handover confirmed! Waiting for NGO receipt.");
    }
  };

  const handleDisputeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await h.openDispute(disputeReason.trim());
    if (ok) {
      setDisputeReason("");
      showToast("Dispute opened for admin review");
    }
  };

  return (
    <main className="overflow-x-clip">
      <PageBanner
        tone="orange"
        badge={<Badge tone="ink">Step 1 · Donor Handover</Badge>}
        title="Pickup PIN Keypad"
        subtitle="Verify the driver's single-use 6-digit PIN and record the exact handed-over quantity."
        actions={
          <ButtonLink href="/donor/requests" variant="cream" size="sm">
            Back to Requests
          </ButtonLink>
        }
      />

      <div className="mx-auto max-w-lg space-y-5 px-4 py-8">
        {h.error && <ErrorBanner message={h.error} data-testid="handover-error" />}
        {h.notice && <NoticeBanner data-testid="handover-notice">{h.notice}</NoticeBanner>}

        <Card tone="peach" className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-2xl text-ink">
              {r.donationTitle} — {r.requestedQuantity} {r.quantityUnit}
            </h2>
            <StatusChip status={r.status} data-testid="handover-status" />
          </div>
          <p className="text-xs font-bold text-ink/80">
            Recipient Organization: {r.recipientDisplayName}
            {r.collectorName ? ` · Collector: ${r.collectorName}` : ""}
          </p>
        </Card>

        {canConfirmHandover ? (
          <Reveal>
            <Card tone="cream" className="shadow-brutal-xl">
              <form onSubmit={(e) => void handleHandoverSubmit(e)} className="space-y-4">
                <h2 className="text-3xl text-ink">Enter Driver&apos;s 6-Digit PIN</h2>

                <FieldLabel label="6-Digit Pickup PIN" hint="5 wrong tries revokes the pass">
                  <Input
                    type="text"
                    dir="ltr"
                    inputMode="numeric"
                    pattern="\d{6}"
                    maxLength={6}
                    data-testid="donor-pin-input"
                    value={pin}
                    onChange={(e) => {
                      setQrToken("");
                      setPin(e.target.value.replace(/\D/g, "").slice(0, 6));
                    }}
                    placeholder="000000"
                    className="text-center font-display-heading text-4xl tracking-[0.25em]"
                  />
                </FieldLabel>

                <div
                  dir="ltr"
                  aria-label="PIN numeric keypad"
                  data-testid="donor-pin-keypad"
                  className="grid grid-cols-3 gap-2.5"
                >
                  {KEYPAD_DIGITS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      data-testid={`pin-key-${d}`}
                      onClick={() => appendDigit(d)}
                      className="brutal-press rounded-[18px] border-[2.5px] border-ink bg-gold py-3.5 font-display-heading text-3xl text-ink cursor-pointer"
                    >
                      {d}
                    </button>
                  ))}
                  <button
                    type="button"
                    data-testid="pin-key-clear"
                    onClick={() => setPin("")}
                    className="brutal-press rounded-[18px] border-[2.5px] border-ink bg-peach py-3.5 text-xs font-extrabold uppercase text-ink cursor-pointer"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    data-testid="pin-key-0"
                    onClick={() => appendDigit("0")}
                    className="brutal-press rounded-[18px] border-[2.5px] border-ink bg-gold py-3.5 font-display-heading text-3xl text-ink cursor-pointer"
                  >
                    0
                  </button>
                  <button
                    type="button"
                    data-testid="pin-key-backspace"
                    onClick={() => setPin((prev) => prev.slice(0, -1))}
                    className="brutal-press rounded-[18px] border-[2.5px] border-ink bg-peach py-3.5 text-base font-extrabold text-ink cursor-pointer"
                  >
                    ⌫
                  </button>
                </div>

                <details className="rounded-[16px] border-2 border-ink bg-peach/70 p-3 text-xs font-bold">
                  <summary className="cursor-pointer">Or paste QR Pass Token instead of PIN</summary>
                  <Input
                    type="text"
                    dir="ltr"
                    data-testid="donor-qr-input"
                    value={qrToken}
                    onChange={(e) => {
                      setPin("");
                      setQrToken(e.target.value);
                    }}
                    placeholder="Paste opaque QR token"
                    className="mt-2 font-mono text-xs"
                  />
                </details>

                <FieldLabel
                  label={`Actual Quantity Handed Over (${r.quantityUnit})`}
                  hint="Partial handovers release remainder automatically"
                >
                  <Input
                    type="number"
                    required
                    step="any"
                    min="0.001"
                    max={r.requestedQuantity}
                    data-testid="donor-handover-qty"
                    value={effectiveQty}
                    onChange={(e) => setActualQuantity(e.target.value)}
                  />
                </FieldLabel>

                <FieldLabel label="Handover Notes" hint="Optional">
                  <Input
                    type="text"
                    data-testid="donor-handover-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Condition or tray count note"
                  />
                </FieldLabel>

                <Button
                  type="submit"
                  variant="forest"
                  size="lg"
                  disabled={h.busy || (!qrToken.trim() && pin.length !== 6)}
                  data-testid="donor-handover-submit"
                  className="w-full"
                >
                  {h.busy ? "Verifying PIN..." : "Confirm Handover"}
                </Button>
              </form>
            </Card>
          </Reveal>
        ) : (
          <Card tone="sage" className="space-y-3 text-sm font-bold shadow-brutal-xl">
            {r.donorConfirmedHandoverAt ? (
              <>
                <Stamp
                  label={r.status === "COMPLETED" ? "Completed" : "Handed Over"}
                  tone={r.status === "COMPLETED" ? "avail" : "res"}
                />
                <h2 className="text-3xl text-ink">Handover Recorded</h2>
                <p>
                  Confirmed at {new Date(r.donorConfirmedHandoverAt).toLocaleString()} (reported{" "}
                  {r.donorReportedQuantity} {r.quantityUnit}).
                </p>
                <p className="text-xs text-ink/80">
                  {r.status === "COMPLETED"
                    ? `Recipient confirmed receipt (${r.collectedQuantity} ${r.quantityUnit}). Pickup complete!`
                    : "Waiting for the recipient organization to confirm Step 2 receipt."}
                </p>
              </>
            ) : (
              <p>
                Handover confirmation is only available for ACCEPTED or READY_FOR_PICKUP
                reservations.
              </p>
            )}
          </Card>
        )}

        {disputeAllowed && (
          <Card tone="peach">
            <form onSubmit={(e) => void handleDisputeSubmit(e)} className="space-y-3">
              <h2 className="text-2xl text-ink">Report Handover Issue</h2>
              <FieldLabel label="Dispute Reason" hint="Minimum 10 characters">
                <Textarea
                  required
                  minLength={10}
                  data-testid="dispute-reason"
                  value={disputeReason}
                  onChange={(e) => setDisputeReason(e.target.value)}
                  rows={2}
                />
              </FieldLabel>
              <Button
                type="submit"
                variant="danger"
                size="sm"
                disabled={h.busy}
                data-testid="dispute-submit"
              >
                Open Dispute
              </Button>
            </form>
          </Card>
        )}
      </div>
    </main>
  );
}
