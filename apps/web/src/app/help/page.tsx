import { getTranslations } from "next-intl/server";
import { Badge, ButtonLink, Card, PageBanner, Reveal } from "@/components/ui";

const FAQ_KEYS = [
  { q: "faq1Q", a: "faq1A" },
  { q: "faq2Q", a: "faq2A" },
  { q: "faq3Q", a: "faq3A" },
  { q: "faq4Q", a: "faq4A" },
  { q: "faq5Q", a: "faq5A" },
] as const;

export default async function HelpPage() {
  const t = await getTranslations("help");

  return (
    <main data-testid="help-page" className="overflow-x-clip">
      <PageBanner
        tone="sage"
        badge={<Badge tone="forest">{t("badge")}</Badge>}
        title={t("title")}
        subtitle={t("subtitle")}
        sticker={t("sticker")}
      />

      {/* Numbered Steps Band */}
      <section className="bg-cream px-4 py-12 sm:px-6 sm:py-16">
        <div className="mx-auto grid max-w-5xl grid-cols-1 gap-6 md:grid-cols-2">
          <Reveal delayMs={0}>
            <Card tone="orange" interactive className="flex h-full flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-2">
                <span dir="ltr" className="font-display-heading text-7xl leading-[0.8] text-ink">
                  1
                </span>
                <Badge tone="ink">{t("step1Badge")}</Badge>
              </div>
              <div className="space-y-2">
                <h2 className="text-3xl text-ink">{t("step1Title")}</h2>
                <p className="text-sm font-semibold text-ink/90">{t("step1Body")}</p>
              </div>
            </Card>
          </Reveal>

          <Reveal delayMs={90}>
            <Card tone="gold" interactive className="flex h-full flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-2">
                <span dir="ltr" className="font-display-heading text-7xl leading-[0.8] text-ink">
                  2
                </span>
                <Badge tone="ink">{t("step2Badge")}</Badge>
              </div>
              <div className="space-y-2">
                <h2 className="text-3xl text-ink">{t("step2Title")}</h2>
                <p className="text-sm font-semibold text-ink/90">{t("step2Body")}</p>
              </div>
            </Card>
          </Reveal>

          <Reveal delayMs={180}>
            <Card tone="peach" interactive className="flex h-full flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-2">
                <span dir="ltr" className="font-display-heading text-7xl leading-[0.8] text-ink">
                  3
                </span>
                <Badge tone="ink">{t("step3Badge")}</Badge>
              </div>
              <div className="space-y-2">
                <h2 className="text-3xl text-ink">{t("step3Title")}</h2>
                <p className="text-sm font-semibold text-ink/90">{t("step3Body")}</p>
              </div>
            </Card>
          </Reveal>

          <Reveal delayMs={270}>
            <Card tone="sage" interactive className="flex h-full flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-2">
                <span dir="ltr" className="font-display-heading text-7xl leading-[0.8] text-ink">
                  4
                </span>
                <Badge tone="urgent">{t("step4Badge")}</Badge>
              </div>
              <div className="space-y-2">
                <h2 className="text-3xl text-ink">{t("step4Title")}</h2>
                <p className="text-sm font-semibold text-ink/90">{t("step4Body")}</p>
              </div>
            </Card>
          </Reveal>
        </div>
      </section>

      {/* Interactive Accordion FAQ Band */}
      <section className="border-t-[3px] border-ink bg-peach px-4 py-12 sm:px-6 sm:py-16">
        <div className="mx-auto max-w-4xl space-y-6">
          <Reveal>
            <h2 className="text-4xl text-ink sm:text-6xl">{t("faqHeading")}</h2>
          </Reveal>
          <div className="space-y-3">
            {FAQ_KEYS.map((item, idx) => (
              <Reveal key={item.q} delayMs={idx * 60}>
                <details className="group rounded-[22px] border-[2.5px] border-ink bg-cream p-4 shadow-brutal-sm transition-shadow open:shadow-brutal-lg">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-extrabold text-ink">
                    <span className="text-base">{t(item.q)}</span>
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-ink bg-gold font-display-heading text-xl leading-none transition-transform duration-200 group-open:rotate-45">
                      +
                    </span>
                  </summary>
                  <p className="mt-3 border-t-2 border-ink/15 pt-3 text-sm font-semibold leading-relaxed text-ink/85">
                    {t(item.a)}
                  </p>
                </details>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Flush Forest CTA + Contact */}
      <section className="border-t-[3px] border-ink bg-forest px-4 py-14 text-cream sm:px-6">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-6">
          <div className="space-y-2">
            <h2 className="text-4xl text-cream sm:text-5xl">{t("ctaTitle")}</h2>
            <p className="max-w-xl text-sm font-semibold text-cream/85">{t("ctaBody")}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/register" variant="gold">
              {t("createAccount")}
            </ButtonLink>
            <ButtonLink href="/privacy" variant="cream">
              {t("privacyLink")}
            </ButtonLink>
            <ButtonLink href="mailto:security@foodloop.pk" variant="orange">
              <span dir="ltr">security@foodloop.pk</span>
            </ButtonLink>
          </div>
        </div>
      </section>
    </main>
  );
}
