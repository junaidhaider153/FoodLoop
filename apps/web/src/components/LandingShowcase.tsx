"use client";

import Link from "next/link";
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

const TICKER_ITEMS = [
  "Fresh Bread",
  "Verified Donors",
  "Partial Reservations",
  "Biryani Boxes",
  "QR + 6-Digit PIN Pickup",
  "Verified Punjab NGOs",
  "Roti Packs",
  "Zero Double-Booking",
];

const FORM_PREVIEW_FIELDS = [
  { text: "Chicken Biryani Trays", badge: "Repeat last" },
  { text: "50 portions · Hot held >60°C", badge: "Exact unit" },
  { text: "Allergens: Dairy, spices", badge: "Donor attested" },
  { text: "Collect before 8:00 PM", badge: "PFA 15% OK" },
];

/**
 * 7-band neo-brutalist poster landing page with rich, hydration-safe animations:
 * - Floating / hover-lift hero stack + tilting sticker
 * - Interactive `RESERVED` rubber-stamp pop + toast on preview cards
 * - Sequential staggered badge reveal on Band 5 (real 45s listing + PFA 15% gate)
 * - Scroll-triggered `CountUp` number roll on Band 6 (truthful v1.5 guarantees)
 */
export function LandingShowcase() {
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
    badgeTimersRef.current.forEach((t) => window.clearTimeout(t));
    badgeTimersRef.current = [];
    setVisibleBadges(0);
    FORM_PREVIEW_FIELDS.forEach((_, idx) => {
      const t = window.setTimeout(() => {
        setVisibleBadges(idx + 1);
      }, 220 * (idx + 1));
      badgeTimersRef.current.push(t);
    });
  };

  useEffect(() => {
    const el = formSectionRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setVisibleBadges(FORM_PREVIEW_FIELDS.length);
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setVisibleBadges(FORM_PREVIEW_FIELDS.length);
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
      badgeTimersRef.current.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  const isoInMinutes = (mins: number) =>
    baseMs !== null ? new Date(baseMs + mins * 60_000).toISOString() : "";

  const handlePreviewReserve = (id: string, summary: string) => {
    setStampedCards((prev) => ({ ...prev, [id]: true }));
    showToast(`Preview stamped: ${summary} — sign in as an NGO to claim live surplus`);
  };

  return (
    <main className="overflow-x-clip">
      {/* BAND 1 (Cream): Hero */}
      <header className="mx-auto grid max-w-[1240px] grid-cols-1 items-center gap-8 px-4 pb-16 pt-6 sm:px-7 lg:grid-cols-[1.25fr_1fr] lg:pb-20 lg:pt-8">
        <div>
          <h1 className="text-[clamp(60px,11vw,160px)] leading-[0.95] tracking-[-0.01em] text-ink">
            Don&apos;t bin it.{" "}
            <em className="inline-block -rotate-2 rounded-[0.12em] bg-orange px-[0.12em] not-italic text-ink transition-transform duration-200 hover:rotate-0">
              Loop
            </em>{" "}
            <span className="text-forest">it.</span>
          </h1>
          <p className="my-6 max-w-[480px] text-lg font-medium leading-relaxed text-ink sm:text-[20px]">
            Bakeries and restaurants post leftover food. Nearby NGOs grab it before the clock runs
            out.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <ButtonLink href="/donor/listings/new" variant="gold" size="lg" data-testid="hero-list-food">
              List food
            </ButtonLink>
            <ButtonLink href="/ngo/discover" variant="forest" size="lg" data-testid="hero-find-food">
              Find food
            </ButtonLink>
          </div>
          <p className="mt-4 text-xs font-bold text-ink/70">
            New organization?{" "}
            <Link href="/register" data-testid="hero-register" className="underline hover:text-forest">
              Register for Punjab verification
            </Link>
            .
          </p>
        </div>

        {/* Wide staggered 3-card preview stack with gentle float + hover lift */}
        <div className="relative mx-auto w-full max-w-[340px] sm:max-w-[460px]">
          <div className="relative h-[430px] sm:h-[440px]">
            <div
              aria-hidden="true"
              className="absolute right-0 top-0 z-20 grid h-24 w-24 rotate-[14deg] place-items-center rounded-full border-[2.5px] border-ink bg-orange p-2 text-center font-display-heading text-[18px] leading-none text-ink shadow-brutal-sm transition-transform duration-200 hover:scale-105 hover:rotate-6 sm:-right-1.5 sm:-top-2.5 sm:h-[112px] sm:w-[112px] sm:text-[21px]"
            >
              Verified Punjab Pilot
            </div>

            <div className="animate-fl-float-a absolute left-0 top-2.5 z-10 w-[255px] -rotate-3 rounded-[24px] border-[2.5px] border-ink bg-sage p-[18px] shadow-brutal-lg transition-shadow duration-200 hover:z-30 hover:shadow-brutal-xl sm:w-[300px] sm:-rotate-[5deg]">
              <h2 className="mb-1 text-[28px] text-ink sm:text-[30px]">Sunrise Bread</h2>
              <p className="text-xs font-semibold text-ink">20 portions · 1.2 km</p>
              <div className="mt-2">
                {baseMs !== null ? (
                  <CountdownPill targetIso={isoInMinutes(185)} />
                ) : (
                  <span className="inline-block rounded-full border-2 border-ink bg-cream px-3 py-0.5 text-xs font-extrabold">
                    3h 05m left
                  </span>
                )}
              </div>
            </div>

            <div className="animate-fl-float-b absolute right-0 top-[132px] z-10 w-[255px] rotate-2 rounded-[24px] border-[2.5px] border-ink bg-gold p-[18px] shadow-brutal-lg transition-shadow duration-200 hover:z-30 hover:shadow-brutal-xl sm:top-[122px] sm:w-[300px] sm:rotate-[4deg]">
              <h2 className="mb-1 text-[28px] text-ink sm:text-[30px]">Biryani Boxes</h2>
              <p className="text-xs font-semibold text-ink">12 boxes · 3 km</p>
              <div className="mt-2">
                {baseMs !== null ? (
                  <CountdownPill targetIso={isoInMinutes(42)} />
                ) : (
                  <span className="inline-block rounded-full border-2 border-ink bg-soon px-3 py-0.5 text-xs font-extrabold">
                    42m left
                  </span>
                )}
              </div>
            </div>

            <div className="animate-fl-float-c absolute left-3 top-[268px] z-10 w-[255px] -rotate-1 rounded-[24px] border-[2.5px] border-ink bg-peach p-[18px] shadow-brutal-lg transition-shadow duration-200 hover:z-30 hover:shadow-brutal-xl sm:left-7 sm:top-[260px] sm:w-[300px] sm:-rotate-[2deg]">
              <h2 className="mb-1 text-[28px] text-ink sm:text-[30px]">Sandwiches</h2>
              <p className="text-xs font-semibold text-ink">8 platters · 0.8 km</p>
              <div className="mt-2">
                {baseMs !== null ? (
                  <CountdownPill targetIso={isoInMinutes(9)} />
                ) : (
                  <span className="inline-block rounded-full border-2 border-ink bg-urgent px-3 py-0.5 text-xs font-extrabold text-cream">
                    9m left
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* BAND 2 (Forest Marquee) */}
      <div
        aria-hidden="true"
        className="overflow-hidden whitespace-nowrap border-y-[3px] border-ink bg-forest py-3.5 text-cream"
      >
        <div className="inline-block font-display-heading text-[26px] uppercase animate-fl-marquee sm:text-[30px]">
          {[0, 1].map((dup) => (
            <span key={dup}>
              {TICKER_ITEMS.map((item) => (
                <span key={`${dup}-${item}`}>
                  {item}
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
            <h2 className="mb-9 text-[clamp(48px,8vw,110px)] leading-[0.95] text-ink">
              Three moves.
              <br />
              Zero waste.
            </h2>
          </Reveal>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            <Reveal delayMs={0}>
              <div className="card-interactive flex min-h-[290px] h-full flex-col justify-between rounded-[28px] border-[2.5px] border-ink bg-orange p-7 shadow-brutal-xl md:-rotate-[1.5deg]">
                <span className="font-display-heading text-[110px] leading-[0.8] opacity-90 sm:text-[120px]">
                  1
                </span>
                <div>
                  <h3 className="mb-1.5 mt-3.5 text-[44px] text-ink">List</h3>
                  <p className="text-base font-medium text-ink">
                    Post leftover batches in under a minute with built-in freshness checks.
                  </p>
                </div>
              </div>
            </Reveal>

            <Reveal delayMs={100}>
              <div className="card-interactive flex min-h-[290px] h-full flex-col justify-between rounded-[28px] border-[2.5px] border-ink bg-gold p-7 shadow-brutal-xl md:rotate-[1deg]">
                <span className="font-display-heading text-[110px] leading-[0.8] opacity-90 sm:text-[120px]">
                  2
                </span>
                <div>
                  <h3 className="mb-1.5 mt-3.5 text-[44px] text-ink">Reserve</h3>
                  <p className="text-base font-medium text-ink">
                    NGOs take all or part. The quantity locks so nobody double-books.
                  </p>
                </div>
              </div>
            </Reveal>

            <Reveal delayMs={200}>
              <div className="card-interactive flex min-h-[290px] h-full flex-col justify-between rounded-[28px] border-[2.5px] border-ink bg-forest p-7 text-cream shadow-brutal-xl md:-rotate-[0.8deg]">
                <span className="font-display-heading text-[110px] leading-[0.8] text-cream/90 sm:text-[120px]">
                  3
                </span>
                <div>
                  <h3 className="mb-1.5 mt-3.5 text-[44px] text-cream">Collect</h3>
                  <p className="text-base font-medium text-cream/95">
                    Show the pickup code. Food nobody claims expires by itself.
                  </p>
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
              <h2 className="text-[clamp(48px,8vw,110px)] leading-[0.95] text-ink">
                Hungry people.
                <br />
                Ticking clocks.
              </h2>
              <Badge tone="peach">Interactive Rescue Preview</Badge>
            </div>
          </Reveal>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Preview Card 1: Urgent */}
            <Reveal delayMs={0}>
              <article className="card-interactive grid h-full content-start gap-3 rounded-[26px] border-[2.5px] border-ink bg-cream p-6 shadow-brutal-lg">
                <Badge tone={stampedCards.sandwiches ? "res" : "urgent"} className="justify-self-start">
                  {stampedCards.sandwiches ? "Reserved" : "Available"}
                </Badge>
                <h3 className="text-[36px] text-ink">Sandwiches</h3>
                <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
                  <span>Sunrise Bakery · 8 platters</span>
                  {baseMs !== null && <CountdownPill targetIso={isoInMinutes(9)} />}
                </div>
                <ProgressBar
                  value={stampedCards.sandwiches ? 0 : 8}
                  max={8}
                  label="8 of 8 platters available"
                />
                <div className="pt-1">
                  {stampedCards.sandwiches ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Stamp label="Reserved" tone="res" />
                      <ButtonLink href="/ngo/discover" variant="cream" size="sm">
                        Live feed →
                      </ButtonLink>
                    </div>
                  ) : (
                    <Button
                      variant="orange"
                      className="w-full"
                      onClick={() => handlePreviewReserve("sandwiches", "8 platters of Sandwiches")}
                    >
                      Reserve all 8
                    </Button>
                  )}
                </div>
              </article>
            </Reveal>

            {/* Preview Card 2: Interactive Partial Slider */}
            <Reveal delayMs={100}>
              <article className="card-interactive grid h-full content-start gap-3 rounded-[26px] border-[2.5px] border-ink bg-cream p-6 shadow-brutal-lg">
                <Badge tone={stampedCards.meals ? "res" : "avail"} className="justify-self-start">
                  {stampedCards.meals ? "Reserved" : "Available"}
                </Badge>
                <h3 className="text-[36px] text-ink">Fresh Meals</h3>
                <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
                  <span>Sunrise Bakery · 20 portions</span>
                  {baseMs !== null && <CountdownPill targetIso={isoInMinutes(185)} />}
                </div>
                <label className="block space-y-1.5 text-sm font-semibold text-ink">
                  <span>
                    Take <strong className="font-extrabold">{previewTake}</strong> of 20
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={20}
                    disabled={Boolean(stampedCards.meals)}
                    value={previewTake}
                    onChange={(e) => setPreviewTake(Number(e.target.value))}
                    aria-label="Preview partial reservation quantity"
                    className="w-full accent-forest cursor-pointer"
                  />
                </label>
                <ProgressBar value={previewTake} max={20} label="Selected portion share" />
                <div className="pt-1">
                  {stampedCards.meals ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Stamp label="Reserved" tone="res" />
                      <ButtonLink href="/ngo/discover" variant="cream" size="sm">
                        Live feed →
                      </ButtonLink>
                    </div>
                  ) : (
                    <Button
                      variant="gold"
                      className="w-full"
                      onClick={() =>
                        handlePreviewReserve("meals", `${previewTake} portions of Fresh Meals`)
                      }
                    >
                      Reserve {previewTake} portions
                    </Button>
                  )}
                </div>
              </article>
            </Reveal>

            {/* Preview Card 3: Ready Stock */}
            <Reveal delayMs={200}>
              <article className="card-interactive grid h-full content-start gap-3 rounded-[26px] border-[2.5px] border-ink bg-cream p-6 shadow-brutal-lg">
                <Badge tone={stampedCards.roti ? "res" : "avail"} className="justify-self-start">
                  {stampedCards.roti ? "Reserved" : "Available"}
                </Badge>
                <h3 className="text-[36px] text-ink">Roti Packs</h3>
                <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
                  <span>City Dhaba · 30 packs</span>
                  {baseMs !== null && <CountdownPill targetIso={isoInMinutes(320)} />}
                </div>
                <ProgressBar
                  value={stampedCards.roti ? 0 : 21}
                  max={30}
                  label="21 of 30 packs available"
                />
                <div className="pt-1">
                  {stampedCards.roti ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Stamp label="Reserved" tone="res" />
                      <ButtonLink href="/ngo/discover" variant="cream" size="sm">
                        Live feed →
                      </ButtonLink>
                    </div>
                  ) : (
                    <Button
                      variant="forest"
                      className="w-full"
                      onClick={() => handlePreviewReserve("roti", "30 Roti Packs")}
                    >
                      Reserve all 30
                    </Button>
                  )}
                </div>
              </article>
            </Reveal>
          </div>
        </div>
      </section>

      {/* BAND 5 (Sage): Under a Minute. Posted. (Staggered Gold Badge Reveal) */}
      <section className="bg-sage px-4 py-16 sm:px-7 sm:py-20">
        <div
          ref={formSectionRef}
          className="mx-auto grid max-w-[1240px] grid-cols-1 items-center gap-8 lg:grid-cols-2"
        >
          <Reveal>
            <h2 className="mb-5 text-[clamp(48px,8vw,110px)] leading-[0.95] text-ink">
              Under a minute.
              <br />
              Posted.
            </h2>
            <p className="max-w-[440px] text-lg font-medium leading-relaxed text-ink sm:text-[20px]">
              Donors tap Repeat Last Listing or fill four quick fields. Built-in Punjab PFA
              shelf-life checks keep every handover safe.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <ButtonLink href="/donor/listings/new" variant="orange" size="lg">
                Try the listing form
              </ButtonLink>
              <Button
                variant="cream"
                size="lg"
                onClick={() => {
                  triggerBadgeSequence();
                  showToast("PFA 15% shelf-life & attestation checks verified");
                }}
              >
                Replay checks
              </Button>
            </div>
          </Reveal>

          <Reveal delayMs={120}>
            <div className="rounded-[28px] border-[2.5px] border-ink bg-cream p-6 shadow-brutal-xl">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <span className="font-display-heading text-2xl text-ink">45-Second Donor Form</span>
                <Badge tone="avail">PFA 15% Gate Active</Badge>
              </div>

              <div className="grid gap-3">
                {FORM_PREVIEW_FIELDS.map((field, idx) => {
                  const shown = visibleBadges > idx;
                  return (
                    <div
                      key={field.text}
                      className="flex min-h-12 items-center justify-between gap-2 rounded-[14px] border-[2.5px] border-ink bg-white px-3.5 py-2.5 text-sm font-semibold text-ink sm:text-base"
                    >
                      <span>{field.text}</span>
                      <span
                        className={[
                          "shrink-0 rounded-full border-2 border-ink bg-gold px-2.5 py-0.5 text-[11px] font-extrabold transition-all duration-300",
                          shown ? "translate-x-0 scale-100 opacity-100" : "translate-x-2 scale-90 opacity-0",
                        ].join(" ")}
                      >
                        {field.badge}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* BAND 6 (Full-Bleed Orange): Built for Real Rescue (Scroll-Triggered CountUp) */}
      <section className="border-y-[3px] border-ink bg-orange px-4 py-16 sm:px-7 sm:py-20">
        <div className="mx-auto max-w-[1240px]">
          <Reveal>
            <h2 className="mb-8 text-[clamp(48px,8vw,110px)] leading-[0.95] text-ink">
              Built for real rescue
            </h2>
          </Reveal>
          <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
            <Reveal delayMs={0}>
              <CountUp
                target={45}
                suffix="s"
                className="font-display-heading text-[clamp(80px,13vw,185px)] leading-[0.95] text-ink"
              />
              <p className="mt-2 text-lg font-extrabold text-ink">to list surplus on mobile</p>
            </Reveal>
            <Reveal delayMs={120}>
              <CountUp
                target={15}
                suffix="%"
                className="font-display-heading text-[clamp(80px,13vw,185px)] leading-[0.95] text-ink"
              />
              <p className="mt-2 text-lg font-extrabold text-ink">
                minimum PFA shelf life enforced
              </p>
            </Reveal>
            <Reveal delayMs={240}>
              <CountUp
                target={0}
                className="font-display-heading text-[clamp(80px,13vw,185px)] leading-[0.95] text-ink"
              />
              <p className="mt-2 text-lg font-extrabold text-ink">
                double-bookings guaranteed
              </p>
            </Reveal>
          </div>
        </div>
      </section>

      {/* BAND 7 (Forest CTA): Close the Loop — sits 100% flush against the dark ink footer */}
      <section className="bg-forest px-4 py-16 text-center text-cream sm:px-7 sm:py-20">
        <Reveal>
          <div className="mx-auto max-w-[1240px]">
            <h2 className="mb-7 text-[clamp(48px,8vw,110px)] leading-[0.95] text-cream">
              Close the loop.
            </h2>
            <div className="flex flex-wrap justify-center gap-3">
              <ButtonLink href="/register" variant="gold" size="lg">
                Join as donor
              </ButtonLink>
              <ButtonLink href="/register" variant="cream" size="lg">
                Join as NGO
              </ButtonLink>
            </div>
          </div>
        </Reveal>
      </section>
    </main>
  );
}
