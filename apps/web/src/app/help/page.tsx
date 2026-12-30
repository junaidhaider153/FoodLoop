import { Badge, ButtonLink, Card, PageBanner, Reveal } from "@/components/ui";

const FAQ_ITEMS = [
  {
    q: "Why did FoodLoop block my Bakery or Dairy listing from publishing?",
    a: "Under Punjab PFA (Disposal of Excess Food) Regulations 2019, Bakery, Dough-Based, Dairy, and Sweets & Confectionery items must have at least 15% of their total shelf life remaining at the collection deadline. Move the collection deadline earlier to leave safe transport and distribution time.",
  },
  {
    q: "How many pending holds can one NGO place at the same time?",
    a: "Each Recipient Organization may hold up to 3 pending REQUESTED holds (expiring automatically after at most 15 minutes) and up to 5 open reservations simultaneously. This prevents hoarding and keeps surplus moving to active vans.",
  },
  {
    q: "Does my delivery driver need a FoodLoop login to collect food?",
    a: "No. Once a donor accepts a reservation, the NGO coordinator generates a single-use Delegated Pickup Pass (6-digit PIN + opaque QR code) and forwards it to the driver via WhatsApp or SMS. The donor verifies the PIN on the handover keypad.",
  },
  {
    q: "What happens if fewer portions are handed over than reserved?",
    a: "Partial collection is supported natively. Both parties confirm the actual handed-over quantity; uncollected portions automatically return to the donor's available pool while the collection deadline is still open.",
  },
  {
    q: "What if the donor and NGO disagree on the handed-over quantity?",
    a: "Once the donor confirms handover with the driver's PIN, cancellations lock out. Any mismatch automatically opens a DISPUTED case so a platform administrator can inspect the immutable event timeline and resolve inventory accurately.",
  },
];

export default function HelpPage() {
  return (
    <main data-testid="help-page" className="overflow-x-clip">
      <PageBanner
        tone="sage"
        badge={<Badge tone="forest">Punjab Pilot Field Guide</Badge>}
        title="How the FoodLoop rescue works"
        subtitle="Clear operational rules for verified Food Donors and Recipient Organizations coordinating safe, double-booking-free surplus pickups."
        sticker="No driver login needed"
      />

      {/* Numbered Steps Band */}
      <section className="bg-cream px-4 py-12 sm:px-6 sm:py-16">
        <div className="mx-auto grid max-w-5xl grid-cols-1 gap-6 md:grid-cols-2">
          <Reveal delayMs={0}>
            <Card tone="orange" interactive className="flex h-full flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-2">
                <span className="font-display-heading text-7xl leading-[0.8] text-ink">1</span>
                <Badge tone="ink">PFA 15% Rule</Badge>
              </div>
              <div className="space-y-2">
                <h2 className="text-3xl text-ink">List with safe deadlines</h2>
                <p className="text-sm font-semibold text-ink/90">
                  Separate <strong>Collection Deadline</strong> from{" "}
                  <strong>Food Safety Expiry</strong>. Bakery, Dough, Dairy, and Sweets require at
                  least <strong>15% remaining shelf life</strong> at pickup. Donors attest hygiene
                  on every batch.
                </p>
              </div>
            </Card>
          </Reveal>

          <Reveal delayMs={90}>
            <Card tone="gold" interactive className="flex h-full flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-2">
                <span className="font-display-heading text-7xl leading-[0.8] text-ink">2</span>
                <Badge tone="ink">Hold Limits</Badge>
              </div>
              <div className="space-y-2">
                <h2 className="text-3xl text-ink">Fair locks &amp; ~400m privacy</h2>
                <p className="text-sm font-semibold text-ink/90">
                  Nearby discovery shows snapped ~400m neighborhoods only. Exact street addresses
                  unlock after donor acceptance. Caps of <strong>3 pending holds</strong> and{" "}
                  <strong>5 open pickups</strong> keep stock fair.
                </p>
              </div>
            </Card>
          </Reveal>

          <Reveal delayMs={180}>
            <Card tone="peach" interactive className="flex h-full flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-2">
                <span className="font-display-heading text-7xl leading-[0.8] text-ink">3</span>
                <Badge tone="ink">QR + 6-Digit PIN</Badge>
              </div>
              <div className="space-y-2">
                <h2 className="text-3xl text-ink">Two-party driver handover</h2>
                <p className="text-sm font-semibold text-ink/90">
                  Share a single-use 6-digit PIN or opaque QR pass with your van driver (no account
                  needed). Donor enters the PIN first, then the NGO confirms receipt to mark the
                  rescue <strong>COMPLETED</strong>.
                </p>
              </div>
            </Card>
          </Reveal>

          <Reveal delayMs={270}>
            <Card tone="sage" interactive className="flex h-full flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-2">
                <span className="font-display-heading text-7xl leading-[0.8] text-ink">4</span>
                <Badge tone="urgent">Disputes &amp; Exports</Badge>
              </div>
              <div className="space-y-2">
                <h2 className="text-3xl text-ink">Immutable records &amp; CSVs</h2>
                <p className="text-sm font-semibold text-ink/90">
                  Only completed rescues count in unit-separated totals and quarterly PFA Schedule
                  I/II CSV exports. Quantity disagreements go to Admin Dispute Resolution with an
                  immutable event log.
                </p>
              </div>
            </Card>
          </Reveal>
        </div>
      </section>

      {/* Interactive Accordion FAQ Band */}
      <section className="border-t-[3px] border-ink bg-peach px-4 py-12 sm:px-6 sm:py-16">
        <div className="mx-auto max-w-4xl space-y-6">
          <Reveal>
            <h2 className="text-4xl text-ink sm:text-6xl">Common questions</h2>
          </Reveal>
          <div className="space-y-3">
            {FAQ_ITEMS.map((item, idx) => (
              <Reveal key={item.q} delayMs={idx * 60}>
                <details className="group rounded-[22px] border-[2.5px] border-ink bg-cream p-4 shadow-brutal-sm transition-shadow open:shadow-brutal-lg">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-extrabold text-ink">
                    <span className="text-base">{item.q}</span>
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-ink bg-gold font-display-heading text-xl leading-none transition-transform duration-200 group-open:rotate-45">
                      +
                    </span>
                  </summary>
                  <p className="mt-3 border-t-2 border-ink/15 pt-3 text-sm font-semibold leading-relaxed text-ink/85">
                    {item.a}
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
            <h2 className="text-4xl text-cream sm:text-5xl">Need help or security support?</h2>
            <p className="max-w-xl text-sm font-semibold text-cream/85">
              Review our PECA privacy notice, operational terms, or contact the pilot team directly.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/register" variant="gold">
              Create account
            </ButtonLink>
            <ButtonLink href="/privacy" variant="cream">
              Privacy (PECA)
            </ButtonLink>
            <ButtonLink href="mailto:security@foodloop.pk" variant="orange">
              security@foodloop.pk
            </ButtonLink>
          </div>
        </div>
      </section>
    </main>
  );
}
