"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import {
  Badge,
  Button,
  ButtonLink,
  CountUp,
  CountdownPill,
  ProgressBar,
  Reveal,
  Stamp,
  useToast,
} from "@/components/ui";

const TICKER_KEYS = [
  "ticker1",
  "ticker2",
  "ticker3",
  "ticker4",
  "ticker5",
  "ticker6",
  "ticker7",
  "ticker8",
] as const;

const FORM_PREVIEW_KEYS = [
  { textKey: "field1Text", badgeKey: "field1Badge" },
  { textKey: "field2Text", badgeKey: "field2Badge" },
  { textKey: "field3Text", badgeKey: "field3Badge" },
  { textKey: "field4Text", badgeKey: "field4Badge" },
] as const;

export function LandingShowcase() {
  const t = useTranslations("landing");
  const { showToast } = useToast();
  const [baseMs, setBaseMs] = useState<number | null>(null);
  const [previewTake, setPreviewTake] = useState<number>(20);
  const [stampedCards, setStampedCards] = useState<Record<string, boolean>>({});
  const [visibleBadges, setVisibleBadges] = useState<number>(0);
  const formSectionRef = useRef<HTMLDivElement | null>(null);
  const badgeTimersRef = useRef<number[]>([]);

  useEffect(() => {
    setBaseMs(Date.now());
  }, []);

  const triggerBadgeSequence = () => {
    badgeTimersRef.current.forEach((timer) => window.clearTimeout(timer));
    badgeTimersRef.current = [];
    setVisibleBadges(0);
    FORM_PREVIEW_KEYS.forEach((_, idx) => {
      const timer = window.setTimeout(() => {
        setVisibleBadges(idx + 1);
      }, 220 * (idx + 1));
      badgeTimersRef.current.push(timer);
    });
  };

  useEffect(() => {
    const el = formSectionRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setVisibleBadges(FORM_PREVIEW_KEYS.length);
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setVisibleBadges(FORM_PREVIEW_KEYS.length);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            triggerBadgeSequence();
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.25 }
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      badgeTimersRef.current.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);

  const isoInMinutes = (mins: number) =>
    baseMs !== null ? new Date(baseMs + mins * 60_000).toISOString() : "";

  const handlePreviewReserve = (id: string, summary: string) => {
    setStampedCards((prev) => ({ ...prev, [id]: true }));
    showToast(t("previewToast", { summary }));
  };

  return (
    <main className="overflow-x-clip">
      {/* BAND 1 (Cream): Hero */}
      <header className="mx-auto grid max-w-[1240px] grid-cols-1 items-center gap-8 px-4 pb-16 pt-6 sm:px-7 lg:grid-cols-[1.25fr_1fr] lg:pb-20 lg:pt-8">
        <div>
          <h1 className="text-[clamp(52px,10.5vw,152px)] leading-[0.95] tracking-[-0.01em] text-ink">
            {t("heroTitleStart")}{" "}
            <em className="inline-block -rotate-2 rounded-[0.12em] bg-orange px-[0.12em] not-italic text-ink transition-transform duration-200 hover:rotate-0">
              {t("heroTitleHighlight")}
            </em>{" "}
            <span className="text-forest">{t("heroTitleEnd")}</span>
          </h1>
          <p className="my-6 max-w-[480px] text-lg font-medium leading-relaxed text-ink sm:text-[20px]">
            {t("heroSubtitle")}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <ButtonLink href="/donor/listings/new" variant="gold" size="lg" data-testid="hero-list-food">
              {t("listFood")}
            </ButtonLink>
            <ButtonLink href="/ngo/discover" variant="forest" size="lg" data-testid="hero-find-food">
              {t("findFood")}
            </ButtonLink>
          </div>
          <p className="mt-4 text-xs font-bold text-ink/70">
            {t("newOrgPrefix")}{" "}
            <Link href="/register" data-testid="hero-register" className="underline hover:text-forest">
              {t("registerLink")}
            </Link>
          </p>
        </div>

        {/* Wide staggered 3-card preview stack with gentle float + hover lift */}
        <div className="relative mx-auto w-full max-w-[340px] sm:max-w-[460px]">
          <div className="relative h-[430px] sm:h-[440px]">
            <div
              aria-hidden="true"
              className="absolute right-0 top-0 z-20 grid h-24 w-24 rotate-[14deg] place-items-center rounded-full border-[2.5px] border-ink bg-orange p-2 text-center font-display-heading text-[16px] leading-tight text-ink shadow-brutal-sm transition-transform duration-200 hover:scale-105 hover:rotate-6 sm:-right-1.5 sm:-top-2.5 sm:h-[112px] sm:w-[112px] sm:text-[18px]"
            >
              {t("sticker")}
            </div>

            <div className="animate-fl-float-a absolute left-0 top-2.5 z-10 w-[255px] -rotate-3 rounded-[24px] border-[2.5px] border-ink bg-sage p-[18px] shadow-brutal-lg transition-shadow duration-200 hover:z-30 hover:shadow-brutal-xl sm:w-[300px] sm:-rotate-[5deg]">
              <h2 className="mb-1 text-[26px] text-ink sm:text-[28px]">{t("stackCard1Title")}</h2>
              <p className="text-xs font-semibold text-ink">{t("stackCard1Meta")}</p>
              <div className="mt-2">
                {baseMs !== null ? (
                  <CountdownPill targetIso={isoInMinutes(185)} />
                ) : (
                  <span className="inline-block rounded-full border-2 border-ink bg-cream px-3 py-0.5 text-xs font-extrabold">
                    {t("stackCard1Fallback")}
                  </span>
                )}
              </div>
            </div>

            <div className="animate-fl-float-b absolute right-0 top-[132px] z-10 w-[255px] rotate-2 rounded-[24px] border-[2.5px] border-ink bg-gold p-[18px] shadow-brutal-lg transition-shadow duration-200 hover:z-30 hover:shadow-brutal-xl sm:top-[122px] sm:w-[300px] sm:rotate-[4deg]">
              <h2 className="mb-1 text-[26px] text-ink sm:text-[28px]">{t("stackCard2Title")}</h2>
              <p className="text-xs font-semibold text-ink">{t("stackCard2Meta")}</p>
              <div className="mt-2">
                {baseMs !== null ? (
                  <CountdownPill targetIso={isoInMinutes(42)} />
                ) : (
                  <span className="inline-block rounded-full border-2 border-ink bg-soon px-3 py-0.5 text-xs font-extrabold">
                    {t("stackCard2Fallback")}
                  </span>
                )}
              </div>
            </div>

            <div className="animate-fl-float-c absolute left-3 top-[268px] z-10 w-[255px] -rotate-1 rounded-[24px] border-[2.5px] border-ink bg-peach p-[18px] shadow-brutal-lg transition-shadow duration-200 hover:z-30 hover:shadow-brutal-xl sm:left-7 sm:top-[260px] sm:w-[300px] sm:-rotate-[2deg]">
              <h2 className="mb-1 text-[26px] text-ink sm:text-[28px]">{t("stackCard3Title")}</h2>
              <p className="text-xs font-semibold text-ink">{t("stackCard3Meta")}</p>
              <div className="mt-2">
                {baseMs !== null ? (
                  <CountdownPill targetIso={isoInMinutes(9)} />
                ) : (
                  <span className="inline-block rounded-full border-2 border-ink bg-urgent px-3 py-0.5 text-xs font-extrabold text-cream">
                    {t("stackCard3Fallback")}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* BAND 2 (Forest Marquee) */}
      <div
        dir="ltr"
        aria-hidden="true"
        className="overflow-hidden whitespace-nowrap border-y-[3px] border-ink bg-forest py-3.5 text-cream"
      >
        <div className="inline-block font-display-heading text-[26px] uppercase animate-fl-marquee sm:text-[30px]">
          {[0, 1].map((dup) => (
            <span key={dup}>
              {TICKER_KEYS.map((key) => (
                <span key={`${dup}-${key}`}>
                  {t(key)}
                  <b className="mx-5 text-gold">✺</b>
                </span>
              ))}
            </span>
          ))}
        </div>
      </div>

      {/* BAND 3 (Sage): Three Moves. Zero Waste. */}
      <section className="bg-sage px-4 py-16 sm:px-7 sm:py-20">
        <div className="mx-auto max-w-[1240px]">
          <Reveal>
            <h2 className="mb-9 text-[clamp(44px,7.5vw,106px)] leading-[0.95] text-ink">
              {t("threeMovesLine1")}
              <br />
              {t("threeMovesLine2")}
            </h2>
          </Reveal>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            <Reveal delayMs={0}>
              <div className="card-interactive flex min-h-[290px] h-full flex-col justify-between rounded-[28px] border-[2.5px] border-ink bg-orange p-7 shadow-brutal-xl md:-rotate-[1.5deg]">
                <span dir="ltr" className="font-display-heading text-[110px] leading-[0.8] opacity-90 sm:text-[120px]">
                  1
                </span>
                <div>
                  <h3 className="mb-1.5 mt-3.5 text-[40px] text-ink">{t("move1Title")}</h3>
                  <p className="text-base font-medium text-ink">{t("move1Body")}</p>
                </div>
              </div>
            </Reveal>

            <Reveal delayMs={100}>
              <div className="card-interactive flex min-h-[290px] h-full flex-col justify-between rounded-[28px] border-[2.5px] border-ink bg-gold p-7 shadow-brutal-xl md:rotate-[1deg]">
                <span dir="ltr" className="font-display-heading text-[110px] leading-[0.8] opacity-90 sm:text-[120px]">
                  2
                </span>
                <div>
                  <h3 className="mb-1.5 mt-3.5 text-[40px] text-ink">{t("move2Title")}</h3>
                  <p className="text-base font-medium text-ink">{t("move2Body")}</p>
                </div>
              </div>
            </Reveal>

            <Reveal delayMs={200}>
              <div className="card-interactive flex min-h-[290px] h-full flex-col justify-between rounded-[28px] border-[2.5px] border-ink bg-forest p-7 text-cream shadow-brutal-xl md:-rotate-[0.8deg]">
                <span dir="ltr" className="font-display-heading text-[110px] leading-[0.8] text-cream/90 sm:text-[120px]">
                  3
                </span>
                <div>
                  <h3 className="mb-1.5 mt-3.5 text-[40px] text-cream">{t("move3Title")}</h3>
                  <p className="text-base font-medium text-cream/95">{t("move3Body")}</p>
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* BAND 4 (Cream): Hungry People. Ticking Clocks. */}
      <section className="bg-cream px-4 py-16 sm:px-7 sm:py-20">
        <div className="mx-auto max-w-[1240px]">
          <Reveal>
            <div className="mb-9 flex flex-wrap items-end justify-between gap-4">
              <h2 className="text-[clamp(44px,7.5vw,106px)] leading-[0.95] text-ink">
                {t("hungryLine1")}
                <br />
                {t("hungryLine2")}
              </h2>
              <Badge tone="peach">{t("interactivePreviewBadge")}</Badge>
            </div>
          </Reveal>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Preview Card 1 */}
            <Reveal delayMs={0}>
              <article className="card-interactive grid h-full content-start gap-3 rounded-[26px] border-[2.5px] border-ink bg-cream p-6 shadow-brutal-lg">
                <Badge tone={stampedCards.sandwiches ? "res" : "urgent"} className="justify-self-start">
                  {stampedCards.sandwiches ? t("reserved") : t("available")}
                </Badge>
                <h3 className="text-[34px] text-ink">{t("card1Title")}</h3>
                <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
                  <span>{t("card1Meta")}</span>
                  {baseMs !== null && <CountdownPill targetIso={isoInMinutes(9)} />}
                </div>
                <ProgressBar value={stampedCards.sandwiches ? 0 : 8} max={8} label={t("card1Meta")} />
                <div className="pt-1">
                  {stampedCards.sandwiches ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Stamp label={t("reserved")} tone="res" />
                      <ButtonLink href="/ngo/discover" variant="cream" size="sm">
                        {t("liveFeed")}
                      </ButtonLink>
                    </div>
                  ) : (
                    <Button
                      variant="orange"
                      className="w-full"
                      onClick={() => handlePreviewReserve("sandwiches", t("card1Toast"))}
                    >
                      {t("card1Cta")}
                    </Button>
                  )}
                </div>
              </article>
            </Reveal>

            {/* Preview Card 2 */}
            <Reveal delayMs={100}>
              <article className="card-interactive grid h-full content-start gap-3 rounded-[26px] border-[2.5px] border-ink bg-cream p-6 shadow-brutal-lg">
                <Badge tone={stampedCards.meals ? "res" : "avail"} className="justify-self-start">
                  {stampedCards.meals ? t("reserved") : t("available")}
                </Badge>
                <h3 className="text-[34px] text-ink">{t("card2Title")}</h3>
                <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
                  <span>{t("card2Meta")}</span>
                  {baseMs !== null && <CountdownPill targetIso={isoInMinutes(185)} />}
                </div>
                <label className="block space-y-1.5 text-sm font-semibold text-ink">
                  <span>
                    {t("card2TakePrefix")} <strong className="font-extrabold">{previewTake}</strong>{" "}
                    {t("card2TakeSuffix")}
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={20}
                    disabled={Boolean(stampedCards.meals)}
                    value={previewTake}
                    onChange={(e) => setPreviewTake(Number(e.target.value))}
                    aria-label={t("card2Title")}
                    className="w-full accent-forest cursor-pointer"
                  />
                </label>
                <ProgressBar value={previewTake} max={20} label={t("card2Meta")} />
                <div className="pt-1">
                  {stampedCards.meals ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Stamp label={t("reserved")} tone="res" />
                      <ButtonLink href="/ngo/discover" variant="cream" size="sm">
                        {t("liveFeed")}
                      </ButtonLink>
                    </div>
                  ) : (
                    <Button
                      variant="gold"
                      className="w-full"
                      onClick={() =>
                        handlePreviewReserve("meals", t("card2Toast", { count: previewTake }))
                      }
                    >
                      {t("card2Cta", { count: previewTake })}
                    </Button>
                  )}
                </div>
              </article>
            </Reveal>

            {/* Preview Card 3 */}
            <Reveal delayMs={200}>
              <article className="card-interactive grid h-full content-start gap-3 rounded-[26px] border-[2.5px] border-ink bg-cream p-6 shadow-brutal-lg">
                <Badge tone={stampedCards.roti ? "res" : "avail"} className="justify-self-start">
                  {stampedCards.roti ? t("reserved") : t("available")}
                </Badge>
                <h3 className="text-[34px] text-ink">{t("card3Title")}</h3>
                <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
                  <span>{t("card3Meta")}</span>
                  {baseMs !== null && <CountdownPill targetIso={isoInMinutes(320)} />}
                </div>
                <ProgressBar value={stampedCards.roti ? 0 : 21} max={30} label={t("card3Meta")} />
                <div className="pt-1">
                  {stampedCards.roti ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Stamp label={t("reserved")} tone="res" />
                      <ButtonLink href="/ngo/discover" variant="cream" size="sm">
                        {t("liveFeed")}
                      </ButtonLink>
                    </div>
                  ) : (
                    <Button
                      variant="forest"
                      className="w-full"
                      onClick={() => handlePreviewReserve("roti", t("card3Toast"))}
                    >
                      {t("card3Cta")}
                    </Button>
                  )}
                </div>
              </article>
            </Reveal>
          </div>
        </div>
      </section>

      {/* BAND 5 (Sage): Under a Minute. Posted. */}
      <section className="bg-sage px-4 py-16 sm:px-7 sm:py-20">
        <div
          ref={formSectionRef}
          className="mx-auto grid max-w-[1240px] grid-cols-1 items-center gap-8 lg:grid-cols-2"
        >
          <Reveal>
            <h2 className="mb-5 text-[clamp(44px,7.5vw,106px)] leading-[0.95] text-ink">
              {t("underMinuteLine1")}
              <br />
              {t("underMinuteLine2")}
            </h2>
            <p className="max-w-[440px] text-lg font-medium leading-relaxed text-ink sm:text-[20px]">
              {t("underMinuteBody")}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <ButtonLink href="/donor/listings/new" variant="orange" size="lg">
                {t("tryListingForm")}
              </ButtonLink>
              <Button
                variant="cream"
                size="lg"
                onClick={() => {
                  triggerBadgeSequence();
                  showToast(t("replayToast"));
                }}
              >
                {t("replayChecks")}
              </Button>
            </div>
          </Reveal>

          <Reveal delayMs={120}>
            <div className="rounded-[28px] border-[2.5px] border-ink bg-cream p-6 shadow-brutal-xl">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <span className="font-display-heading text-2xl text-ink">{t("formPreviewHeading")}</span>
                <Badge tone="avail">{t("pfaGateActive")}</Badge>
              </div>

              <div className="grid gap-3">
                {FORM_PREVIEW_KEYS.map((field, idx) => {
                  const shown = visibleBadges > idx;
                  return (
                    <div
                      key={field.textKey}
                      className="flex min-h-12 items-center justify-between gap-2 rounded-[14px] border-[2.5px] border-ink bg-white px-3.5 py-2.5 text-sm font-semibold text-ink sm:text-base"
                    >
                      <span>{t(field.textKey)}</span>
                      <span
                        className={[
                          "shrink-0 rounded-full border-2 border-ink bg-gold px-2.5 py-0.5 text-[11px] font-extrabold transition-all duration-300",
                          shown ? "translate-x-0 scale-100 opacity-100" : "translate-x-2 scale-90 opacity-0",
                        ].join(" ")}
                      >
                        {t(field.badgeKey)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* BAND 6 (Full-Bleed Orange): Built for Real Rescue */}
      <section className="border-y-[3px] border-ink bg-orange px-4 py-16 sm:px-7 sm:py-20">
        <div className="mx-auto max-w-[1240px]">
          <Reveal>
            <h2 className="mb-8 text-[clamp(44px,7.5vw,106px)] leading-[0.95] text-ink">
              {t("builtTitle")}
            </h2>
          </Reveal>
          <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
            <Reveal delayMs={0}>
              <div dir="ltr" className="inline-block">
                <CountUp
                  target={45}
                  suffix="s"
                  className="font-display-heading text-[clamp(80px,13vw,185px)] leading-[0.95] text-ink"
                />
              </div>
              <p className="mt-2 text-lg font-extrabold text-ink">{t("stat1Label")}</p>
            </Reveal>
            <Reveal delayMs={120}>
              <div dir="ltr" className="inline-block">
                <CountUp
                  target={15}
                  suffix="%"
                  className="font-display-heading text-[clamp(80px,13vw,185px)] leading-[0.95] text-ink"
                />
              </div>
              <p className="mt-2 text-lg font-extrabold text-ink">{t("stat2Label")}</p>
            </Reveal>
            <Reveal delayMs={240}>
              <div dir="ltr" className="inline-block">
                <CountUp
                  target={0}
                  className="font-display-heading text-[clamp(80px,13vw,185px)] leading-[0.95] text-ink"
                />
              </div>
              <p className="mt-2 text-lg font-extrabold text-ink">{t("stat3Label")}</p>
            </Reveal>
          </div>
        </div>
      </section>

      {/* BAND 7 (Forest CTA): Close the Loop */}
      <section className="bg-forest px-4 py-16 text-center text-cream sm:px-7 sm:py-20">
        <Reveal>
          <div className="mx-auto max-w-[1240px]">
            <h2 className="mb-7 text-[clamp(44px,7.5vw,106px)] leading-[0.95] text-cream">
              {t("ctaTitle")}
            </h2>
            <div className="flex flex-wrap justify-center gap-3">
              <ButtonLink href="/register" variant="gold" size="lg">
                {t("joinDonor")}
              </ButtonLink>
              <ButtonLink href="/register" variant="cream" size="lg">
                {t("joinNgo")}
              </ButtonLink>
            </div>
          </div>
        </Reveal>
      </section>
    </main>
  );
}
