"use client";

import { useState } from "react";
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

  return (
    <article className="space-y-3 border p-4">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">
          {item.displayName} ({item.type === "FOOD_DONOR" ? "Food Donor" : "Recipient Organization"})
        </h2>
        <span className="text-xs">{item.verificationStatus}</span>
      </header>

      <dl className="grid grid-cols-1 gap-1 text-sm sm:grid-cols-2">
        <div>
          <dt className="font-medium">Legal Name</dt>
          <dd>{item.legalName}</dd>
        </div>
        <div>
          <dt className="font-medium">PFA License</dt>
          <dd>{item.pfaLicenseNumber ?? "—"}</dd>
        </div>
        <div>
          <dt className="font-medium">PCC Registration</dt>
          <dd>{item.pccRegistrationNumber ?? "—"}</dd>
        </div>
        <div>
          <dt className="font-medium">Contact</dt>
          <dd>
            {item.contactEmail} · {item.contactPhone}
          </dd>
        </div>
        {item.primaryLocation && (
          <div className="sm:col-span-2">
            <dt className="font-medium">Primary Branch</dt>
            <dd>
              {item.primaryLocation.exactAddress}, {item.primaryLocation.areaPublicLabel},{" "}
              {item.primaryLocation.city}
            </dd>
          </div>
        )}
      </dl>

      <section className="space-y-1">
        <h3 className="text-sm font-medium">Verification Documents ({item.documents.length})</h3>
        {item.documents.length === 0 ? (
          <p className="text-xs">No documents uploaded.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {item.documents.map((doc) => (
              <li key={doc.id} className="flex flex-wrap items-center gap-2">
                <span>
                  {doc.docType} ({doc.detectedMimeType}, {doc.status})
                </span>
                <button
                  type="button"
                  onClick={() => void onOpenDoc(doc.id)}
                  className="border px-2 py-0.5 text-xs"
                >
                  Open Audited Preview (&lt;=5m)
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <fieldset className="space-y-2 border-t pt-3 text-sm" disabled={busy}>
        <legend className="font-medium">Verification Checklist &amp; Decision</legend>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={docsReviewed}
            onChange={(e) => setDocsReviewed(e.target.checked)}
          />
          <span>Uploaded documents authenticity reviewed</span>
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={nactaChecked}
            onChange={(e) => setNactaChecked(e.target.checked)}
          />
          <span>NACTA proscribed organizations list checked (mandatory)</span>
        </label>
        {item.type === "RECIPIENT_NGO" && (
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={pccChecked}
              onChange={(e) => setPccChecked(e.target.checked)}
            />
            <span>Punjab Charity Commission (PCC) registration verified (mandatory for NGOs)</span>
          </label>
        )}
        <label className="block">
          <span className="block text-xs">Decision reason (min 5 chars)</span>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            className="mt-1 w-full border p-1"
            placeholder="Record verification notes or rejection/suspension reason"
          />
        </label>

        <div className="flex flex-wrap gap-2">
          {item.verificationStatus === "UNDER_REVIEW" && (
            <button
              type="button"
              onClick={() => void onDecide(item.id, "APPROVED", state)}
              className="border px-3 py-1"
            >
              Approve
            </button>
          )}
          {["UNDER_REVIEW", "PENDING_SUBMISSION"].includes(item.verificationStatus) && (
            <button
              type="button"
              onClick={() => void onDecide(item.id, "REJECTED", state)}
              className="border px-3 py-1"
            >
              Reject
            </button>
          )}
          {item.verificationStatus !== "SUSPENDED" && (
            <button
              type="button"
              onClick={() => void onDecide(item.id, "SUSPENDED", state)}
              className="border px-3 py-1"
            >
              Suspend
            </button>
          )}
        </div>
      </fieldset>
    </article>
  );
}

export default function AdminOrganizationsPage() {
  const { user, loading: authLoading } = useAuth();
  const queue = useAdminQueue("UNDER_REVIEW");

  if (authLoading) return <main className="p-4">Loading session...</main>;
  if (!user || (user.systemRole !== "ADMIN" && user.systemRole !== "SUPER_ADMIN")) {
    return (
      <main className="mx-auto max-w-3xl p-4">
        <h1 className="text-xl font-semibold">Admin Verification Queue</h1>
        <p className="mt-2 text-sm">Platform administrator access is required.</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Admin Verification Queue ({queue.total})</h1>
        <select
          aria-label="Filter by verification status"
          value={queue.statusFilter}
          onChange={(e) => queue.setStatusFilter(e.target.value)}
          className="border p-1 text-sm"
        >
          <option value="UNDER_REVIEW">Under Review</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
          <option value="SUSPENDED">Suspended</option>
          <option value="ALL">All</option>
        </select>
      </header>

      {queue.disclaimer && <p className="border p-2 text-xs">{queue.disclaimer}</p>}
      {queue.error && <p role="alert" className="border p-2 text-sm">{queue.error}</p>}
      {queue.notice && <p role="status" className="border p-2 text-sm">{queue.notice}</p>}

      {queue.loading ? (
        <p className="text-sm">Loading organizations...</p>
      ) : queue.items.length === 0 ? (
        <p className="text-sm">No organizations match this filter.</p>
      ) : (
        <section className="space-y-4">
          {queue.items.map((item) => (
            <QueueItemCard
              key={item.id}
              item={item}
              busy={queue.busyId === item.id}
              onOpenDoc={queue.openDocument}
              onDecide={queue.submitDecision}
            />
          ))}
        </section>
      )}
    </main>
  );
}
