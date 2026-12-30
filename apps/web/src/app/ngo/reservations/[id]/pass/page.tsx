"use client";

import { useParams } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { canIssuePickupPass, canOpenDispute } from "@foodloop/contracts";
import {
  AuthRequiredState,
  Badge,
  Button,
  ButtonLink,
  Card,
  CountdownPill,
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
import { generateQrMatrix } from "@/lib/qr-svg";

export default function NgoPickupPassPage() {
  const params = useParams<{ id: string }>();
  const reservationId = typeof params?.id === "string" ? params.id : "";
  const { user, loading: authLoading } = useAuth();
  const h = useHandover(reservationId);
  const { showToast } = useToast();

  const [receiptQty, setReceiptQty] = useState("");
  const [receiptNotes, setReceiptNotes] = useState("");
  const [disputeReason, setDisputeReason] = useState("");

  const qrMatrix = useMemo(
    () => (h.pass ? generateQrMatrix(h.pass.qrToken) : null),
    [h.pass]
  );

  if (authLoading || h.loading) return <LoadingState label="Loading pickup pass..." cards={1} />;
  if (!user) return <AuthRequiredState message="Sign in as the Recipient Organization to manage pickup passes." />;
  if (!h.reservation) {
    return (
      <ErrorState
        title="Reservation not found"
        message={h.error ?? "We could not load this reservation."}
        backHref="/ngo/reservations"
        backLabel="Back to Reservations"
      />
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

  const handleIssuePass = async () => {
    const issued = await h.issuePass();
    if (issued) {
      showToast(`Pickup PIN ${issued.fallbackPin} ready to share with driver`);
    }
  };

  const handleReceiptSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const res = await h.confirmRecipientReceipt({
      actualQuantity: Number(effectiveReceiptQty),
      notes: receiptNotes.trim() || undefined,
    });
    if (res) {
      showToast(
        res.status === "COMPLETED"
          ? "Pickup COMPLETED!"
          : `Reservation moved to ${res.status}`
      );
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
        tone="gold"
        badge={<Badge tone="ink">Delegated Two-Party Handover</Badge>}
        title="Driver Pickup Pass"
        subtitle="Generate a single-use 6-digit PIN + QR ticket for your driver, then confirm receipt after handover."
        actions={
          <ButtonLink href="/ngo/reservations" variant="cream" size="sm">
            Back to Reservations
          </ButtonLink>
        }
      />

      <div className="mx-auto max-w-2xl space-y-5 px-4 py-8">
        {h.error && <ErrorBanner message={h.error} data-testid="handover-error" />}
        {h.notice && <NoticeBanner data-testid="handover-notice">{h.notice}</NoticeBanner>}

        <Card tone="peach" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <StatusChip status={r.status} data-testid="handover-status" />
              {r.status === "COMPLETED" && <Stamp label="Completed" tone="avail" size="sm" />}
            </div>
            <CountdownPill targetIso={r.collectionDeadline} prefix="Pickup:" />
          </div>
          <div>
            <h2 className="text-3xl text-ink">
              {r.donationTitle} — {r.requestedQuantity} {r.quantityUnit}
            </h2>
            <p className="mt-1 text-xs font-bold text-ink/80">
              Food Donor: {r.donorDisplayName} · Deadline:{" "}
              {new Date(r.collectionDeadline).toLocaleString()}
            </p>
          </div>
          {r.pickupLocation.exactAddress && (
            <div
              data-testid="pickup-exact-address"
              className="rounded-[16px] border-2 border-ink bg-gold p-3 text-xs font-bold text-ink"
            >
              <strong className="uppercase">Exact Pickup Address:</strong>{" "}
              {r.pickupLocation.exactAddress}, {r.pickupLocation.city}
              {r.pickupLocation.pickupInstructions
                ? ` — ${r.pickupLocation.pickupInstructions}`
                : ""}
            </div>
          )}
        </Card>

        {passAllowed && (
          <Reveal>
            <Card tone="cream" className="space-y-4 shadow-brutal-xl">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-3xl text-ink">Single-Use Driver Pass</h2>
                  <p className="text-xs font-semibold text-ink/75">
                    Drivers need zero FoodLoop accounts — share the 6-digit PIN or QR ticket.
                  </p>
                </div>
                <Button
                  variant="gold"
                  disabled={h.busy}
                  data-testid="issue-pickup-pass-btn"
                  onClick={() => void handleIssuePass()}
                >
                  {h.busy
                    ? "Generating..."
                    : h.pass
                      ? "Rotate Pickup Pass"
                      : "Generate Pickup Pass"}
                </Button>
              </div>

              {h.pass && (
                <div
                  data-testid="pickup-pass-card"
                  className="overflow-hidden rounded-[24px] border-[2.5px] border-ink bg-gold shadow-brutal-lg"
                >
                  {/* Ticket Top Half: Giant Anton 6-Digit PIN */}
                  <div className="p-6 text-center">
                    <Badge tone="ink">One-Time Driver Code</Badge>
                    <p
                      dir="ltr"
                      data-testid="pickup-pass-pin"
                      className="mt-2 font-display-heading text-6xl tracking-[0.2em] text-ink sm:text-7xl"
                    >
                      {h.pass.fallbackPin}
                    </p>
                    <p className="mt-1 text-xs font-extrabold uppercase text-ink/80">
                      Show this 6-digit PIN to the donor at handover
                    </p>
                  </div>

                  {/* Perforated Ticket Divider */}
                  <div className="border-t-[3px] border-dashed border-ink" />

                  {/* Ticket Bottom Half: Framed QR + WhatsApp Share */}
                  <div className="space-y-4 bg-cream p-5">
                    {qrMatrix && (
                      <div className="flex flex-col items-center gap-2">
                        <div className="rounded-[18px] border-[2.5px] border-ink bg-white p-3 shadow-brutal-sm">
                          <svg
                            data-testid="pickup-pass-qr"
                            role="img"
                            aria-label="Delegated pickup pass QR code"
                            viewBox={`0 0 ${qrMatrix.length + 8} ${qrMatrix.length + 8}`}
                            className="h-44 w-44"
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
                        <p className="text-[11px] font-extrabold uppercase text-ink/75">
                          Opaque single-use QR (zero PII embedded)
                        </p>
                      </div>
                    )}

                    <div className="rounded-[14px] border-2 border-ink bg-peach p-2.5 text-xs font-semibold">
                      <p className="break-all">
                        Token:{" "}
                        <code dir="ltr" data-testid="pickup-pass-token">
                          {h.pass.qrToken}
                        </code>
                      </p>
                      <p className="mt-1 text-ink/75">
                        Valid until: {new Date(h.pass.expiresAt).toLocaleString()}
                      </p>
                    </div>

                    {h.whatsappShareUrl && (
                      <ButtonLink
                        href={h.whatsappShareUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        variant="forest"
                        size="lg"
                        data-testid="pickup-pass-whatsapp"
                        className="w-full"
                      >
                        Share Pass to Driver via WhatsApp
                      </ButtonLink>
                    )}
                  </div>
                </div>
              )}
            </Card>
          </Reveal>
        )}

        {r.donorConfirmedHandoverAt && (
          <Reveal>
            <Card tone="sage" className="space-y-4 shadow-brutal-xl">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <Badge tone="avail">Step 2 · Receipt Confirmation</Badge>
                  <h2 className="text-3xl text-ink">Confirm Food Receipt</h2>
                </div>
                {r.status === "COMPLETED" && <Stamp label="Completed" tone="avail" />}
              </div>

              <p className="text-xs font-bold text-ink/80">
                Donor confirmed handover at {new Date(r.donorConfirmedHandoverAt).toLocaleString()}
                {r.donorReportedQuantity
                  ? ` — reported quantity: ${r.donorReportedQuantity} ${r.quantityUnit}`
                  : ""}
                .
              </p>

              {canConfirmReceipt ? (
                <form onSubmit={(e) => void handleReceiptSubmit(e)} className="space-y-3">
                  <FieldLabel label={`Actual Quantity Received (${r.quantityUnit})`}>
                    <Input
                      type="number"
                      required
                      step="any"
                      min="0.001"
                      max={r.requestedQuantity}
                      data-testid="recipient-confirm-qty"
                      value={effectiveReceiptQty}
                      onChange={(e) => setReceiptQty(e.target.value)}
                    />
                  </FieldLabel>
                  <FieldLabel label="Receipt Notes" hint="Optional">
                    <Input
                      type="text"
                      data-testid="recipient-confirm-notes"
                      value={receiptNotes}
                      onChange={(e) => setReceiptNotes(e.target.value)}
                      placeholder="Condition / temperature check"
                    />
                  </FieldLabel>
                  <Button
                    type="submit"
                    variant="forest"
                    size="lg"
                    disabled={h.busy}
                    data-testid="recipient-confirm-submit"
                    className="w-full"
                  >
                    {h.busy ? "Confirming..." : "Confirm Receipt & Complete Pickup"}
                  </Button>
                </form>
              ) : (
                <div className="rounded-[16px] border-2 border-ink bg-cream p-3 text-sm font-extrabold">
                  Final recorded collected quantity: {r.collectedQuantity} {r.quantityUnit}
                </div>
              )}
            </Card>
          </Reveal>
        )}

        {disputeAllowed && (
          <Card tone="peach">
            <form onSubmit={(e) => void handleDisputeSubmit(e)} className="space-y-3">
              <h2 className="text-2xl text-ink">Report Handover Issue</h2>
              <FieldLabel label="Reason" hint="Minimum 10 characters">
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
