import { Badge, Card, PageBanner, Reveal } from "@/components/ui";

export default function PrivacyPage() {
  return (
    <main data-testid="privacy-page" className="overflow-x-clip">
      <PageBanner
        tone="sage"
        badge={<Badge tone="forest">PECA-Aligned Data Minimization</Badge>}
        title="Privacy Notice & Data Minimization"
        subtitle="Pre-pilot product notice for Pakistan (Punjab). Pending formal legal counsel review before public launch."
      />

      <div className="mx-auto max-w-3xl space-y-5 px-4 py-8">
        <Reveal delayMs={0}>
          <Card tone="cream" as="section" className="space-y-2">
            <h2 className="text-3xl text-ink">1. Regulatory Basis (PECA Data Minimization)</h2>
            <p className="text-sm font-semibold text-ink/85">
              FoodLoop follows data-minimization and security safeguards aligned with Pakistan&apos;s
              Prevention of Electronic Crimes Act (PECA), 2016 (amended 2025). FoodLoop does{" "}
              <strong>not</strong> claim certification or compliance under Pakistan&apos;s draft
              Personal Data Protection Bill (PDPB), which has not been enacted into law.
            </p>
          </Card>
        </Reveal>

        <Reveal delayMs={80}>
          <Card tone="sage" as="section" className="space-y-2">
            <h2 className="text-3xl text-ink">2. What We Collect &amp; What We Never Collect</h2>
            <ul className="list-disc space-y-1.5 pl-5 text-sm font-semibold text-ink/85">
              <li>
                <strong>Collected:</strong> Coordinator account details (name, email, optional phone),
                organization registration records (PFA license, Punjab Charity Commission
                registration), branch pickup location, and operational handover audit logs.
              </li>
              <li>
                <strong>Never Collected:</strong> Names, CNICs, phone numbers, or addresses of
                individual community food beneficiaries.
              </li>
            </ul>
          </Card>
        </Reveal>

        <Reveal delayMs={160}>
          <Card tone="peach" as="section" className="space-y-2">
            <h2 className="text-3xl text-ink">3. Location Privacy &amp; Document Retention</h2>
            <ul className="list-disc space-y-1.5 pl-5 text-sm font-semibold text-ink/85">
              <li>
                Public nearby discovery uses ~400m snapped approximate locations only. Exact donor
                street addresses are revealed exclusively to a verified recipient organization holding
                an <code>ACCEPTED</code> or <code>READY_FOR_PICKUP</code> reservation. Recipient
                shelter addresses are never published.
              </li>
              <li>
                Verification documents are stored in private encrypted object storage and accessed
                only by authorized administrators through short-lived (&le;5 minute) audited signed
                URLs.
              </li>
              <li>
                Default retention windows: rejected application documents are purged after{" "}
                <strong>90 days</strong>; documents of suspended or closed organizations are purged
                after <strong>365 days</strong>.
              </li>
            </ul>
          </Card>
        </Reveal>

        <Reveal delayMs={240}>
          <Card tone="gold" as="section" className="space-y-2">
            <h2 className="text-3xl text-ink">4. Access, Erasure &amp; Security Contact</h2>
            <p className="text-sm font-semibold text-ink/90">
              To request account anonymization/erasure or report a security issue, email{" "}
              <a href="mailto:security@foodloop.pk" className="font-extrabold underline">
                security@foodloop.pk
              </a>
              . Erasure anonymizes personal identifiers and revokes all tokens while retaining
              non-personal statutory donation totals and immutable audit trails required for
              regulatory accountability.
            </p>
          </Card>
        </Reveal>
      </div>
    </main>
  );
}
