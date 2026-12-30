import { getTranslations } from "next-intl/server";
import { Badge, Card, PageBanner, Reveal } from "@/components/ui";

export default async function TermsPage() {
  const t = await getTranslations("terms");

  return (
    <main data-testid="terms-page" className="overflow-x-clip">
      <PageBanner
        tone="orange"
        badge={<Badge tone="ink">{t("badge")}</Badge>}
        title={t("title")}
        subtitle={t("subtitle")}
      />

      <div className="mx-auto max-w-3xl space-y-5 px-4 py-8">
        <Reveal delayMs={0}>
          <Card tone="cream" as="section" className="space-y-2">
            <h2 className="text-3xl text-ink">{t("s1Title")}</h2>
            <p className="text-sm font-semibold text-ink/85">{t("s1Body")}</p>
          </Card>
        </Reveal>

        <Reveal delayMs={80}>
          <Card tone="gold" as="section" className="space-y-2">
            <h2 className="text-3xl text-ink">{t("s2Title")}</h2>
            <p data-testid="terms-verified-disclaimer" className="text-sm font-semibold text-ink/90">
              {t("s2Body")}
            </p>
          </Card>
        </Reveal>

        <Reveal delayMs={160}>
          <Card tone="sage" as="section" className="space-y-2">
            <h2 className="text-3xl text-ink">{t("s3Title")}</h2>
            <ul className="list-disc space-y-1.5 ps-5 text-sm font-semibold text-ink/85">
              <li>
                <strong>{t("s3DonorLabel")}</strong> {t("s3DonorBody")}
              </li>
              <li>
                <strong>{t("s3NgoLabel")}</strong> {t("s3NgoBody")}
              </li>
            </ul>
          </Card>
        </Reveal>
      </div>
    </main>
  );
}
