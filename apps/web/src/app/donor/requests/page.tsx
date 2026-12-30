"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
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

export default function DonorRequestsPage() {
  const t = useTranslations("donor.requests");
  const { user, loading: authLoading } = useAuth();
  const res = useReservations("");
  const { showToast } = useToast();
  const [reasons, setReasons] = useState<Record<string, string>>({});

  if (authLoading || res.loading) return <LoadingState label={t("loading")} cards={2} />;
  if (!user) return <AuthRequiredState message={t("authRequired")} />;

  return (
    <main className="overflow-x-clip">
      <PageBanner
        tone="peach"
        badge={<Badge tone="orange">{t("badge")}</Badge>}
        title={
          <>
            {t("titlePrefix")} (<CountUp target={res.total} />)
          </>
        }
        subtitle={t("subtitle")}
        actions={
          <div className="w-full sm:w-56">
            <Select
              aria-label={t("filterAria")}
              value={res.statusFilter}
              onChange={(e) => res.setStatusFilter(e.target.value)}
              className="mt-0"
            >
              <option value="">{t("allStatuses")}</option>
              <option value="REQUESTED">{t("statusRequested")}</option>
              <option value="ACCEPTED">{t("statusAccepted")}</option>
              <option value="READY_FOR_PICKUP">{t("statusReady")}</option>
              <option value="COMPLETED">{t("statusCompleted")}</option>
              <option value="DISPUTED">{t("statusDisputed")}</option>
              <option value="CANCELLED">{t("statusCancelled")}</option>
              <option value="DECLINED">{t("statusDeclined")}</option>
              <option value="EXPIRED">{t("statusExpired")}</option>
            </Select>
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
              <ButtonLink href="/donor/listings" variant="gold">
                {t("emptyCta")}
              </ButtonLink>
            }
          />
        ) : (
          <section className="space-y-4">
            {res.items.map((item, idx) => {
              const busy = res.busyId === item.id;
              const cancellable = canCancelReservation(item.status, item.donorConfirmedHandoverAt);
              return (
                <Reveal key={item.id} delayMs={Math.min(idx * 65, 260)}>
                  <Card
                    as="article"
                    tone={item.status === "REQUESTED" ? "gold" : "cream"}
                    interactive
                    data-testid={`donor-request-${item.id}`}
                    className="space-y-4"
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
                      <p className="mt-1 text-sm font-bold text-ink/80">
                        {t("recipientOrg")} {item.recipientDisplayName}
                        {item.collectorName ? ` · ${t("collector")} ${item.collectorName}` : ""}
                        {item.collectorPhone ? (
                          <>
                            {" "}
                            (<span dir="ltr">{item.collectorPhone}</span>)
                          </>
                        ) : null}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t-2 border-ink/15 pt-3">
                      {item.status === "REQUESTED" && (
                        <>
                          <Button
                            variant="forest"
                            size="sm"
                            disabled={busy}
                            data-testid={`accept-reservation-${item.id}`}
                            onClick={async () => {
                              await res.accept(item.id);
                              showToast(t("toastAccepted"));
                            }}
                          >
                            {t("accept")}
                          </Button>
                          <Input
                            type="text"
                            placeholder={t("declinePlaceholder")}
                            value={reasons[item.id] ?? ""}
                            onChange={(e) =>
                              setReasons((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            className="mt-0 min-h-9 max-w-xs flex-1 py-1 text-xs"
                          />
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={busy}
                            onClick={async () => {
                              await res.decline(item.id, reasons[item.id] || undefined);
                              showToast(t("toastDeclined"));
                            }}
                          >
                            {t("decline")}
                          </Button>
                        </>
                      )}
                      {item.status === "ACCEPTED" && (
                        <Button
                          variant="gold"
                          size="sm"
                          disabled={busy}
                          data-testid={`ready-reservation-${item.id}`}
                          onClick={async () => {
                            await res.markReady(item.id);
                            showToast(t("toastReady"));
                          }}
                        >
                          {t("markReady")}
                        </Button>
                      )}
                      {(item.status === "ACCEPTED" ||
                        item.status === "READY_FOR_PICKUP" ||
                        item.status === "COMPLETED" ||
                        item.status === "DISPUTED") && (
                        <ButtonLink
                          href={`/donor/handover/${item.id}`}
                          variant="orange"
                          size="sm"
                          data-testid={`open-handover-${item.id}`}
                        >
                          {item.donorConfirmedHandoverAt
                            ? t("handoverDetails")
                            : t("confirmHandoverPin")}
                        </ButtonLink>
                      )}
                      {cancellable && item.status !== "REQUESTED" && (
                        <Button
                          variant="cream"
                          size="sm"
                          disabled={busy}
                          onClick={async () => {
                            await res.cancel(item.id, reasons[item.id] || undefined);
                            showToast(t("toastCancelled"));
                          }}
                        >
                          {t("cancel")}
                        </Button>
                      )}
                    </div>
                  </Card>
                </Reveal>
              );
            })}
          </section>
        )}
      </div>
    </main>
  );
}
