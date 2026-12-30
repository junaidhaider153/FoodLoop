export default function PrivacyPage() {
  return (
    <main data-testid="privacy-page" className="mx-auto max-w-3xl space-y-4 p-4 text-sm">
      <h1 className="text-xl font-semibold">Privacy Notice &amp; Data Minimization</h1>
      <p className="text-xs">
        Pre-pilot product notice for Pakistan (Punjab). Pending formal legal counsel review before
        public launch.
      </p>

      <section className="space-y-1 border p-3">
        <h2 className="font-semibold">1. Regulatory Basis (PECA Data Minimization)</h2>
        <p>
          FoodLoop follows data-minimization and security safeguards aligned with Pakistan&apos;s
          Prevention of Electronic Crimes Act (PECA), 2016 (amended 2025). FoodLoop does{" "}
          <strong>not</strong> claim certification or compliance under Pakistan&apos;s draft
          Personal Data Protection Bill (PDPB), which has not been enacted into law.
        </p>
      </section>

      <section className="space-y-1 border p-3">
        <h2 className="font-semibold">2. What We Collect &amp; What We Never Collect</h2>
        <ul className="list-disc pl-5 space-y-1">
          <li>
            <strong>Collected:</strong> Coordinator account details (name, email, optional phone),
            organization registration records (PFA license, Punjab Charity Commission registration),
            branch pickup location, and operational handover audit logs.
          </li>
          <li>
            <strong>Never Collected:</strong> Names, CNICs, phone numbers, or addresses of
            individual community food beneficiaries.
          </li>
        </ul>
      </section>

      <section className="space-y-1 border p-3">
        <h2 className="font-semibold">3. Location Privacy &amp; Document Retention</h2>
        <ul className="list-disc pl-5 space-y-1">
          <li>
            Public nearby discovery uses ~400m snapped approximate locations only. Exact donor
            street addresses are revealed exclusively to a verified recipient organization holding an{" "}
            <code>ACCEPTED</code> or <code>READY_FOR_PICKUP</code> reservation. Recipient shelter
            addresses are never published.
          </li>
          <li>
            Verification documents are stored in private encrypted object storage and accessed only
            by authorized administrators through short-lived (&le;5 minute) audited signed URLs.
          </li>
          <li>
            Default retention windows: rejected application documents are purged after{" "}
            <strong>90 days</strong>; documents of suspended or closed organizations are purged
            after <strong>365 days</strong>.
          </li>
        </ul>
      </section>

      <section className="space-y-1 border p-3">
        <h2 className="font-semibold">4. Access, Erasure &amp; Security Contact</h2>
        <p>
          To request account anonymization/erasure or report a security issue, email{" "}
          <a href="mailto:security@foodloop.pk" className="underline">
            security@foodloop.pk
          </a>
          . Erasure anonymizes personal identifiers and revokes all tokens while retaining
          non-personal statutory donation totals and immutable audit trails required for regulatory
          accountability.
        </p>
      </section>
    </main>
  );
}
