"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { canCancelReservation } from "@foodloop/contracts";
import {
  AuthRequiredState,
  Badge,
  Button,
  ButtonLink,
  Card,
  CountUp,
  CountdownPill,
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
import { useAuth } from "@/hooks/use-auth";
import { useReservations } from "@/hooks/use-reservations";

export default function NgoReservationsPage() {
  const t = useTranslations("ngo.reservations");
  const tr = useTranslations("donor.requests");
  const { user, loading: authLoading } = useAuth();
  const res = useReservations("");
  const { showToast } = useToast();

  const [donationId, setDonationId] = useState("");
  const [requestedQuantity, setRequestedQuantity] = useState("30");
  const [collectorName, setCollectorName] = useState("");
  const [collectorPhone, setCollectorPhone] = useState("");

  if (authLoading || res.loading) return <LoadingState label={t("loading")} cards={2} />;
  if (!user) return <AuthRequiredState message={t("authRequired")} />;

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
      showToast(t("toastReserved", { qty: created.requestedQuantity, unit: created.quantityUnit }));
    }
  };

  return (
    <main className="overflow-x-clip">
      <PageBanner
        tone="peach"
        badge={<Badge tone="res">{t("badge")}</Badge>}
        title={
          <>
            {t("titlePrefix")} (<CountUp target={res.total} />)
          </>
        }
        subtitle={t("subtitle")}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ButtonLink href="/ngo/discover" variant="gold" size="sm">
              {t("discoverNearby")}
            </ButtonLink>
            <div className="w-44">
              <Select
                aria-label={tr("filterAria")}
                value={res.statusFilter}
                onChange={(e) => res.setStatusFilter(e.target.value)}
                className="mt-0 min-h-9 py-1 text-xs"
              >
                <option value="">{tr("allStatuses")}</option>
                <option value="REQUESTED">{tr("statusRequested")}</option>
                <option value="ACCEPTED">{tr("statusAccepted")}</option>
                <option value="READY_FOR_PICKUP">{tr("statusReady")}</option>
                <option value="COMPLETED">{tr("statusCompleted")}</option>
                <option value="DISPUTED">{tr("statusDisputed")}</option>
                <option value="CANCELLED">{tr("statusCancelled")}</option>
                <option value="DECLINED">{tr("statusDeclined")}</option>
                <option value="EXPIRED">{tr("statusExpired")}</option>
              </Select>
            </div>
          </div>
        }
      />

      <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
        {res.error && <ErrorBanner message={res.error} />}
        {res.notice && <NoticeBanner>{res.notice}</NoticeBanner>}

        {res.items.length === 0 ? (
          <EmptyState
            title={t("emptyTitle")}
            description={t("emptyDesc")}
            action={
              <ButtonLink href="/ngo/discover" variant="forest" size="lg">
                {t("findNearbyCta")}
              </ButtonLink>
            }
          />
        ) : (
          <section className="space-y-4">
            {res.items.map((item, idx) => {
              const cancellable = canCancelReservation(item.status, item.donorConfirmedHandoverAt);
              const showPassLink =
                item.status === "ACCEPTED" ||
                item.status === "READY_FOR_PICKUP" ||
                item.status === "COMPLETED" ||
                item.status === "DISPUTED";
              return (
                <Reveal key={item.id} delayMs={Math.min(idx * 65, 260)}>
                  <Card
                    as="article"
                    tone={
                      item.status === "ACCEPTED" || item.status === "READY_FOR_PICKUP"
                        ? "sage"
                        : "cream"
                    }
                    interactive
                    data-testid={`ngo-reservation-${item.id}`}
                    className="space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusChip
                          status={item.status}
                          data-testid={`reservation-status-${item.id}`}
                        />
                        {item.status === "COMPLETED" && (
                          <Stamp label={t("completedStamp")} tone="avail" size="sm" />
                        )}
                      </div>
                      {item.holdExpiresAt && item.status === "REQUESTED" ? (
                        <CountdownPill targetIso={item.holdExpiresAt} prefix={t("holdPrefix")} />
                      ) : (
                        <CountdownPill targetIso={item.collectionDeadline} prefix={t("pickupPrefix")} />
                      )}
                    </div>

                    <div>
                      <h2 className="text-3xl text-ink">
                        {item.donationTitle} — {item.requestedQuantity} {item.quantityUnit}
                      </h2>
                      <p className="mt-1 text-xs font-extrabold text-ink/80">
                        {t("foodDonor")} {item.donorDisplayName} · {t("area")}{" "}
                        {item.pickupLocation.areaPublicLabel}, {item.pickupLocation.city}
                      </p>
                    </div>

                    {item.pickupLocation.exactAddress ? (
                      <div className="rounded-[16px] border-2 border-ink bg-gold p-3 text-xs font-bold text-ink">
                        <span className="uppercase tracking-wide">{t("exactAddressLabel")}</span>{" "}
                        {item.pickupLocation.exactAddress}
                        {item.pickupLocation.pickupInstructions
                          ? ` (${item.pickupLocation.pickupInstructions})`
                          : ""}
                      </div>
                    ) : (
                      <p className="rounded-[14px] border border-ink/30 bg-peach px-3 py-2 text-xs font-semibold text-ink/80">
                        {t("addressLockedNote")}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 border-t-2 border-ink/15 pt-3">
                      {showPassLink && (
                        <ButtonLink
                          href={`/ngo/reservations/${item.id}/pass`}
                          variant="forest"
                          size="sm"
                          data-testid={`open-pass-${item.id}`}
                        >
                          {item.donorConfirmedHandoverAt
                            ? t("confirmReceiptDetails")
                            : t("pickupPassCta")}
                        </ButtonLink>
                      )}
                      {cancellable && (
                        <Button
                          variant="cream"
                          size="sm"
                          disabled={res.busyId === item.id}
                          data-testid={`cancel-reservation-${item.id}`}
                          onClick={async () => {
                            await res.cancel(item.id, "Cancelled by recipient organization");
                            showToast(t("toastCancelled"));
                          }}
                        >
                          {t("cancelReservation")}
                        </Button>
                      )}
                    </div>
                  </Card>
                </Reveal>
              );
            })}
          </section>
        )}

        <details className="rounded-[24px] border-[2.5px] border-ink bg-peach p-4 shadow-brutal-sm">
          <summary className="cursor-pointer font-display-heading text-xl text-ink">
            {t("directReserveSummary")}
          </summary>
          <form onSubmit={(e) => void handleReserve(e)} className="mt-4 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FieldLabel label={t("donationUuidLabel")}>
                <Input
                  type="text"
                  dir="ltr"
                  required
                  value={donationId}
                  onChange={(e) => setDonationId(e.target.value)}
                  placeholder={t("donationUuidPlaceholder")}
                />
              </FieldLabel>
              <FieldLabel label={t("quantityLabel")}>
                <Input
                  type="number"
                  dir="ltr"
                  required
                  step="any"
                  min="0.001"
                  value={requestedQuantity}
                  onChange={(e) => setRequestedQuantity(e.target.value)}
                />
              </FieldLabel>
              <FieldLabel label={t("collectorNameLabel")} hint={t("optionalHint")}>
                <Input
                  type="text"
                  value={collectorName}
                  onChange={(e) => setCollectorName(e.target.value)}
                />
              </FieldLabel>
              <FieldLabel label={t("collectorPhoneLabel")} hint={t("optionalHint")}>
                <Input
                  type="tel"
                  dir="ltr"
                  value={collectorPhone}
                  onChange={(e) => setCollectorPhone(e.target.value)}
                />
              </FieldLabel>
            </div>
            <Button type="submit" variant="orange" disabled={res.busyId === "create"}>
              {res.busyId === "create" ? t("reserving") : t("reservePortions")}
            </Button>
          </form>
        </details>
      </div>
    </main>
  );
}
