"use client";

import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  CountUp,
  EmptyState,
  ErrorBanner,
  FieldLabel,
  LoadingState,
  NoticeBanner,
  PageBanner,
  Reveal,
  Select,
  SkeletonCard,
  Stamp,
  StatusChip,
  Textarea,
  useToast,
} from "@/components/ui";
import { useAdminQueue, type AdminDecisionFormState } from "@/hooks/use-admin-queue";
import { useAuth } from "@/hooks/use-auth";
import type { AdminOrgQueueItem } from "@/lib/api-client";

function QueueItemCard({
  item,
  busy,
  onOpenDoc,
  onDecide,
}: {
  item: AdminOrgQueueItem;
  busy: boolean;
  onOpenDoc: (docId: string) => Promise<void>;
  onDecide: (
    orgId: string,
    decision: "APPROVED" | "REJECTED" | "SUSPENDED",
    state: AdminDecisionFormState
  ) => Promise<void>;
}) {
  const { showToast } = useToast();
  const [reason, setReason] = useState("");
  const [nactaChecked, setNactaChecked] = useState(false);
  const [pccChecked, setPccChecked] = useState(false);
  const [docsReviewed, setDocsReviewed] = useState(false);

  const state: AdminDecisionFormState = {
    reason,
    nactaProscribedListChecked: nactaChecked,
    pccQrOrPortalChecked: pccChecked,
    documentAuthenticityReviewed: docsReviewed,
  };

  const handleDecision = async (decision: "APPROVED" | "REJECTED" | "SUSPENDED") => {
    await onDecide(item.id, decision, state);
    showToast(`Organization marked ${decision}`);
  };

  return (
    <Card as="article" tone="cream" interactive className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Badge tone={item.type === "FOOD_DONOR" ? "orange" : "res"}>
            {item.type === "FOOD_DONOR" ? "Food Donor" : "Recipient Organization"}
          </Badge>
          <h2 className="mt-1 text-3xl text-ink">{item.displayName}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusChip status={item.verificationStatus} />
          {item.verificationStatus === "APPROVED" && (
            <Stamp label="Approved" tone="avail" size="sm" />
          )}
        </div>
      </header>

      <dl className="grid grid-cols-1 gap-2 rounded-[16px] border-2 border-ink bg-peach p-3 text-xs sm:grid-cols-2">
        <div>
          <dt className="font-extrabold uppercase text-ink/70">Legal Name</dt>
          <dd className="font-bold">{item.legalName}</dd>
        </div>
        <div>
          <dt className="font-extrabold uppercase text-ink/70">PFA License</dt>
          <dd className="font-bold">{item.pfaLicenseNumber ?? "—"}</dd>
        </div>
        <div>
          <dt className="font-extrabold uppercase text-ink/70">PCC Registration</dt>
          <dd className="font-bold">{item.pccRegistrationNumber ?? "—"}</dd>
        </div>
        <div>
          <dt className="font-extrabold uppercase text-ink/70">Contact</dt>
          <dd className="font-bold">
            {item.contactEmail} · {item.contactPhone}
          </dd>
        </div>
        {item.primaryLocation && (
          <div className="sm:col-span-2">
            <dt className="font-extrabold uppercase text-ink/70">Primary Branch</dt>
            <dd className="font-bold">
              {item.primaryLocation.exactAddress}, {item.primaryLocation.areaPublicLabel},{" "}
              {item.primaryLocation.city}
            </dd>
          </div>
        )}
      </dl>

      <section className="space-y-2">
        <h3 className="text-xl text-ink">Verification Documents ({item.documents.length})</h3>
        {item.documents.length === 0 ? (
          <p className="text-xs font-bold text-ink/70">No documents uploaded.</p>
        ) : (
          <ul className="space-y-2">
            {item.documents.map((doc) => (
              <li
                key={doc.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border-2 border-ink bg-sage px-3 py-2 text-xs font-bold"
              >
                <span>
                  {doc.docType} ({doc.detectedMimeType}, {doc.status})
                </span>
                <Button variant="cream" size="sm" onClick={() => void onOpenDoc(doc.id)}>
                  Open Audited Preview (&le;5m)
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <fieldset className="space-y-3 border-t-2 border-ink/15 pt-4 text-sm" disabled={busy}>
        <legend className="font-display-heading text-xl text-ink">
          Verification Checklist &amp; Decision
        </legend>

        <label className="flex cursor-pointer items-center gap-2.5 text-xs font-bold">
          <input
            type="checkbox"
            checked={docsReviewed}
            onChange={(e) => setDocsReviewed(e.target.checked)}
            className="h-4 w-4 accent-forest"
          />
          <span>Uploaded documents authenticity reviewed</span>
        </label>

        <label className="flex cursor-pointer items-center gap-2.5 text-xs font-bold">
          <input
            type="checkbox"
            checked={nactaChecked}
            onChange={(e) => setNactaChecked(e.target.checked)}
            className="h-4 w-4 accent-forest"
          />
          <span>NACTA proscribed organizations list checked (mandatory)</span>
        </label>

        {item.type === "RECIPIENT_NGO" && (
          <label className="flex cursor-pointer items-center gap-2.5 text-xs font-bold">
            <input
              type="checkbox"
              checked={pccChecked}
              onChange={(e) => setPccChecked(e.target.checked)}
              className="h-4 w-4 accent-forest"
            />
            <span>Punjab Charity Commission (PCC) registration verified (mandatory for NGOs)</span>
          </label>
        )}

        <FieldLabel label="Decision Reason" hint="Minimum 5 characters">
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            placeholder="Record verification notes or rejection/suspension reason"
          />
        </FieldLabel>

        <div className="flex flex-wrap gap-2">
          {item.verificationStatus === "UNDER_REVIEW" && (
            <Button variant="forest" size="sm" onClick={() => void handleDecision("APPROVED")}>
              Approve
            </Button>
          )}
          {["UNDER_REVIEW", "PENDING_SUBMISSION"].includes(item.verificationStatus) && (
            <Button variant="orange" size="sm" onClick={() => void handleDecision("REJECTED")}>
              Reject
            </Button>
          )}
          {item.verificationStatus !== "SUSPENDED" && (
            <Button variant="danger" size="sm" onClick={() => void handleDecision("SUSPENDED")}>
              Suspend
            </Button>
          )}
        </div>
      </fieldset>
    </Card>
  );
}

export default function AdminOrganizationsPage() {
  const { user, loading: authLoading } = useAuth();
  const queue = useAdminQueue("UNDER_REVIEW");

  if (authLoading) return <LoadingState label="Loading admin queue..." cards={2} />;
  if (!user || (user.systemRole !== "ADMIN" && user.systemRole !== "SUPER_ADMIN")) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-12">
        <Card tone="peach" className="space-y-3 shadow-brutal-xl">
          <Badge tone="urgent">Restricted</Badge>
          <h1 className="text-4xl text-ink">Admin Verification Queue</h1>
          <p className="text-sm font-semibold text-ink/80">
            Platform administrator access is required.
          </p>
        </Card>
      </main>
    );
  }

  return (
    <main className="overflow-x-clip">
      <PageBanner
        tone="sage"
        badge={<Badge tone="ink">PFA · PCC · NACTA Review</Badge>}
        title={
          <>
            Verification Queue (<CountUp target={queue.total} />)
          </>
        }
        subtitle="Every private document view and verification decision is recorded in the append-only audit log."
        actions={
          <div className="w-full sm:w-52">
            <Select
              aria-label="Filter by verification status"
              value={queue.statusFilter}
              onChange={(e) => queue.setStatusFilter(e.target.value)}
              className="mt-0"
            >
              <option value="UNDER_REVIEW">Under Review</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
              <option value="SUSPENDED">Suspended</option>
              <option value="ALL">All</option>
            </Select>
          </div>
        }
      />

      <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
        {queue.disclaimer && (
          <Card tone="gold" elevated={false} className="py-3 text-xs font-extrabold">
            {queue.disclaimer}
          </Card>
        )}
        {queue.error && <ErrorBanner message={queue.error} />}
        {queue.notice && <NoticeBanner>{queue.notice}</NoticeBanner>}

        {queue.loading ? (
          <div className="space-y-4">
            <SkeletonCard tone="cream" lines={4} />
            <SkeletonCard tone="peach" lines={4} />
          </div>
        ) : queue.items.length === 0 ? (
          <EmptyState
            title="Queue clear"
            description="No organizations match this verification status filter."
          />
        ) : (
          <section className="space-y-5">
            {queue.items.map((item, idx) => (
              <Reveal key={item.id} delayMs={Math.min(idx * 65, 260)}>
                <QueueItemCard
                  item={item}
                  busy={queue.busyId === item.id}
                  onOpenDoc={queue.openDocument}
                  onDecide={queue.submitDecision}
                />
              </Reveal>
            ))}
          </section>
        )}
      </div>
    </main>
  );
}
