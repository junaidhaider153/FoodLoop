import { Badge, Card } from "@/components/ui";

export default function TermsPage() {
  return (
    <main data-testid="terms-page" className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <header className="space-y-2">
        <Badge tone="orange">Punjab Pilot Operational Terms</Badge>
        <h1 className="text-4xl text-ink sm:text-5xl">
          Operational Terms &amp; Food Safety Responsibilities
        </h1>
        <p className="text-xs font-bold text-ink/75">
          Pre-pilot operational terms for Punjab, Pakistan. Pending legal counsel review prior to
          public launch.
        </p>
      </header>

      <Card tone="cream" as="section" className="space-y-2">
        <h2 className="text-2xl text-ink">1. Platform Role</h2>
        <p className="text-sm font-semibold text-ink/85">
          FoodLoop operates strictly as a digital coordination and recordkeeping platform connecting
          verified Food Donors with verified Recipient Organizations. FoodLoop does{" "}
          <strong>not</strong> prepare, inspect, store, transport, sell, or certify the
          microbiological safety, allergen absence, or temperature history of any food listing.
        </p>
      </Card>

      <Card tone="gold" as="section" className="space-y-2">
        <h2 className="text-2xl text-ink">2. Meaning of the &ldquo;Verified&rdquo; Badge</h2>
        <p data-testid="terms-verified-disclaimer" className="text-sm font-semibold text-ink/90">
          FoodLoop verified administrative registration records only (such as Punjab Food Authority
          license details, Punjab Charity Commission registration, and NACTA proscribed-list
          screening at onboarding); this does <strong>not</strong> imply Punjab Food Authority
          endorsement or per-listing food-safety inspection.
        </p>
      </Card>

      <Card tone="sage" as="section" className="space-y-2">
        <h2 className="text-2xl text-ink">
          3. Party Responsibilities (Punjab PFA 2019 Regulations)
        </h2>
        <ul className="list-disc space-y-1.5 pl-5 text-sm font-semibold text-ink/85">
          <li>
            <strong>Food Donors (&ldquo;Food Operators&rdquo;):</strong> Responsible for accurate
            preparation time, expiry, storage condition, allergen disclosure, hygiene, and attesting
            that listed food is fit for human consumption at handover.
          </li>
          <li>
            <strong>Recipient Organizations (&ldquo;Donor Organizations&rdquo;):</strong>{" "}
            Responsible for timely pickup, hygienic transport, inspection at handover, two-party
            receipt confirmation, and safe onward distribution to beneficiaries.
          </li>
        </ul>
      </Card>
    </main>
  );
}
