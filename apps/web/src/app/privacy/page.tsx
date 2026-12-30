import { getTranslations } from "next-intl/server";
import { Badge, Card, PageBanner, Reveal } from "@/components/ui";

export default async function PrivacyPage() {
  const t = await getTranslations("privacy");

  return (
    <main data-testid="privacy-page" className="overflow-x-clip">
      <PageBanner
        tone="sage"
        badge={<Badge tone="forest">{t("badge")}</Badge>}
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
          <Card tone="sage" as="section" className="space-y-2">
            <h2 className="text-3xl text-ink">{t("s2Title")}</h2>
            <ul className="list-disc space-y-1.5 ps-5 text-sm font-semibold text-ink/85">
              <li>
                <strong>{t("s2CollectedLabel")}</strong> {t("s2CollectedBody")}
              </li>
              <li>
                <strong>{t("s2NeverLabel")}</strong> {t("s2NeverBody")}
              </li>
            </ul>
          </Card>
        </Reveal>

        <Reveal delayMs={160}>
          <Card tone="peach" as="section" className="space-y-2">
            <h2 className="text-3xl text-ink">{t("s3Title")}</h2>
            <ul className="list-disc space-y-1.5 ps-5 text-sm font-semibold text-ink/85">
              <li>{t("s3Item1")}</li>
              <li>{t("s3Item2")}</li>
              <li>{t("s3Item3")}</li>
            </ul>
          </Card>
        </Reveal>

        <Reveal delayMs={240}>
          <Card tone="gold" as="section" className="space-y-2">
            <h2 className="text-3xl text-ink">{t("s4Title")}</h2>
            <p className="text-sm font-semibold text-ink/90">
              {t("s4Prefix")}{" "}
              <a
                href="mailto:security@foodloop.pk"
                dir="ltr"
                className="inline-block font-extrabold underline"
              >
                security@foodloop.pk
              </a>
              . {t("s4Suffix")}
            </p>
          </Card>
        </Reveal>
      </div>
    </main>
  );
}
