"use client";

import { useTranslations } from "next-intl";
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
  const t = useTranslations("onboarding");
  const { user, loading: authLoading } = useAuth();
  const ob = useOnboarding();
  const { showToast } = useToast();
  const [docType, setDocType] = useState<DocumentType>("PFA_LICENSE");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  if (authLoading || ob.loading) return <LoadingState label={t("loading")} cards={2} />;
  if (!user) return <AuthRequiredState message={t("authRequired")} />;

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
    showToast(t("toastSaved"));
  };

  const handleUpload = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    await ob.uploadDocument(selectedFile, docType);
    setSelectedFile(null);
    showToast(t("toastUploaded"));
  };

  const handleSubmitReview = async () => {
    await ob.submitForReview();
    showToast(t("toastSubmitted"));
  };

  return (
    <main className="overflow-x-clip">
      <PageBanner
        tone="sage"
        badge={
          <>
            <Badge tone="forest">{t("badge")}</Badge>
            {ob.organization && <StatusChip status={ob.organization.verificationStatus} />}
          </>
        }
        title={t("title")}
        subtitle={t("subtitle")}
        sticker={t("sticker")}
      />

      <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
        <Card tone="peach" elevated={false} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold uppercase">
            <span>{t("progressLabel", { completed: completedSteps })}</span>
            {ob.organization?.verificationStatus === "APPROVED" && (
              <Stamp label={t("approvedStamp")} tone="avail" size="sm" />
            )}
          </div>
          <ProgressBar
            value={completedSteps}
            max={3}
            tone={completedSteps === 3 ? "avail" : "orange"}
            label={t("title")}
          />
          <div className="grid grid-cols-3 gap-2 text-center text-[11px] font-extrabold">
            <span className="rounded-full border-2 border-ink bg-gold px-2 py-1">
              {t("step1Pill")}
            </span>
            <span
              className={`rounded-full border-2 border-ink px-2 py-1 ${
                docCount > 0 ? "bg-gold" : "bg-cream"
              }`}
            >
              {t("step2Pill", { count: docCount })}
            </span>
            <span
              className={`rounded-full border-2 border-ink px-2 py-1 ${
                ob.organization?.verificationStatus === "UNDER_REVIEW" ||
                ob.organization?.verificationStatus === "APPROVED"
                  ? "bg-avail text-cream"
                  : "bg-cream"
              }`}
            >
              {t("step3Pill")}
            </span>
          </div>
        </Card>

        {ob.organization?.latestRejectionReason && (
          <ErrorBanner
            message={t("rejectionPrefix", { reason: ob.organization.latestRejectionReason })}
          />
        )}
        {ob.error && <ErrorBanner message={ob.error} />}
        {ob.notice && <NoticeBanner>{ob.notice}</NoticeBanner>}

        <Reveal>
          <Card tone="cream" className="shadow-brutal-xl">
            <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-3xl text-ink">{t("section1Title")}</h2>
                <Badge tone="peach">{t("fuzzedBadge")}</Badge>
              </div>

              <FieldLabel label={t("orgTypeLabel")}>
                <Select
                  disabled={Boolean(ob.organization)}
                  value={ob.form.type}
                  onChange={(e) => ob.updateField("type", e.target.value as OrganizationType)}
                >
                  <option value="FOOD_DONOR">{t("orgTypeDonor")}</option>
                  <option value="RECIPIENT_NGO">{t("orgTypeNgo")}</option>
                </Select>
              </FieldLabel>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FieldLabel label={t("legalNameLabel")}>
                  <Input
                    type="text"
                    required
                    disabled={!canEditIdentity}
                    value={ob.form.legalName}
                    onChange={(e) => ob.updateField("legalName", e.target.value)}
                    placeholder={t("legalNamePlaceholder")}
                  />
                </FieldLabel>
                <FieldLabel label={t("displayNameLabel")}>
                  <Input
                    type="text"
                    required
                    value={ob.form.displayName}
                    onChange={(e) => ob.updateField("displayName", e.target.value)}
                    placeholder={t("displayNamePlaceholder")}
                  />
                </FieldLabel>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FieldLabel label={t("pfaLabel")} hint={t("pfaHint")}>
                  <Input
                    type="text"
                    dir="ltr"
                    disabled={!canEditIdentity}
                    value={ob.form.pfaLicenseNumber}
                    onChange={(e) => ob.updateField("pfaLicenseNumber", e.target.value)}
                    placeholder="PFA-LHR-12345"
                  />
                </FieldLabel>

                {ob.form.type === "RECIPIENT_NGO" && (
                  <FieldLabel label={t("pccLabel")} hint={t("pccHint")}>
                    <Input
                      type="text"
                      dir="ltr"
                      disabled={!canEditIdentity}
                      value={ob.form.pccRegistrationNumber}
                      onChange={(e) => ob.updateField("pccRegistrationNumber", e.target.value)}
                      placeholder="PCC-PB-67890"
                    />
                  </FieldLabel>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FieldLabel label={t("contactPhoneLabel")}>
                  <Input
                    type="tel"
                    dir="ltr"
                    required
                    value={ob.form.contactPhone}
                    onChange={(e) => ob.updateField("contactPhone", e.target.value)}
                    placeholder="+923001234567"
                  />
                </FieldLabel>
                <FieldLabel label={t("contactEmailLabel")}>
                  <Input
                    type="email"
                    dir="ltr"
                    required
                    value={ob.form.contactEmail}
                    onChange={(e) => ob.updateField("contactEmail", e.target.value)}
                    placeholder="ops@organization.pk"
                  />
                </FieldLabel>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FieldLabel label={t("cityLabel")}>
                  <Input
                    type="text"
                    required
                    value={ob.form.city}
                    onChange={(e) => ob.updateField("city", e.target.value)}
                    placeholder="Lahore"
                  />
                </FieldLabel>
                <FieldLabel label={t("areaLabel")} hint={t("areaHint")}>
                  <Input
                    type="text"
                    required
                    value={ob.form.areaPublicLabel}
                    onChange={(e) => ob.updateField("areaPublicLabel", e.target.value)}
                    placeholder="Gulberg III"
                  />
                </FieldLabel>
              </div>

              <FieldLabel label={t("exactAddressLabel")} hint={t("exactAddressHint")}>
                <Input
                  type="text"
                  required
                  value={ob.form.exactAddress}
                  onChange={(e) => ob.updateField("exactAddress", e.target.value)}
                  placeholder={t("exactAddressPlaceholder")}
                />
              </FieldLabel>

              <div className="grid grid-cols-2 gap-3">
                <FieldLabel label={t("latLabel")}>
                  <Input
                    type="text"
                    dir="ltr"
                    required
                    value={ob.form.lat}
                    onChange={(e) => ob.updateField("lat", e.target.value)}
                  />
                </FieldLabel>
                <FieldLabel label={t("lngLabel")}>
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
                  {t("useLocation")}
                </Button>
                <Button type="submit" variant="gold" disabled={ob.busy}>
                  {ob.busy ? t("saving") : ob.organization ? t("saveChanges") : t("createOrg")}
                </Button>
              </div>
            </form>
          </Card>
        </Reveal>

        {ob.organization && (
          <Reveal delayMs={100}>
            <Card tone="sage" className="space-y-4 shadow-brutal-xl">
              <div className="space-y-1">
                <h2 className="text-3xl text-ink">{t("section2Title")}</h2>
                <p className="text-xs font-bold text-ink/75">{t("section2Subtitle")}</p>
              </div>

              <form onSubmit={(e) => void handleUpload(e)} className="space-y-3">
                <FieldLabel label={t("docTypeLabel")}>
                  <Select
                    value={docType}
                    onChange={(e) => setDocType(e.target.value as DocumentType)}
                  >
                    <option value="PFA_LICENSE">{t("docPfa")}</option>
                    <option value="PCC_CERTIFICATE">{t("docPcc")}</option>
                    <option value="SECP_OR_SOCIETY_REG">{t("docSecp")}</option>
                    <option value="BUSINESS_TAX_NTN">{t("docNtn")}</option>
                    <option value="REPRESENTATIVE_ID">{t("docRepId")}</option>
                    <option value="OTHER">{t("docOther")}</option>
                  </Select>
                </FieldLabel>

                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                  className="block w-full rounded-[14px] border-[2.5px] border-ink bg-white p-2.5 text-sm font-semibold"
                />

                <Button type="submit" variant="orange" disabled={ob.busy || !selectedFile}>
                  {ob.busy ? t("uploading") : t("uploadDoc")}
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
                      ? t("resubmitReview")
                      : t("submitReview")}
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
