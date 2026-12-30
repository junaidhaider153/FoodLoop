"use client";

import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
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
  const t = useTranslations("donor.handover");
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

  if (authLoading || h.loading) return <LoadingState label={t("loading")} cards={1} />;
  if (!user) return <AuthRequiredState message={t("authRequired")} />;
  if (!h.reservation) {
    return (
      <ErrorState
        title={t("notFoundTitle")}
        message={h.error ?? t("notFoundMessage")}
        backHref="/donor/requests"
        backLabel={t("backToRequests")}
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
      showToast(t("toastConfirmed"));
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
        tone="orange"
        badge={<Badge tone="ink">{t("badge")}</Badge>}
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          <ButtonLink href="/donor/requests" variant="cream" size="sm">
            {t("backToRequests")}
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
            {t("recipientOrg")} {r.recipientDisplayName}
            {r.collectorName ? ` · ${t("collector")} ${r.collectorName}` : ""}
          </p>
        </Card>

        {canConfirmHandover ? (
          <Reveal>
            <Card tone="cream" className="shadow-brutal-xl">
              <form onSubmit={(e) => void handleHandoverSubmit(e)} className="space-y-4">
                <h2 className="text-3xl text-ink">{t("enterPinHeading")}</h2>

                <FieldLabel label={t("pinLabel")} hint={t("pinHint")}>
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
                    {t("clear")}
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
                  <summary className="cursor-pointer">{t("qrSummary")}</summary>
                  <Input
                    type="text"
                    dir="ltr"
                    data-testid="donor-qr-input"
                    value={qrToken}
                    onChange={(e) => {
                      setPin("");
                      setQrToken(e.target.value);
                    }}
                    placeholder={t("qrPlaceholder")}
                    className="mt-2 font-mono text-xs"
                  />
                </details>

                <FieldLabel
                  label={t("actualQtyLabel", { unit: r.quantityUnit })}
                  hint={t("actualQtyHint")}
                >
                  <Input
                    type="number"
                    dir="ltr"
                    required
                    step="any"
                    min="0.001"
                    max={r.requestedQuantity}
                    data-testid="donor-handover-qty"
                    value={effectiveQty}
                    onChange={(e) => setActualQuantity(e.target.value)}
                  />
                </FieldLabel>

                <FieldLabel label={t("notesLabel")} hint={t("notesHint")}>
                  <Input
                    type="text"
                    data-testid="donor-handover-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={t("notesPlaceholder")}
                  />
                </FieldLabel>

                <Button
                  type="submit"
                  variant="forest"
                  size="lg"
                  disabled={h.busy || (!qrToken.trim() && pin.trim().length !== 6)}
                  data-testid="donor-handover-submit"
                  className="w-full"
                >
                  {h.busy ? t("confirming") : t("confirmSubmit")}
                </Button>
              </form>
            </Card>
          </Reveal>
        ) : (
          <Card tone="sage" className="space-y-3 shadow-brutal-lg">
            <Stamp label={t("alreadyConfirmedStamp")} tone="avail" size="sm" />
            <h2 className="text-3xl text-ink">{t("alreadyConfirmedTitle")}</h2>
            <p className="text-sm font-semibold text-ink/85">
              {t("alreadyConfirmedBody", {
                qty: r.donorReportedQuantity ?? r.requestedQuantity,
                unit: r.quantityUnit,
              })}
            </p>
          </Card>
        )}

        {disputeAllowed && (
          <Card tone="peach" className="space-y-3">
            <h2 className="text-2xl text-ink">{t("disputeTitle")}</h2>
            <form onSubmit={(e) => void handleDisputeSubmit(e)} className="space-y-3">
              <FieldLabel label={t("disputeTitle")} hint={t("disputeHint")}>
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
                {t("openDispute")}
              </Button>
            </form>
          </Card>
        )}
      </div>
    </main>
  );
}
