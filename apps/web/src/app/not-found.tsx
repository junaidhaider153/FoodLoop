import { getTranslations } from "next-intl/server";
import { ButtonLink, Card, Stamp } from "@/components/ui";

export default async function NotFoundPage() {
  const t = await getTranslations("notFound");

  return (
    <main data-testid="not-found-page" className="mx-auto max-w-3xl px-4 py-12 sm:py-16">
      <div className="relative">
        <div className="mb-4 sm:absolute sm:end-[-12px] sm:-top-5 sm:z-10">
          <Stamp label={t("stamp")} tone="urgent" size="md" />
        </div>

        <Card tone="gold" className="space-y-5 p-6 shadow-brutal-xl sm:p-10">
          <p
            dir="ltr"
            className="font-display-heading text-[clamp(96px,18vw,200px)] leading-[0.85] text-ink"
          >
            404
          </p>
          <h1 className="text-4xl text-ink sm:text-5xl">{t("heading")}</h1>
          <p className="max-w-lg text-base font-semibold text-ink/85">{t("description")}</p>
          <div className="flex flex-wrap gap-3 pt-2">
            <ButtonLink href="/" variant="forest" size="lg">
              {t("backHome")}
            </ButtonLink>
            <ButtonLink href="/ngo/discover" variant="cream" size="lg">
              {t("discoverSurplus")}
            </ButtonLink>
            <ButtonLink href="/donor/listings" variant="orange" size="lg">
              {t("donorListings")}
            </ButtonLink>
            <ButtonLink href="/help" variant="sage" size="lg">
              {t("rescueGuide")}
            </ButtonLink>
          </div>
        </Card>
      </div>
    </main>
  );
}
