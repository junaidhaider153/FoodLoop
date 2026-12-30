"use client";

import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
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
  const t = useTranslations("ngo.pass");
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

  if (authLoading || h.loading) return <LoadingState label={t("loading")} cards={1} />;
  if (!user) return <AuthRequiredState message={t("authRequired")} />;
  if (!h.reservation) {
    return (
      <ErrorState
        title={t("notFoundTitle")}
        message={h.error ?? t("notFoundMessage")}
        backHref="/ngo/reservations"
        backLabel={t("backToReservations")}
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
      showToast(t("toastPinReady", { pin: issued.fallbackPin }));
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
          ? t("toastCompleted")
          : t("toastMoved", { status: res.status })
      );
    }
  };

  const handleDisputeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await h.openDispute(disputeReason.trim());
    if (ok) {
      setDisputeReason("");
      showToast(t("toastDispute"));
    }
  };

  return (
    <main className="overflow-x-clip">
      <PageBanner
        tone="gold"
        badge={<Badge tone="ink">{t("badge")}</Badge>}
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          <ButtonLink href="/ngo/reservations" variant="cream" size="sm">
            {t("backToReservations")}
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
              {r.status === "COMPLETED" && (
                <Stamp label={t("completedStamp")} tone="avail" size="sm" />
              )}
            </div>
            <CountdownPill targetIso={r.collectionDeadline} prefix={t("pickupPrefix")} />
          </div>
          <div>
            <h2 className="text-3xl text-ink">
              {r.donationTitle} — {r.requestedQuantity} {r.quantityUnit}
            </h2>
            <p className="mt-1 text-xs font-bold text-ink/80">
              {t("foodDonor")} {r.donorDisplayName} · {t("deadline")}{" "}
              {new Date(r.collectionDeadline).toLocaleString()}
            </p>
          </div>
          {r.pickupLocation.exactAddress && (
            <div
              data-testid="pickup-exact-address"
              className="rounded-[16px] border-2 border-ink bg-gold p-3 text-xs font-bold text-ink"
            >
              <strong className="uppercase">{t("exactAddressLabel")}</strong>{" "}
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
                  <h2 className="text-3xl text-ink">{t("singleUseTitle")}</h2>
                  <p className="text-xs font-semibold text-ink/75">{t("singleUseDesc")}</p>
                </div>
                <Button
                  variant="gold"
                  disabled={h.busy}
                  data-testid="issue-pickup-pass-btn"
                  onClick={() => void handleIssuePass()}
                >
                  {h.busy
                    ? t("generating")
                    : h.pass
                      ? t("rotatePass")
                      : t("generatePass")}
                </Button>
              </div>

              {h.pass && (
                <div
                  data-testid="pickup-pass-card"
                  className="overflow-hidden rounded-[24px] border-[2.5px] border-ink bg-gold shadow-brutal-lg"
                >
                  <div className="p-6 text-center">
                    <Badge tone="ink">{t("oneTimeCode")}</Badge>
                    <p
                      dir="ltr"
                      data-testid="pickup-pass-pin"
                      className="mt-2 font-display-heading text-6xl tracking-[0.2em] text-ink sm:text-7xl"
                    >
                      {h.pass.fallbackPin}
                    </p>
                    <p className="mt-1 text-xs font-extrabold uppercase text-ink/80">
                      {t("showPinHint")}
                    </p>
                  </div>

                  <div className="border-t-[3px] border-dashed border-ink" />

                  <div className="space-y-4 bg-cream p-5">
                    {qrMatrix && (
                      <div className="flex flex-col items-center gap-2">
                        <div className="rounded-[18px] border-[2.5px] border-ink bg-white p-3 shadow-brutal-sm">
                          <svg
                            data-testid="pickup-pass-qr"
                            role="img"
                            aria-label={t("oneTimeCode")}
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
                          {t("opaqueQrHint")}
                        </p>
                      </div>
                    )}

                    <div className="rounded-[14px] border-2 border-ink bg-peach p-2.5 text-xs font-semibold">
                      <p className="break-all">
                        {t("tokenLabel")}{" "}
                        <code dir="ltr" data-testid="pickup-pass-token">
                          {h.pass.qrToken}
                        </code>
                      </p>
                      <p className="mt-1 text-ink/75">
                        {t("validUntil")} {new Date(h.pass.expiresAt).toLocaleString()}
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
                        {t("shareWhatsapp")}
                      </ButtonLink>
                    )}
                  </div>
                </div>
              )}
            </Card>
          </Reveal>
        )}

        {canConfirmReceipt && (
          <Reveal delayMs={80}>
            <Card tone="sage" className="space-y-4 shadow-brutal-xl">
              <div className="space-y-1">
                <Badge tone="gold">{t("receiptStepBadge")}</Badge>
                <h2 className="text-3xl text-ink">{t("receiptTitle")}</h2>
                <p className="text-xs font-bold text-ink/80">
                  {t("receiptBody", {
                    qty: r.donorReportedQuantity ?? r.requestedQuantity,
                    unit: r.quantityUnit,
                  })}
                </p>
              </div>
              <form onSubmit={(e) => void handleReceiptSubmit(e)} className="space-y-3">
                <FieldLabel label={t("receivedQtyLabel", { unit: r.quantityUnit })}>
                  <Input
                    type="number"
                    dir="ltr"
                    required
                    step="any"
                    min="0.001"
                    max={r.requestedQuantity}
                    data-testid="recipient-confirm-qty"
                    value={effectiveReceiptQty}
                    onChange={(e) => setReceiptQty(e.target.value)}
                  />
                </FieldLabel>
                <FieldLabel label={t("receiptNotesLabel")} hint={t("optionalHint")}>
                  <Input
                    type="text"
                    data-testid="recipient-confirm-notes"
                    value={receiptNotes}
                    onChange={(e) => setReceiptNotes(e.target.value)}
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
                  {h.busy ? t("confirmingReceipt") : t("confirmReceiptBtn")}
                </Button>
              </form>
            </Card>
          </Reveal>
        )}

        {disputeAllowed && (
          <Card tone="peach" className="space-y-3">
            <h2 className="text-2xl text-ink">{t("disputeTitle")}</h2>
            <form onSubmit={(e) => void handleDisputeSubmit(e)} className="space-y-3">
              <FieldLabel label={t("disputeReasonLabel")} hint={t("disputeReasonHint")}>
                <Textarea
                  required
                  minLength={5}
                  rows={2}
                  data-testid="dispute-reason"
                  value={disputeReason}
                  onChange={(e) => setDisputeReason(e.target.value)}
                  placeholder={t("disputePlaceholder")}
                />
              </FieldLabel>
              <Button
                type="submit"
                variant="danger"
                size="sm"
                disabled={h.busy || disputeReason.trim().length < 5}
                data-testid="dispute-submit"
              >
                {t("openDisputeBtn")}
              </Button>
            </form>
          </Card>
        )}
      </div>
    </main>
  );
}
