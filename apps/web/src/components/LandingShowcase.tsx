"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, ButtonLink, CountdownPill, ProgressBar } from "@/components/ui";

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

/**
 * 7-band neo-brutalist poster landing page aligned to FoodLoop's bold design language
 * while staying 100% honest to FoodLoop v1.5 (no fabricated rescue counts, no mock AI).
 */
export function LandingShowcase() {
  // Hydration-safe base timestamp initialized strictly client-side so ticking countdowns never mismatch SSR
  const [baseMs, setBaseMs] = useState<number | null>(null);
  const [previewTake, setPreviewTake] = useState<number>(20);

  useEffect(() => {
    setBaseMs(Date.now());
  }, []);

  const isoInMinutes = (mins: number) =>
    baseMs !== null ? new Date(baseMs + mins * 60_000).toISOString() : "";

  return (
    <main className="overflow-x-clip">
      {/* BAND 1 (Cream): Hero */}
      <header className="mx-auto grid max-w-[1240px] grid-cols-1 items-center gap-8 px-4 pb-16 pt-6 sm:px-7 lg:grid-cols-[1.25fr_1fr] lg:pb-20 lg:pt-8">
        <div>
          <h1 className="text-[clamp(60px,11vw,160px)] leading-[0.95] tracking-[-0.01em] text-ink">
            Don&apos;t bin it.{" "}
            <em className="inline-block -rotate-2 rounded-[0.12em] bg-orange px-[0.12em] not-italic text-ink">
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

        {/* Wide staggered 3-card preview stack + tilted circular sticker */}
        <div className="relative mx-auto w-full max-w-[340px] sm:max-w-[460px]">
          <div className="relative h-[430px] sm:h-[440px]">
            <div
              aria-hidden="true"
              className="absolute right-0 top-0 z-20 grid h-24 w-24 rotate-[14deg] place-items-center rounded-full border-[2.5px] border-ink bg-orange p-2 text-center font-display-heading text-[18px] leading-none text-ink shadow-brutal-sm sm:-right-1.5 sm:-top-2.5 sm:h-[112px] sm:w-[112px] sm:text-[21px]"
            >
              Verified Punjab Pilot
            </div>

            <div className="absolute left-0 top-2.5 z-10 w-[255px] -rotate-3 rounded-[24px] border-[2.5px] border-ink bg-sage p-[18px] shadow-brutal-lg sm:w-[300px] sm:-rotate-[5deg]">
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

            <div className="absolute right-0 top-[132px] z-10 w-[255px] rotate-2 rounded-[24px] border-[2.5px] border-ink bg-gold p-[18px] shadow-brutal-lg sm:top-[122px] sm:w-[300px] sm:rotate-[4deg]">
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

            <div className="absolute left-3 top-[268px] z-10 w-[255px] -rotate-1 rounded-[24px] border-[2.5px] border-ink bg-peach p-[18px] shadow-brutal-lg sm:left-7 sm:top-[260px] sm:w-[300px] sm:-rotate-[2deg]">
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
          <h2 className="mb-9 text-[clamp(48px,8vw,110px)] leading-[0.95] text-ink">
            Three moves.
            <br />
            Zero waste.
          </h2>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            <div className="flex min-h-[290px] flex-col justify-between rounded-[28px] border-[2.5px] border-ink bg-orange p-7 shadow-brutal-xl md:-rotate-[1.5deg]">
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

            <div className="flex min-h-[290px] flex-col justify-between rounded-[28px] border-[2.5px] border-ink bg-gold p-7 shadow-brutal-xl md:rotate-[1deg]">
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

            <div className="flex min-h-[290px] flex-col justify-between rounded-[28px] border-[2.5px] border-ink bg-forest p-7 text-cream shadow-brutal-xl md:-rotate-[0.8deg]">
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
          </div>
        </div>
      </section>

      {/* BAND 4 (Cream): Hungry People. Ticking Clocks. */}
      <section className="bg-cream px-4 py-16 sm:px-7 sm:py-20">
        <div className="mx-auto max-w-[1240px]">
          <div className="mb-9 flex flex-wrap items-end justify-between gap-4">
            <h2 className="text-[clamp(48px,8vw,110px)] leading-[0.95] text-ink">
              Hungry people.
              <br />
              Ticking clocks.
            </h2>
            <Badge tone="peach">Interactive Rescue Preview</Badge>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Preview Card 1: Urgent */}
            <article className="grid content-start gap-3 rounded-[26px] border-[2.5px] border-ink bg-cream p-6 shadow-brutal-lg">
              <Badge tone="urgent" className="justify-self-start">
                Available
              </Badge>
              <h3 className="text-[36px] text-ink">Sandwiches</h3>
              <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
                <span>Sunrise Bakery · 8 platters</span>
                {baseMs !== null && <CountdownPill targetIso={isoInMinutes(9)} />}
              </div>
              <ProgressBar value={8} max={8} label="8 of 8 platters available" />
              <div className="pt-1">
                <ButtonLink href="/ngo/discover" variant="orange" className="w-full">
                  Reserve all 8
                </ButtonLink>
              </div>
            </article>

            {/* Preview Card 2: Interactive Partial Slider */}
            <article className="grid content-start gap-3 rounded-[26px] border-[2.5px] border-ink bg-cream p-6 shadow-brutal-lg">
              <Badge tone="avail" className="justify-self-start">
                Available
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
                  value={previewTake}
                  onChange={(e) => setPreviewTake(Number(e.target.value))}
                  aria-label="Preview partial reservation quantity"
                  className="w-full accent-forest cursor-pointer"
                />
              </label>
              <ProgressBar value={previewTake} max={20} label="Selected portion share" />
              <div className="pt-1">
                <ButtonLink href="/ngo/discover" variant="gold" className="w-full">
                  Reserve {previewTake} portions
                </ButtonLink>
              </div>
            </article>

            {/* Preview Card 3: Ready Stock */}
            <article className="grid content-start gap-3 rounded-[26px] border-[2.5px] border-ink bg-cream p-6 shadow-brutal-lg">
              <Badge tone="avail" className="justify-self-start">
                Available
              </Badge>
              <h3 className="text-[36px] text-ink">Roti Packs</h3>
              <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
                <span>City Dhaba · 30 packs</span>
                {baseMs !== null && <CountdownPill targetIso={isoInMinutes(320)} />}
              </div>
              <ProgressBar value={21} max={30} label="21 of 30 packs available" />
              <div className="pt-1">
                <ButtonLink href="/ngo/discover" variant="forest" className="w-full">
                  Reserve all 30
                </ButtonLink>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* BAND 5 (Sage): Under a Minute. Posted. (Real 45s Listing + PFA 15% Gate) */}
      <section className="bg-sage px-4 py-16 sm:px-7 sm:py-20">
        <div className="mx-auto grid max-w-[1240px] grid-cols-1 items-center gap-8 lg:grid-cols-2">
          <div>
            <h2 className="mb-5 text-[clamp(48px,8vw,110px)] leading-[0.95] text-ink">
              Under a minute.
              <br />
              Posted.
            </h2>
            <p className="max-w-[440px] text-lg font-medium leading-relaxed text-ink sm:text-[20px]">
              Donors tap Repeat Last Listing or fill four quick fields. Built-in Punjab PFA
              shelf-life checks keep every handover safe.
            </p>
            <div className="mt-6">
              <ButtonLink href="/donor/listings/new" variant="orange" size="lg">
                Try the listing form
              </ButtonLink>
            </div>
          </div>

          <div className="rounded-[28px] border-[2.5px] border-ink bg-cream p-6 shadow-brutal-xl">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <span className="font-display-heading text-2xl text-ink">45-Second Donor Form</span>
              <Badge tone="avail">PFA 15% Gate Active</Badge>
            </div>

            <div className="grid gap-3">
              <div className="flex min-h-12 items-center justify-between gap-2 rounded-[14px] border-[2.5px] border-ink bg-white px-3.5 py-2.5 text-sm font-semibold text-ink sm:text-base">
                <span>Chicken Biryani Trays</span>
                <span className="shrink-0 rounded-full border-2 border-ink bg-gold px-2.5 py-0.5 text-[11px] font-extrabold">
                  Repeat last
                </span>
              </div>

              <div className="flex min-h-12 items-center justify-between gap-2 rounded-[14px] border-[2.5px] border-ink bg-white px-3.5 py-2.5 text-sm font-semibold text-ink sm:text-base">
                <span>50 portions · Hot held &gt;60°C</span>
                <span className="shrink-0 rounded-full border-2 border-ink bg-gold px-2.5 py-0.5 text-[11px] font-extrabold">
                  Exact unit
                </span>
              </div>

              <div className="flex min-h-12 items-center justify-between gap-2 rounded-[14px] border-[2.5px] border-ink bg-white px-3.5 py-2.5 text-sm font-semibold text-ink sm:text-base">
                <span>Allergens: Dairy, spices</span>
                <span className="shrink-0 rounded-full border-2 border-ink bg-gold px-2.5 py-0.5 text-[11px] font-extrabold">
                  Donor attested
                </span>
              </div>

              <div className="flex min-h-12 items-center justify-between gap-2 rounded-[14px] border-[2.5px] border-ink bg-white px-3.5 py-2.5 text-sm font-semibold text-ink sm:text-base">
                <span>Collect before 8:00 PM</span>
                <span className="shrink-0 rounded-full border-2 border-ink bg-gold px-2.5 py-0.5 text-[11px] font-extrabold">
                  PFA 15% OK
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* BAND 6 (Full-Bleed Orange): Built for Real Rescue (Truthful v1.5 Guarantees) */}
      <section className="border-y-[3px] border-ink bg-orange px-4 py-16 sm:px-7 sm:py-20">
        <div className="mx-auto max-w-[1240px]">
          <h2 className="mb-8 text-[clamp(48px,8vw,110px)] leading-[0.95] text-ink">
            Built for real rescue
          </h2>
          <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
            <div>
              <span className="block font-display-heading text-[clamp(80px,13vw,185px)] leading-[0.95] text-ink">
                45s
              </span>
              <p className="mt-2 text-lg font-extrabold text-ink">to list surplus on mobile</p>
            </div>
            <div>
              <span className="block font-display-heading text-[clamp(80px,13vw,185px)] leading-[0.95] text-ink">
                15%
              </span>
              <p className="mt-2 text-lg font-extrabold text-ink">
                minimum PFA shelf life enforced
              </p>
            </div>
            <div>
              <span className="block font-display-heading text-[clamp(80px,13vw,185px)] leading-[0.95] text-ink">
                0
              </span>
              <p className="mt-2 text-lg font-extrabold text-ink">
                double-bookings guaranteed
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* BAND 7 (Forest CTA): Close the Loop — sits 100% flush against the dark ink footer */}
      <section className="bg-forest px-4 py-16 text-center text-cream sm:px-7 sm:py-20">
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
      </section>
    </main>
  );
}
