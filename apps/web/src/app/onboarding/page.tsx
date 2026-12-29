"use client";

import { useState, type FormEvent } from "react";
import type { DocumentType, OrganizationType } from "@foodloop/contracts";
import { useAuth } from "@/hooks/use-auth";
import { useOnboarding } from "@/hooks/use-onboarding";

export default function OnboardingPage() {
  const { user, loading: authLoading } = useAuth();
  const ob = useOnboarding();
  const [docType, setDocType] = useState<DocumentType>("PFA_LICENSE");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  if (authLoading || ob.loading) return <main className="p-4 text-sm">Loading...</main>;
  if (!user) return <main className="p-4 text-sm">Please login first.</main>;

  const canEditIdentity =
    !ob.organization ||
    ["PENDING_SUBMISSION", "REJECTED"].includes(ob.organization.verificationStatus);

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    void ob.saveOrganization();
  };

  const handleUpload = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    void ob.uploadDocument(selectedFile, docType).then(() => setSelectedFile(null));
  };

  return (
    <main className="mx-auto max-w-lg space-y-6 p-4 text-sm">
      <header className="space-y-1">
        <h1 className="text-xl font-semibold">Organization Onboarding</h1>
        {ob.organization && (
          <p>
            Status: <strong>{ob.organization.verificationStatus}</strong>
            {ob.organization.latestRejectionReason && (
              <span> — Rejection reason: {ob.organization.latestRejectionReason}</span>
            )}
          </p>
        )}
      </header>

      {ob.error && <p role="alert" className="border p-2">{ob.error}</p>}
      {ob.notice && <p role="status" className="border p-2">{ob.notice}</p>}

      <form onSubmit={handleSave} className="space-y-3 border p-3">
        <h2 className="font-medium">1. Organization Profile &amp; Primary Location</h2>

        <label className="block">
          <span>Organization Type</span>
          <select
            disabled={Boolean(ob.organization)}
            value={ob.form.type}
            onChange={(e) => ob.updateField("type", e.target.value as OrganizationType)}
            className="mt-1 w-full border p-2"
          >
            <option value="FOOD_DONOR">Food Donor</option>
            <option value="RECIPIENT_NGO">Recipient Organization</option>
          </select>
        </label>

        <label className="block">
          <span>Legal Name</span>
          <input
            type="text"
            required
            disabled={!canEditIdentity}
            value={ob.form.legalName}
            onChange={(e) => ob.updateField("legalName", e.target.value)}
            className="mt-1 w-full border p-2"
          />
        </label>

        <label className="block">
          <span>Display Name</span>
          <input
            type="text"
            required
            value={ob.form.displayName}
            onChange={(e) => ob.updateField("displayName", e.target.value)}
            className="mt-1 w-full border p-2"
          />
        </label>

        <label className="block">
          <span>PFA License Number (required for Punjab)</span>
          <input
            type="text"
            disabled={!canEditIdentity}
            value={ob.form.pfaLicenseNumber}
            onChange={(e) => ob.updateField("pfaLicenseNumber", e.target.value)}
            className="mt-1 w-full border p-2"
          />
        </label>

        {ob.form.type === "RECIPIENT_NGO" && (
          <label className="block">
            <span>Punjab Charity Commission (PCC) Registration Number (required for NGOs)</span>
            <input
              type="text"
              disabled={!canEditIdentity}
              value={ob.form.pccRegistrationNumber}
              onChange={(e) => ob.updateField("pccRegistrationNumber", e.target.value)}
              className="mt-1 w-full border p-2"
            />
          </label>
        )}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="block">
            <span>Contact Phone</span>
            <input
              type="tel"
              required
              value={ob.form.contactPhone}
              onChange={(e) => ob.updateField("contactPhone", e.target.value)}
              className="mt-1 w-full border p-2"
            />
          </label>
          <label className="block">
            <span>Contact Email</span>
            <input
              type="email"
              required
              value={ob.form.contactEmail}
              onChange={(e) => ob.updateField("contactEmail", e.target.value)}
              className="mt-1 w-full border p-2"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="block">
            <span>City</span>
            <input
              type="text"
              required
              value={ob.form.city}
              onChange={(e) => ob.updateField("city", e.target.value)}
              className="mt-1 w-full border p-2"
            />
          </label>
          <label className="block">
            <span>Public Area Label (shown before acceptance)</span>
            <input
              type="text"
              required
              value={ob.form.areaPublicLabel}
              onChange={(e) => ob.updateField("areaPublicLabel", e.target.value)}
              className="mt-1 w-full border p-2"
            />
          </label>
        </div>

        <label className="block">
          <span>Exact Street Address (private until reservation accepted)</span>
          <input
            type="text"
            required
            value={ob.form.exactAddress}
            onChange={(e) => ob.updateField("exactAddress", e.target.value)}
            className="mt-1 w-full border p-2"
          />
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span>Latitude</span>
            <input
              type="text"
              required
              value={ob.form.lat}
              onChange={(e) => ob.updateField("lat", e.target.value)}
              className="mt-1 w-full border p-2"
            />
          </label>
          <label className="block">
            <span>Longitude</span>
            <input
              type="text"
              required
              value={ob.form.lng}
              onChange={(e) => ob.updateField("lng", e.target.value)}
              className="mt-1 w-full border p-2"
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={ob.useCurrentLocation} className="border px-3 py-2">
            Use my location
          </button>
          <button type="submit" disabled={ob.busy} className="border px-3 py-2">
            {ob.busy ? "Saving..." : ob.organization ? "Save changes" : "Create organization"}
          </button>
        </div>
      </form>

      {ob.organization && (
        <section className="space-y-3 border p-3">
          <h2 className="font-medium">2. Verification Documents (PDF / JPEG / PNG / WEBP, max 5 MB)</h2>
          <form onSubmit={handleUpload} className="space-y-2">
            <label className="block">
              <span>Document Type</span>
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value as DocumentType)}
                className="mt-1 w-full border p-2"
              >
                <option value="PFA_LICENSE">PFA License</option>
                <option value="PCC_CERTIFICATE">PCC Certificate (Punjab NGOs)</option>
                <option value="SECP_OR_SOCIETY_REG">SECP / Society Registration</option>
                <option value="BUSINESS_TAX_NTN">Business NTN</option>
                <option value="REPRESENTATIVE_ID">Representative ID</option>
                <option value="OTHER">Other</option>
              </select>
            </label>
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp"
              onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
              className="block w-full border p-1"
            />
            <button type="submit" disabled={ob.busy || !selectedFile} className="border px-3 py-2">
              Upload document
            </button>
          </form>

          {ob.organization.documents && ob.organization.documents.length > 0 && (
            <ul className="space-y-1 text-xs">
              {ob.organization.documents.map((doc) => (
                <li key={doc.id}>
                  {doc.docType} · {doc.detectedMimeType} · {doc.status}
                  {doc.rejectionReason ? ` (${doc.rejectionReason})` : ""}
                </li>
              ))}
            </ul>
          )}

          {["PENDING_SUBMISSION", "REJECTED"].includes(ob.organization.verificationStatus) && (
            <div className="border-t pt-3">
              <button
                type="button"
                disabled={ob.busy}
                onClick={() => void ob.submitForReview()}
                className="w-full border p-2 font-medium"
              >
                {ob.organization.verificationStatus === "REJECTED"
                  ? "Resubmit for verification review"
                  : "Submit for verification review"}
              </button>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
