export default function TermsPage() {
  return (
    <main data-testid="terms-page" className="mx-auto max-w-3xl space-y-4 p-4 text-sm">
      <h1 className="text-xl font-semibold">Operational Terms &amp; Food Safety Responsibilities</h1>
      <p className="text-xs">
        Pre-pilot operational terms for Punjab, Pakistan. Pending legal counsel review prior to
        public launch.
      </p>

      <section className="space-y-1 border p-3">
        <h2 className="font-semibold">1. Platform Role</h2>
        <p>
          FoodLoop operates strictly as a digital coordination and recordkeeping platform connecting
          verified Food Donors with verified Recipient Organizations. FoodLoop does{" "}
          <strong>not</strong> prepare, inspect, store, transport, sell, or certify the
          microbiological safety, allergen absence, or temperature history of any food listing.
        </p>
      </section>

      <section className="space-y-1 border p-3">
        <h2 className="font-semibold">2. Meaning of the &ldquo;Verified&rdquo; Badge</h2>
        <p data-testid="terms-verified-disclaimer">
          FoodLoop verified administrative registration records only (such as Punjab Food Authority
          license details, Punjab Charity Commission registration, and NACTA proscribed-list
          screening at onboarding); this does <strong>not</strong> imply Punjab Food Authority
          endorsement or per-listing food-safety inspection.
        </p>
      </section>

      <section className="space-y-1 border p-3">
        <h2 className="font-semibold">3. Party Responsibilities (Punjab PFA 2019 Regulations)</h2>
        <ul className="list-disc pl-5 space-y-1">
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
      </section>
    </main>
  );
}
