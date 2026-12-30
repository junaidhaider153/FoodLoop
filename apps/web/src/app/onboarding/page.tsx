"use client";

import { useState, type FormEvent } from "react";
import type { DocumentType, OrganizationType } from "@foodloop/contracts";
import {
  AuthRequiredState,
  Badge,
  Button,
  Card,
  ErrorBanner,
  FieldLabel,
  Input,
  LoadingState,
  NoticeBanner,
  PageBanner,
  ProgressBar,
  Reveal,
  Select,
  Stamp,
  StatusChip,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/hooks/use-auth";
import { useOnboarding } from "@/hooks/use-onboarding";

export default function OnboardingPage() {
  const { user, loading: authLoading } = useAuth();
  const ob = useOnboarding();
  const { showToast } = useToast();
  const [docType, setDocType] = useState<DocumentType>("PFA_LICENSE");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  if (authLoading || ob.loading) return <LoadingState label="Loading onboarding..." cards={2} />;
  if (!user) return <AuthRequiredState message="Sign in to onboard your Food Donor or Recipient NGO." />;

  const canEditIdentity =
    !ob.organization ||
    ["PENDING_SUBMISSION", "REJECTED"].includes(ob.organization.verificationStatus);

  const docCount = ob.organization?.documents?.length ?? 0;
  const completedSteps =
    ob.organization?.verificationStatus === "APPROVED"
      ? 3
      : ob.organization?.verificationStatus === "UNDER_REVIEW"
        ? 3
        : ob.organization
          ? docCount > 0
            ? 2
            : 1
          : 0;

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    await ob.saveOrganization();
    showToast("Organization profile saved");
  };

  const handleUpload = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    await ob.uploadDocument(selectedFile, docType);
    setSelectedFile(null);
    showToast("Verification document uploaded");
  };

  const handleSubmitReview = async () => {
    await ob.submitForReview();
    showToast("Submitted for admin verification");
  };

  return (
    <main className="overflow-x-clip">
      <PageBanner
        tone="sage"
        badge={
          <>
            <Badge tone="forest">Punjab Verification</Badge>
            {ob.organization && <StatusChip status={ob.organization.verificationStatus} />}
          </>
        }
        title="Organization Onboarding"
        subtitle="Save your branch details, upload PFA / PCC registration documents, and submit for admin review."
        sticker="3-Step Wizard"
      />

      <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
        {/* Animated Step Progress */}
        <Card tone="peach" elevated={false} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold uppercase">
            <span>Onboarding Progress ({completedSteps} / 3 steps)</span>
            {ob.organization?.verificationStatus === "APPROVED" && (
              <Stamp label="Approved" tone="avail" size="sm" />
            )}
          </div>
          <ProgressBar
            value={completedSteps}
            max={3}
            tone={completedSteps === 3 ? "avail" : "orange"}
            label="Organization onboarding completion"
          />
          <div className="grid grid-cols-3 gap-2 text-center text-[11px] font-extrabold">
            <span className="rounded-full border-2 border-ink bg-gold px-2 py-1">1. Profile</span>
            <span
              className={`rounded-full border-2 border-ink px-2 py-1 ${
                docCount > 0 ? "bg-gold" : "bg-cream"
              }`}
            >
              2. Documents ({docCount})
            </span>
            <span
              className={`rounded-full border-2 border-ink px-2 py-1 ${
                ob.organization?.verificationStatus === "UNDER_REVIEW" ||
                ob.organization?.verificationStatus === "APPROVED"
                  ? "bg-avail text-cream"
                  : "bg-cream"
              }`}
            >
              3. Review
            </span>
          </div>
        </Card>

        {ob.organization?.latestRejectionReason && (
          <ErrorBanner message={`Rejection reason: ${ob.organization.latestRejectionReason}`} />
        )}
        {ob.error && <ErrorBanner message={ob.error} />}
        {ob.notice && <NoticeBanner>{ob.notice}</NoticeBanner>}

        <Reveal>
          <Card tone="cream" className="shadow-brutal-xl">
            <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-3xl text-ink">1. Profile &amp; Primary Branch</h2>
                <Badge tone="peach">~400m fuzzed publicly</Badge>
              </div>

              <FieldLabel label="Organization Type">
                <Select
                  disabled={Boolean(ob.organization)}
                  value={ob.form.type}
                  onChange={(e) => ob.updateField("type", e.target.value as OrganizationType)}
                >
                  <option value="FOOD_DONOR">Food Donor (Restaurant / Bakery / Caterer)</option>
                  <option value="RECIPIENT_NGO">Recipient Organization (NGO / Welfare Trust)</option>
                </Select>
              </FieldLabel>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FieldLabel label="Legal Name">
                  <Input
                    type="text"
                    required
                    disabled={!canEditIdentity}
                    value={ob.form.legalName}
                    onChange={(e) => ob.updateField("legalName", e.target.value)}
                    placeholder="Registered legal name"
                  />
                </FieldLabel>
                <FieldLabel label="Display Name">
                  <Input
                    type="text"
                    required
                    value={ob.form.displayName}
                    onChange={(e) => ob.updateField("displayName", e.target.value)}
                    placeholder="Public branch/org name"
                  />
                </FieldLabel>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FieldLabel label="PFA License Number" hint="Required in Punjab">
                  <Input
                    type="text"
                    disabled={!canEditIdentity}
                    value={ob.form.pfaLicenseNumber}
                    onChange={(e) => ob.updateField("pfaLicenseNumber", e.target.value)}
                    placeholder="e.g. PFA-LHR-12345"
                  />
                </FieldLabel>

                {ob.form.type === "RECIPIENT_NGO" && (
                  <FieldLabel label="PCC Registration Number" hint="Required for Punjab NGOs">
                    <Input
                      type="text"
                      disabled={!canEditIdentity}
                      value={ob.form.pccRegistrationNumber}
                      onChange={(e) => ob.updateField("pccRegistrationNumber", e.target.value)}
                      placeholder="e.g. PCC-PB-67890"
                    />
                  </FieldLabel>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FieldLabel label="Contact Phone">
                  <Input
                    type="tel"
                    dir="ltr"
                    required
                    value={ob.form.contactPhone}
                    onChange={(e) => ob.updateField("contactPhone", e.target.value)}
                    placeholder="+923001234567"
                  />
                </FieldLabel>
                <FieldLabel label="Contact Email">
                  <Input
                    type="email"
                    required
                    value={ob.form.contactEmail}
                    onChange={(e) => ob.updateField("contactEmail", e.target.value)}
                    placeholder="ops@organization.pk"
                  />
                </FieldLabel>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FieldLabel label="City">
                  <Input
                    type="text"
                    required
                    value={ob.form.city}
                    onChange={(e) => ob.updateField("city", e.target.value)}
                    placeholder="Lahore"
                  />
                </FieldLabel>
                <FieldLabel label="Public Area Label" hint="Shown before accept">
                  <Input
                    type="text"
                    required
                    value={ob.form.areaPublicLabel}
                    onChange={(e) => ob.updateField("areaPublicLabel", e.target.value)}
                    placeholder="e.g. Gulberg III"
                  />
                </FieldLabel>
              </div>

              <FieldLabel
                label="Exact Street Address"
                hint="Private until reservation ACCEPTED (never shown publicly)"
              >
                <Input
                  type="text"
                  required
                  value={ob.form.exactAddress}
                  onChange={(e) => ob.updateField("exactAddress", e.target.value)}
                  placeholder="Plot / Building / Service Entrance"
                />
              </FieldLabel>

              <div className="grid grid-cols-2 gap-3">
                <FieldLabel label="Latitude">
                  <Input
                    type="text"
                    dir="ltr"
                    required
                    value={ob.form.lat}
                    onChange={(e) => ob.updateField("lat", e.target.value)}
                  />
                </FieldLabel>
                <FieldLabel label="Longitude">
                  <Input
                    type="text"
                    dir="ltr"
                    required
                    value={ob.form.lng}
                    onChange={(e) => ob.updateField("lng", e.target.value)}
                  />
                </FieldLabel>
              </div>

              <div className="flex flex-wrap gap-3 pt-2">
                <Button type="button" variant="cream" onClick={ob.useCurrentLocation}>
                  Use my location
                </Button>
                <Button type="submit" variant="gold" disabled={ob.busy}>
                  {ob.busy ? "Saving..." : ob.organization ? "Save changes" : "Create organization"}
                </Button>
              </div>
            </form>
          </Card>
        </Reveal>

        {ob.organization && (
          <Reveal delayMs={100}>
            <Card tone="sage" className="space-y-4 shadow-brutal-xl">
              <div className="space-y-1">
                <h2 className="text-3xl text-ink">2. Private Verification Documents</h2>
                <p className="text-xs font-bold text-ink/75">
                  PDF, JPEG, PNG, or WEBP (max 5 MB). Verified by magic bytes and stored in private
                  storage only.
                </p>
              </div>

              <form onSubmit={(e) => void handleUpload(e)} className="space-y-3">
                <FieldLabel label="Document Type">
                  <Select
                    value={docType}
                    onChange={(e) => setDocType(e.target.value as DocumentType)}
                  >
                    <option value="PFA_LICENSE">PFA License</option>
                    <option value="PCC_CERTIFICATE">PCC Certificate (Punjab NGOs)</option>
                    <option value="SECP_OR_SOCIETY_REG">SECP / Society Registration</option>
                    <option value="BUSINESS_TAX_NTN">Business NTN</option>
                    <option value="REPRESENTATIVE_ID">Representative ID</option>
                    <option value="OTHER">Other</option>
                  </Select>
                </FieldLabel>

                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                  className="block w-full rounded-[14px] border-[2.5px] border-ink bg-white p-2.5 text-sm font-semibold"
                />

                <Button type="submit" variant="orange" disabled={ob.busy || !selectedFile}>
                  {ob.busy ? "Uploading..." : "Upload document"}
                </Button>
              </form>

              {ob.organization.documents && ob.organization.documents.length > 0 && (
                <ul className="space-y-2 border-t-2 border-ink/15 pt-3">
                  {ob.organization.documents.map((doc) => (
                    <li
                      key={doc.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border-2 border-ink bg-cream px-3 py-2 text-xs font-bold"
                    >
                      <span>
                        {doc.docType} · {doc.detectedMimeType}
                        {doc.rejectionReason ? ` (${doc.rejectionReason})` : ""}
                      </span>
                      <StatusChip status={doc.status} />
                    </li>
                  ))}
                </ul>
              )}

              {["PENDING_SUBMISSION", "REJECTED"].includes(ob.organization.verificationStatus) && (
                <div className="border-t-2 border-ink/15 pt-4">
                  <Button
                    type="button"
                    variant="forest"
                    size="lg"
                    disabled={ob.busy}
                    onClick={() => void handleSubmitReview()}
                    className="w-full"
                  >
                    {ob.organization.verificationStatus === "REJECTED"
                      ? "Resubmit for verification review"
                      : "Submit for verification review"}
                  </Button>
                </div>
              )}
            </Card>
          </Reveal>
        )}
      </div>
    </main>
  );
}
