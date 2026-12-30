import { Badge, ButtonLink, Card } from "@/components/ui";

const TICKER_ITEMS = [
  "Verified Food Donors",
  "Verified Recipient NGOs",
  "Row-Locked Partial Holds",
  "15% PFA Shelf-Life Gate",
  "~400m Fuzzed Discovery",
  "Delegated QR + 6-Digit PIN",
  "Two-Party Handover Proof",
  "Schedule I/II CSV Exports",
];

export default function HomePage() {
  return (
    <main className="overflow-x-clip">
      {/* Hero */}
      <header className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[1.2fr_1fr] lg:py-16">
        <div className="space-y-6">
          <Badge tone="sage">Punjab Pilot · Open-Source Food Rescue</Badge>
          <h1 className="text-[clamp(56px,13vw,138px)] leading-[0.94] text-ink">
            Don&apos;t bin it.{" "}
            <em className="inline-block -rotate-2 rounded-[0.12em] bg-orange px-2 not-italic text-ink">
              Loop
            </em>{" "}
            <span className="text-forest">it.</span>
          </h1>
          <p className="max-w-lg text-lg font-semibold leading-relaxed text-ink/85 sm:text-xl">
            Verified bakeries, caterers, and restaurants post surplus food in under a minute.
            Verified nearby welfare organizations reserve and collect it before the clock runs out.
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <ButtonLink href="/donor/listings/new" variant="gold" size="lg" data-testid="hero-list-food">
              List surplus food
            </ButtonLink>
            <ButtonLink href="/ngo/discover" variant="forest" size="lg" data-testid="hero-find-food">
              Find nearby food
            </ButtonLink>
            <ButtonLink href="/register" variant="cream" size="lg" data-testid="hero-register">
              Register org
            </ButtonLink>
          </div>
          <p className="text-xs font-bold text-ink/70">
            FoodLoop coordinates verified organizations and records only; it does not inspect or
            certify individual food batches.
          </p>
        </div>

        {/* Playful stacked workflow preview cards — safely clipped for 360px */}
        <div className="relative mx-auto w-full max-w-[340px] overflow-hidden py-4 sm:max-w-[380px]">
          <div className="relative mx-auto h-[370px] w-full max-w-[320px] sm:h-[400px] sm:max-w-[350px]">
            <div
              aria-hidden="true"
              className="absolute right-0 top-0 z-20 grid h-24 w-24 rotate-12 place-items-center rounded-full border-[2.5px] border-ink bg-orange p-2 text-center font-display-heading text-base leading-none text-ink shadow-brutal-sm"
            >
              Zero double-booking
            </div>

            <div className="absolute left-0 top-4 z-10 w-[250px] -rotate-3 rounded-[24px] border-[2.5px] border-ink bg-sage p-4 shadow-brutal-lg sm:w-[270px]">
              <p className="text-[11px] font-extrabold uppercase tracking-wide text-ink/70">
                Step 1 · Published
              </p>
              <h2 className="mt-1 text-2xl text-ink">Cooked Meals</h2>
              <p className="text-xs font-bold text-ink/80">~400m area label · PFA attested</p>
              <span className="mt-2 inline-block rounded-full border-2 border-ink bg-cream px-3 py-0.5 text-xs font-extrabold">
                Stock locked in Postgres
              </span>
            </div>

            <div className="absolute right-0 top-[132px] z-10 w-[250px] rotate-2 rounded-[24px] border-[2.5px] border-ink bg-gold p-4 shadow-brutal-lg sm:w-[270px]">
              <p className="text-[11px] font-extrabold uppercase tracking-wide text-ink/70">
                Step 2 · Reserved
              </p>
              <h2 className="mt-1 text-2xl text-ink">Partial Hold</h2>
              <p className="text-xs font-bold text-ink/80">Retry-safe Idempotency-Key</p>
              <span className="mt-2 inline-block rounded-full border-2 border-ink bg-soon px-3 py-0.5 text-xs font-extrabold text-ink">
                15-min max hold ceiling
              </span>
            </div>

            <div className="absolute left-3 top-[252px] z-10 w-[250px] -rotate-1 rounded-[24px] border-[2.5px] border-ink bg-peach p-4 shadow-brutal-lg sm:w-[270px]">
              <p className="text-[11px] font-extrabold uppercase tracking-wide text-ink/70">
                Step 3 · Handover
              </p>
              <h2 className="mt-1 text-2xl text-ink">QR + 6-Digit PIN</h2>
              <p className="text-xs font-bold text-ink/80">Driver needs no account</p>
              <span className="mt-2 inline-block rounded-full border-2 border-ink bg-avail px-3 py-0.5 text-xs font-extrabold text-cream">
                Two-party completed
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Bold Marquee Ticker */}
      <div
        aria-hidden="true"
        className="overflow-hidden whitespace-nowrap border-y-[3px] border-ink bg-forest py-3.5 text-cream"
      >
        <div className="inline-block font-display-heading text-2xl uppercase animate-fl-marquee sm:text-3xl">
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

      {/* Three Moves */}
      <section className="bg-sage px-4 py-14 sm:px-6 sm:py-20">
        <div className="mx-auto max-w-6xl space-y-8">
          <h2 className="text-5xl text-ink sm:text-7xl">
            Three moves.
            <br />
            Zero waste.
          </h2>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            <Card
              tone="orange"
              className="flex min-h-[260px] flex-col justify-between shadow-brutal-xl md:-rotate-1"
            >
              <span className="font-display-heading text-8xl leading-[0.8] opacity-90">1</span>
              <div className="space-y-2 pt-4">
                <h3 className="text-4xl text-ink">List</h3>
                <p className="text-sm font-semibold text-ink/90">
                  Post surplus in a 45-second mobile form with Repeat Last Listing and automatic
                  Punjab PFA 15% remaining shelf-life checks.
                </p>
              </div>
            </Card>

            <Card
              tone="gold"
              className="flex min-h-[260px] flex-col justify-between shadow-brutal-xl md:rotate-1"
            >
              <span className="font-display-heading text-8xl leading-[0.8] opacity-90">2</span>
              <div className="space-y-2 pt-4">
                <h3 className="text-4xl text-ink">Reserve</h3>
                <p className="text-sm font-semibold text-ink/90">
                  Verified NGOs claim all or part of a batch. PostgreSQL row locks guarantee zero
                  double-booking under spike contention.
                </p>
              </div>
            </Card>

            <Card
              tone="forest"
              className="flex min-h-[260px] flex-col justify-between shadow-brutal-xl md:-rotate-1"
            >
              <span className="font-display-heading text-8xl leading-[0.8] text-cream/90">3</span>
              <div className="space-y-2 pt-4">
                <h3 className="text-4xl text-cream">Collect</h3>
                <p className="text-sm font-semibold text-cream/90">
                  Share a single-use QR + 6-digit PIN pass with your driver. Donor &amp; NGO both
                  confirm quantities for clean PFA Schedule I/II records.
                </p>
              </div>
            </Card>
          </div>
        </div>
      </section>

      {/* Built for Punjab Regulatory Clarity */}
      <section className="px-4 py-14 sm:px-6 sm:py-20">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 md:grid-cols-3">
          <Card tone="cream" className="space-y-2">
            <Badge tone="avail">Privacy by Design</Badge>
            <h3 className="pt-1 text-3xl text-ink">~400m Fuzzed Discovery</h3>
            <p className="text-sm font-semibold text-ink/80">
              Nearby search queries snapped neighborhood cells only. Exact street addresses unlock
              exclusively after a donor accepts your reservation.
            </p>
          </Card>

          <Card tone="peach" className="space-y-2">
            <Badge tone="res">Verified Records</Badge>
            <h3 className="pt-1 text-3xl text-ink">PFA, PCC &amp; NACTA</h3>
            <p className="text-sm font-semibold text-ink/80">
              Admin review checks PFA licenses, Punjab Charity Commission certificates, and NACTA
              screening in an immutable audit trail.
            </p>
          </Card>

          <Card tone="sage" className="space-y-2">
            <Badge tone="gold">Unit Integrity</Badge>
            <h3 className="pt-1 text-3xl text-ink">Completed-Only Reports</h3>
            <p className="text-sm font-semibold text-ink/80">
              Impact totals count only verified completed pickups separated strictly by unit (kg,
              portion, tray, box) with one-click Schedule I/II CSV exports.
            </p>
          </Card>
        </div>
      </section>

      {/* Closing CTA */}
      <section className="border-t-[3px] border-ink bg-forest px-4 py-14 text-center text-cream sm:px-6 sm:py-20">
        <div className="mx-auto max-w-3xl space-y-6">
          <h2 className="text-5xl text-cream sm:text-7xl">Close the loop.</h2>
          <p className="mx-auto max-w-xl text-base font-semibold text-cream/85 sm:text-lg">
            Onboard your kitchen or welfare organization in minutes, or read the operational rescue
            guide before your first pickup.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <ButtonLink href="/register" variant="gold" size="lg">
              Join as Food Donor
            </ButtonLink>
            <ButtonLink href="/register" variant="cream" size="lg">
              Join as Recipient NGO
            </ButtonLink>
            <ButtonLink href="/help" variant="orange" size="lg">
              Read Rescue Guide
            </ButtonLink>
          </div>
        </div>
      </section>
    </main>
  );
}
