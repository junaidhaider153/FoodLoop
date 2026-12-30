"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  CountUp,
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
import { useAdminDisputes } from "@/hooks/use-admin-disputes";
import { useAuth } from "@/hooks/use-auth";

export default function AdminDisputesPage() {
  const t = useTranslations("admin.disputes");
  const ta = useTranslations("admin");
  const { user, loading: authLoading } = useAuth();
  const q = useAdminDisputes("DISPUTED");
  const { showToast } = useToast();
  const [finalQuantities, setFinalQuantities] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});

  if (authLoading || q.loading) return <LoadingState label={t("loading")} cards={2} />;
  if (!user || (user.systemRole !== "ADMIN" && user.systemRole !== "SUPER_ADMIN")) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-12">
        <Card tone="peach" className="space-y-3 shadow-brutal-xl">
          <Badge tone="urgent">{ta("restricted")}</Badge>
          <h1 className="text-4xl text-ink">{t("restrictedTitle")}</h1>
          <p className="text-sm font-semibold text-ink/80">{t("restrictedBody")}</p>
        </Card>
      </main>
    );
  }

  return (
    <main className="overflow-x-clip">
      <PageBanner
        tone="orange"
        badge={<Badge tone="ink">{t("badge")}</Badge>}
        title={
          <>
            {t("titlePrefix")} (<CountUp target={q.total} />)
          </>
        }
        subtitle={t("subtitle")}
        actions={
          <div className="w-full sm:w-52">
            <Select
              aria-label={t("filterAria")}
              data-testid="disputes-status-filter"
              value={q.statusFilter}
              onChange={(e) => q.setStatusFilter(e.target.value)}
              className="mt-0"
            >
              <option value="DISPUTED">{t("openDisputes")}</option>
              <option value="ALL">{t("allHistory")}</option>
            </Select>
          </div>
        }
      />

      <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
        {q.error && <ErrorBanner message={q.error} data-testid="disputes-error" />}
        {q.notice && <NoticeBanner data-testid="disputes-notice">{q.notice}</NoticeBanner>}

        {q.items.length === 0 ? (
          <EmptyState
            title={t("emptyTitle")}
            description={t("emptyDesc")}
            data-testid="disputes-empty"
          />
        ) : (
          <section data-testid="disputes-list" className="space-y-5">
            {q.items.map((item, idx) => {
              const busy = q.busyId === item.id;
              const qtyVal =
                finalQuantities[item.id] ?? item.donorReportedQuantity ?? item.requestedQuantity;
              const reasonVal = reasons[item.id] ?? "";
              return (
                <Reveal key={item.id} delayMs={Math.min(idx * 65, 260)}>
                  <Card
                    as="article"
                    tone={item.status === "DISPUTED" ? "peach" : "cream"}
                    interactive
                    data-testid={`dispute-card-${item.id}`}
                    className="space-y-4"
                  >
                    <header className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-3xl text-ink">
                        {item.donationTitle} ({item.requestedQuantity} {item.quantityUnit}{" "}
                        {t("reservedSuffix")})
                      </h2>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusChip status={item.status} data-testid={`dispute-status-${item.id}`} />
                        {item.status === "COMPLETED" && (
                          <Stamp label={t("resolvedStamp")} tone="avail" size="sm" />
                        )}
                      </div>
                    </header>

                    <div className="grid grid-cols-1 gap-2 rounded-[16px] border-2 border-ink bg-cream p-3 text-xs font-bold sm:grid-cols-2">
                      <p>
                        {t("foodDonor")} <span className="text-forest">{item.donorDisplayName}</span>
                      </p>
                      <p>
                        {t("recipientOrg")}{" "}
                        <span className="text-res">{item.recipientDisplayName}</span>
                      </p>
                      <p>
                        {t("donorReported")}{" "}
                        <strong dir="ltr">{item.donorReportedQuantity ?? "—"}</strong>{" "}
                        {item.quantityUnit}
                      </p>
                      <p>
                        {t("currentCollected")}{" "}
                        <strong dir="ltr">{item.collectedQuantity}</strong> {item.quantityUnit}
                      </p>
                    </div>

                    {item.decisionReason && (
                      <p className="rounded-[14px] border-2 border-ink bg-gold p-3 text-xs font-bold">
                        <strong className="uppercase">{t("disputeNote")}</strong>{" "}
                        {item.decisionReason}
                      </p>
                    )}

                    <div
                      data-testid={`dispute-events-${item.id}`}
                      className="space-y-2 rounded-[16px] border-2 border-ink bg-cream p-3 text-xs"
                    >
                      <p className="font-extrabold uppercase tracking-wide text-ink/75">
                        {t("timelineHeading")}
                      </p>
                      <ul className="space-y-1.5 font-semibold">
                        {item.events.map((ev) => (
                          <li key={ev.id} className="border-s-4 border-forest ps-2.5">
                            <code dir="ltr" className="font-extrabold">
                              {ev.eventType}
                            </code>{" "}
                            <span dir="ltr">
                              ({ev.fromStatus ?? "—"} → {ev.toStatus})
                            </span>
                            {ev.observedQuantity ? ` · qty=${ev.observedQuantity}` : ""}
                            {ev.notes ? ` · ${ev.notes}` : ""} ·{" "}
                            {new Date(ev.createdAt).toLocaleString()}
                          </li>
                        ))}
                      </ul>
                    </div>

                    {item.status === "DISPUTED" && (
                      <div className="space-y-3 border-t-2 border-ink/15 pt-4">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <FieldLabel label={t("finalQtyLabel", { unit: item.quantityUnit })}>
                            <Input
                              type="number"
                              dir="ltr"
                              step="any"
                              min="0.001"
                              max={item.requestedQuantity}
                              data-testid={`dispute-final-qty-${item.id}`}
                              value={qtyVal}
                              onChange={(e) =>
                                setFinalQuantities((prev) => ({
                                  ...prev,
                                  [item.id]: e.target.value,
                                }))
                              }
                            />
                          </FieldLabel>
                          <FieldLabel label={t("reasonLabel")} hint={t("reasonHint")}>
                            <Input
                              type="text"
                              data-testid={`dispute-reason-${item.id}`}
                              value={reasonVal}
                              onChange={(e) =>
                                setReasons((prev) => ({ ...prev, [item.id]: e.target.value }))
                              }
                              placeholder={t("reasonPlaceholder")}
                            />
                          </FieldLabel>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="forest"
                            size="sm"
                            disabled={busy || reasonVal.trim().length < 5}
                            data-testid={`dispute-resolve-complete-${item.id}`}
                            onClick={async () => {
                              const ok = await q.resolve(item.id, {
                                outcome: "COMPLETED",
                                finalQuantity: Number(qtyVal),
                                reason: reasonVal.trim(),
                              });
                              if (ok) showToast(t("toastCompleted"));
                            }}
                          >
                            {t("resolveCompleted")}
                          </Button>
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={busy || reasonVal.trim().length < 5}
                            data-testid={`dispute-resolve-cancel-${item.id}`}
                            onClick={async () => {
                              const ok = await q.resolve(item.id, {
                                outcome: "CANCELLED",
                                reason: reasonVal.trim(),
                              });
                              if (ok) showToast(t("toastCancelled"));
                            }}
                          >
                            {t("resolveCancelled")}
                          </Button>
                        </div>
                      </div>
                    )}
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
