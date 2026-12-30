"use client";

import { useTranslations } from "next-intl";
import {
  AuthRequiredState,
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
  SkeletonCard,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/hooks/use-auth";
import { useExports } from "@/hooks/use-exports";

export default function ExportsPage() {
  const t = useTranslations("exports");
  const { user, loading: authLoading } = useAuth();
  const ex = useExports(Boolean(user));
  const { showToast } = useToast();

  if (authLoading) return <LoadingState label={t("loading")} cards={2} />;
  if (!user) return <AuthRequiredState message={t("authRequired")} />;

  return (
    <main className="overflow-x-clip">
      <PageBanner
        tone="forest"
        badge={<Badge tone="gold">{t("badge")}</Badge>}
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          <Button
            variant="gold"
            size="lg"
            disabled={ex.downloading}
            data-testid="exports-download-csv"
            onClick={async () => {
              await ex.downloadCsv();
              showToast(t("toastDownloaded"));
            }}
          >
            {ex.downloading ? t("preparingCsv") : t("downloadCsv")}
          </Button>
        }
      />

      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        {ex.preview && (
          <Card
            tone="gold"
            elevated={false}
            data-testid="exports-gazette-notice"
            className="py-3 text-xs font-extrabold text-ink"
          >
            {ex.preview.disclaimer}
          </Card>
        )}

        <Card tone="peach" elevated={false} as="section" aria-label={t("title")} className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {ex.presets.map((preset) => (
              <Button
                key={preset.id}
                variant="cream"
                size="sm"
                data-testid={`exports-preset-${preset.id}`}
                onClick={() => ex.applyPreset(preset)}
              >
                {preset.label}
              </Button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <FieldLabel label={t("fromLabel")}>
              <Input
                type="date"
                dir="ltr"
                data-testid="exports-from"
                value={ex.from}
                onChange={(e) => ex.setFrom(e.target.value)}
              />
            </FieldLabel>
            <FieldLabel label={t("toLabel")}>
              <Input
                type="date"
                dir="ltr"
                data-testid="exports-to"
                value={ex.to}
                onChange={(e) => ex.setTo(e.target.value)}
              />
            </FieldLabel>
            <div className="flex items-end">
              <Button
                variant="forest"
                disabled={ex.loading}
                data-testid="exports-refresh"
                onClick={() => void ex.refresh()}
                className="w-full"
              >
                {t("refreshReport")}
              </Button>
            </div>
          </div>
        </Card>

        {ex.error && <ErrorBanner message={ex.error} data-testid="exports-error" />}
        {ex.notice && <NoticeBanner data-testid="exports-notice">{ex.notice}</NoticeBanner>}

        <Reveal>
          <Card tone="sage" as="section" className="space-y-5 shadow-brutal-xl">
            <div className="space-y-1">
              <Badge tone="avail">{t("unitBadge")}</Badge>
              <h2 className="text-4xl text-ink">
                {t("rescuedTotalsPrefix")} (
                <CountUp
                  target={ex.impact?.completedReservationsCount ?? 0}
                  data-testid="exports-completed-count"
                />{" "}
                {t("completedSuffix")})
              </h2>
              <p className="text-xs font-bold text-ink/80">
                {ex.impact?.unitIntegrityNote ?? t("unitIntegrityFallback")}
              </p>
            </div>

            {ex.loading ? (
              <SkeletonCard tone="cream" lines={2} />
            ) : !ex.impact || ex.impact.totalsByUnit.length === 0 ? (
              <EmptyState
                title={t("emptyTitle")}
                description={t("emptyDesc")}
                data-testid="exports-impact-empty"
              />
            ) : (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {ex.impact.totalsByUnit.map((row, idx) => {
                    const num = Number(row.totalCollected);
                    const isFractional = row.quantityUnit === "kg" || row.quantityUnit === "litre";
                    return (
                      <Card
                        key={row.quantityUnit}
                        tone={idx % 2 === 0 ? "cream" : "gold"}
                        elevated={false}
                        className="space-y-1"
                      >
                        <Badge tone="ink">{row.quantityUnit}</Badge>
                        <div dir="ltr" className="inline-block">
                          <CountUp
                            target={num}
                            decimals={isFractional ? 2 : 0}
                            className="block pt-1 font-display-heading text-5xl text-forest"
                          />
                        </div>
                        <p className="text-xs font-extrabold text-ink/75">
                          {t("acrossRescues", { count: row.completedReservationsCount })}
                        </p>
                      </Card>
                    );
                  })}
                </div>

                <div className="overflow-x-auto rounded-[16px] border-2 border-ink bg-cream">
                  <table
                    data-testid="exports-impact-table"
                    className="w-full border-collapse text-start text-xs"
                  >
                    <thead className="bg-ink text-cream">
                      <tr>
                        <th className="p-3 font-extrabold uppercase">{t("colUnit")}</th>
                        <th className="p-3 font-extrabold uppercase">{t("colTotalCollected")}</th>
                        <th className="p-3 font-extrabold uppercase">{t("colCompletedRescues")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ex.impact.totalsByUnit.map((row) => (
                        <tr
                          key={row.quantityUnit}
                          data-testid={`exports-unit-row-${row.quantityUnit}`}
                          className="border-t-2 border-ink/15 font-bold"
                        >
                          <td className="p-3 uppercase">{row.quantityUnit}</td>
                          <td dir="ltr" className="p-3 font-display-heading text-xl text-forest">
                            {row.totalCollected}
                          </td>
                          <td className="p-3">{row.completedReservationsCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Card>
        </Reveal>

        <Reveal delayMs={100}>
          <Card tone="cream" as="section" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-3xl text-ink">
                {t("previewPrefix")} (
                <span data-testid="exports-preview-count">{ex.preview?.rowCount ?? 0}</span>{" "}
                {t("rowsSuffix")})
              </h2>
              <Badge tone="peach">Asia/Karachi PKT</Badge>
            </div>

            {ex.preview && ex.preview.rows.length > 0 ? (
              <div className="overflow-x-auto rounded-[16px] border-2 border-ink bg-white">
                <table className="w-full border-collapse text-start text-xs">
                  <thead className="bg-peach">
                    <tr>
                      {ex.preview.columns.map((col) => (
                        <th
                          key={col}
                          className="border-b-2 border-ink p-2 font-extrabold whitespace-nowrap"
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {ex.preview.rows.slice(0, 25).map((row, idx) => (
                      <tr key={idx} className="border-t border-ink/15 font-semibold">
                        {ex.preview!.columns.map((col) => (
                          <td key={col} className="p-2 whitespace-nowrap">
                            {row[col]}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs font-bold text-ink/75">{t("noRecordsInWindow")}</p>
            )}
          </Card>
        </Reveal>
      </div>
    </main>
  );
}
