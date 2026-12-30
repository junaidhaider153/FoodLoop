import { Badge, ButtonLink, Card } from "@/components/ui";

export default function HelpPage() {
  return (
    <main data-testid="help-page" className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      <header className="space-y-3">
        <Badge tone="forest" className="bg-forest text-cream">
          Punjab Pilot Field Guide
        </Badge>
        <h1 className="text-5xl text-ink sm:text-6xl">How the FoodLoop rescue works</h1>
        <p className="max-w-2xl text-base font-semibold text-ink/80">
          Practical rules for verified Food Donors and Recipient Organizations coordinating safe,
          concurrency-safe surplus food handovers.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <Card tone="sage" className="space-y-3">
          <Badge tone="ink">1 · Food Safety &amp; PFA 15% Rule</Badge>
          <h2 className="text-3xl text-ink">Publish before shelf life runs low</h2>
          <p className="text-sm font-semibold text-ink/85">
            Every listing separates <strong>Collection Deadline</strong> (latest pickup time) from{" "}
            <strong>Food Safety Expiry</strong>. For Bakery, Dough-Based, Dairy, and Sweets &amp;
            Confectionery items, Punjab PFA 2019 Regulations require at least{" "}
            <strong>15% remaining shelf life</strong> at the collection deadline—FoodLoop blocks
            publishing if less remains.
          </p>
          <p className="text-xs font-bold text-ink/75">
            Food Donors attest hygiene and edibility on every listing; FoodLoop coordinates records
            only and does not inspect food.
          </p>
        </Card>

        <Card tone="gold" className="space-y-3">
          <Badge tone="ink">2 · Fair Holds &amp; Zero Double-Booking</Badge>
          <h2 className="text-3xl text-ink">Hold caps keep stock moving</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-sm font-semibold text-ink/85">
            <li>
              Partial or full reservations lock inventory inside PostgreSQL so two NGOs can never
              claim the same tray.
            </li>
            <li>
              Each Recipient Organization can hold up to <strong>3 pending requests</strong>{" "}
              (auto-expiring after at most 15 minutes) and <strong>5 open reservations</strong> at
              once.
            </li>
            <li>
              Approximate ~400m area labels are shown during discovery; exact street addresses unlock
              only after donor acceptance.
            </li>
          </ul>
        </Card>

        <Card tone="peach" className="space-y-3">
          <Badge tone="ink">3 · Delegated QR + 6-Digit PIN</Badge>
          <h2 className="text-3xl text-ink">Drivers need zero accounts</h2>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm font-semibold text-ink/85">
            <li>
              After acceptance, the NGO coordinator generates a single-use{" "}
              <strong>Pickup Pass</strong> (QR + 6-digit PIN) and shares it with their van driver
              (including via WhatsApp).
            </li>
            <li>
              At pickup, the donor enters the 6-digit PIN on the handover keypad and records the
              actual handed-over quantity (partial pickups automatically return uncollected stock
              while the listing is open).
            </li>
            <li>
              The NGO confirms receipt to mark the rescue <strong>COMPLETED</strong>. Only completed
              rescues count in impact analytics and PFA Schedule I/II CSV exports.
            </li>
          </ol>
        </Card>

        <Card tone="cream" className="space-y-3">
          <Badge tone="urgent">4 · Disputes, Privacy &amp; Support</Badge>
          <h2 className="text-3xl text-ink">When counts don&apos;t match</h2>
          <p className="text-sm font-semibold text-ink/85">
            Before handover, either party can cancel cleanly. Once the donor confirms handover with
            the driver&apos;s PIN, cancellations lock out—if quantities disagree or food quality is
            questioned, open a <strong>Dispute</strong> so a platform administrator can review the
            immutable event timeline and reconcile inventory.
          </p>
          <div className="flex flex-wrap gap-2 pt-2">
            <ButtonLink href="/privacy" variant="cream" size="sm">
              Privacy Notice (PECA)
            </ButtonLink>
            <ButtonLink href="/terms" variant="cream" size="sm">
              Operational Terms
            </ButtonLink>
            <ButtonLink href="mailto:security@foodloop.pk" variant="orange" size="sm">
              Contact security@foodloop.pk
            </ButtonLink>
          </div>
        </Card>
      </div>

      <Card tone="forest" className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-3xl text-cream">Ready to start rescuing?</h2>
          <p className="text-sm font-semibold text-cream/85">
            Register your organization, upload your PFA / PCC credentials, or sign in to continue.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <ButtonLink href="/register" variant="gold">
            Create account
          </ButtonLink>
          <ButtonLink href="/login" variant="cream">
            Sign in
          </ButtonLink>
        </div>
      </Card>
    </main>
  );
}
