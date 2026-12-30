import { Badge, Card, PageBanner, Reveal } from "@/components/ui";

export default function TermsPage() {
  return (
    <main data-testid="terms-page" className="overflow-x-clip">
      <PageBanner
        tone="orange"
        badge={<Badge tone="ink">Punjab Pilot Operational Terms</Badge>}
        title="Operational Terms & Food Safety Responsibilities"
        subtitle="Pre-pilot operational terms for Punjab, Pakistan. Pending legal counsel review prior to public launch."
      />

      <div className="mx-auto max-w-3xl space-y-5 px-4 py-8">
        <Reveal delayMs={0}>
          <Card tone="cream" as="section" className="space-y-2">
            <h2 className="text-3xl text-ink">1. Platform Role</h2>
            <p className="text-sm font-semibold text-ink/85">
              FoodLoop operates strictly as a digital coordination and recordkeeping platform
              connecting verified Food Donors with verified Recipient Organizations. FoodLoop does{" "}
              <strong>not</strong> prepare, inspect, store, transport, sell, or certify the
              microbiological safety, allergen absence, or temperature history of any food listing.
            </p>
          </Card>
        </Reveal>

        <Reveal delayMs={80}>
          <Card tone="gold" as="section" className="space-y-2">
            <h2 className="text-3xl text-ink">2. Meaning of the &ldquo;Verified&rdquo; Badge</h2>
            <p data-testid="terms-verified-disclaimer" className="text-sm font-semibold text-ink/90">
              FoodLoop verified administrative registration records only (such as Punjab Food
              Authority license details, Punjab Charity Commission registration, and NACTA
              proscribed-list screening at onboarding); this does <strong>not</strong> imply Punjab
              Food Authority endorsement or per-listing food-safety inspection.
            </p>
          </Card>
        </Reveal>

        <Reveal delayMs={160}>
          <Card tone="sage" as="section" className="space-y-2">
            <h2 className="text-3xl text-ink">
              3. Party Responsibilities (Punjab PFA 2019 Regulations)
            </h2>
            <ul className="list-disc space-y-1.5 pl-5 text-sm font-semibold text-ink/85">
              <li>
                <strong>Food Donors (&ldquo;Food Operators&rdquo;):</strong> Responsible for
                accurate preparation time, expiry, storage condition, allergen disclosure, hygiene,
                and attesting that listed food is fit for human consumption at handover.
              </li>
              <li>
                <strong>Recipient Organizations (&ldquo;Donor Organizations&rdquo;):</strong>{" "}
                Responsible for timely pickup, hygienic transport, inspection at handover, two-party
                receipt confirmation, and safe onward distribution to beneficiaries.
              </li>
            </ul>
          </Card>
        </Reveal>
      </div>
    </main>
  );
}
