"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import type { FoodCategoryId, QuantityUnit, StorageCondition } from "@foodloop/contracts";
import {
  AuthRequiredState,
  Badge,
  Button,
  ButtonLink,
  Card,
  ErrorBanner,
  FieldLabel,
  Input,
  LoadingState,
  NoticeBanner,
  PageBanner,
  Reveal,
  Select,
  Textarea,
  useToast,
} from "@/components/ui";
import { useAiDraft } from "@/hooks/use-ai-draft";
import { useAuth } from "@/hooks/use-auth";
import { useDonorListings } from "@/hooks/use-donor-listings";

export default function NewDonorListingPage() {
  const t = useTranslations("donor.newListing");
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const dl = useDonorListings();
  const aiDraft = useAiDraft();
  const [quickFillOpen, setQuickFillOpen] = useState(false);
  const { showToast } = useToast();

  if (authLoading || dl.loading) return <LoadingState label={t("loading")} cards={2} />;
  if (!user) return <AuthRequiredState message={t("authRequired")} />;

  const handleCreateAndPublish = async (e: FormEvent) => {
    e.preventDefault();
    const created = await dl.submitListing(true);
    if (created) {
      showToast(t("toastPublished"));
      router.push("/donor/listings");
    }
  };

  const handleSaveDraft = async () => {
    const created = await dl.submitListing(false);
    if (created) {
      showToast(t("toastDraft"));
      router.push("/donor/listings");
    }
  };

  return (
    <main className="overflow-x-clip">
      <PageBanner
        tone="orange"
        badge={<Badge tone="ink">{t("badge")}</Badge>}
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          <div className="flex flex-wrap gap-2">
            {dl.listings.length > 0 && (
              <Button
                type="button"
                variant="gold"
                size="sm"
                onClick={() => {
                  dl.repeatLastListing();
                  showToast(t("toastRepeat"));
                }}
              >
                {t("repeatLast")}
              </Button>
            )}
            <ButtonLink href="/donor/listings" variant="cream" size="sm">
              {t("back")}
            </ButtonLink>
          </div>
        }
      />

      <div className="mx-auto max-w-2xl space-y-5 px-4 py-8">
        {dl.error && <ErrorBanner message={dl.error} />}
        {dl.notice && <NoticeBanner>{dl.notice}</NoticeBanner>}

        {aiDraft.status?.effectiveEnabled && (
          <Card tone="sage" className="shadow-brutal-md">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="gold">{t("quickFillBeta")}</Badge>
                  <Badge tone="cream">{t("quickFillDraftOnly")}</Badge>
                </div>
                <h2 className="mt-1 font-display text-2xl uppercase tracking-tight">
                  {t("quickFillTitle")}
                </h2>
              </div>
              <Button
                type="button"
                variant="cream"
                size="sm"
                data-testid="ai-quickfill-toggle"
                onClick={() => setQuickFillOpen((v) => !v)}
              >
                {quickFillOpen ? t("hide") : t("openQuickFill")}
              </Button>
            </div>

            {quickFillOpen && (
              <div className="mt-4 space-y-3 border-t-2 border-ink pt-4">
                <FieldLabel label={t("quickFillLabel")} hint={t("quickFillHint")}>
                  <Textarea
                    rows={3}
                    data-testid="ai-quickfill-input"
                    value={aiDraft.rawText}
                    onChange={(e) => aiDraft.setRawText(e.target.value)}
                    placeholder={t("quickFillPlaceholder")}
                  />
                </FieldLabel>

                {aiDraft.error && <ErrorBanner message={aiDraft.error} />}

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="gold"
                    size="sm"
                    disabled={aiDraft.busy}
                    data-testid="ai-quickfill-submit"
                    onClick={async () => {
                      const extracted = await aiDraft.extract();
                      if (extracted) {
                        dl.applyExtractedDraft(extracted);
                        showToast(t("toastExtracted"));
                      }
                    }}
                  >
                    {aiDraft.busy ? t("extracting") : t("extractBtn")}
                  </Button>
                  <span className="text-xs font-bold text-ink/75">{t("neverAutoPublishes")}</span>
                </div>

                {aiDraft.result && (
                  <div
                    data-testid="ai-review-banner"
                    className="space-y-2 rounded-[14px] border-2 border-ink bg-cream p-3 text-xs font-bold"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="gold">
                        {aiDraft.result.source === "llm"
                          ? t("sourceAiDraft")
                          : t("sourceDetParser")}
                      </Badge>
                      <Badge tone="peach">{t("humanReviewRequired")}</Badge>
                    </div>
                    {aiDraft.result.uncertainFields.length > 0 && (
                      <p>
                        {t("verifyBeforePublish")}{" "}
                        <span dir="ltr" className="font-extrabold">
                          {aiDraft.result.uncertainFields.join(", ")}
                        </span>
                      </p>
                    )}
                    {aiDraft.result.warnings.map((w, idx) => (
                      <p key={idx} className="text-urgent">
                        {w}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Card>
        )}

        <Reveal>
          <Card tone="cream" className="shadow-brutal-xl">
            <form onSubmit={(e) => void handleCreateAndPublish(e)} className="space-y-4">
              <FieldLabel label={t("categoryLabel")}>
                <Select
                  data-testid="listing-category"
                  value={dl.form.categoryId}
                  onChange={(e) => dl.updateField("categoryId", e.target.value as FoodCategoryId)}
                >
                  {dl.categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.displayName}
                      {cat.requires15PctShelfLifeCheck ? ` ${t("pfaRuleSuffix")}` : ""}
                    </option>
                  ))}
                </Select>
              </FieldLabel>

              <FieldLabel label={t("titleLabel")}>
                <Input
                  type="text"
                  required
                  minLength={3}
                  data-testid="listing-title"
                  value={dl.form.title}
                  onChange={(e) => dl.updateField("title", e.target.value)}
                  placeholder={t("titlePlaceholder")}
                />
              </FieldLabel>

              <div className="grid grid-cols-2 gap-3">
                <FieldLabel label={t("quantityLabel")}>
                  <Input
                    type="number"
                    dir="ltr"
                    required
                    step="any"
                    min="0.001"
                    data-testid="listing-quantity"
                    value={dl.form.totalQuantity}
                    onChange={(e) => dl.updateField("totalQuantity", e.target.value)}
                  />
                </FieldLabel>
                <FieldLabel label={t("unitLabel")}>
                  <Select
                    value={dl.form.quantityUnit}
                    onChange={(e) => dl.updateField("quantityUnit", e.target.value as QuantityUnit)}
                  >
                    <option value="portion">portion</option>
                    <option value="pack">pack</option>
                    <option value="box">box</option>
                    <option value="tray">tray</option>
                    <option value="kg">kg</option>
                    <option value="litre">litre</option>
                  </Select>
                </FieldLabel>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FieldLabel label={t("storageLabel")}>
                  <Select
                    value={dl.form.storageCondition}
                    onChange={(e) =>
                      dl.updateField("storageCondition", e.target.value as StorageCondition)
                    }
                  >
                    <option value="HOT_HELD_ABOVE_60C">{t("storageHot")}</option>
                    <option value="CHILLED_0_TO_5C">{t("storageChilled")}</option>
                    <option value="FROZEN_BELOW_MINUS_18C">{t("storageFrozen")}</option>
                    <option value="AMBIENT">{t("storageAmbient")}</option>
                  </Select>
                </FieldLabel>

                <FieldLabel label={t("packagingLabel")}>
                  <Input
                    type="text"
                    required
                    value={dl.form.packagingCondition}
                    onChange={(e) => dl.updateField("packagingCondition", e.target.value)}
                  />
                </FieldLabel>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <FieldLabel label={t("preparedAtLabel")}>
                  <Input
                    type="datetime-local"
                    dir="ltr"
                    required
                    value={dl.form.preparedAtLocal}
                    onChange={(e) => dl.updateField("preparedAtLocal", e.target.value)}
                    className="px-2 text-xs"
                  />
                </FieldLabel>
                <FieldLabel label={t("deadlineLabel")}>
                  <Input
                    type="datetime-local"
                    dir="ltr"
                    required
                    value={dl.form.collectionDeadlineLocal}
                    onChange={(e) => dl.updateField("collectionDeadlineLocal", e.target.value)}
                    className="px-2 text-xs"
                  />
                </FieldLabel>
                <FieldLabel label={t("expiryLabel")}>
                  <Input
                    type="datetime-local"
                    dir="ltr"
                    required
                    value={dl.form.foodExpiryAtLocal}
                    onChange={(e) => dl.updateField("foodExpiryAtLocal", e.target.value)}
                    className="px-2 text-xs"
                  />
                </FieldLabel>
              </div>

              {dl.shelfLifeCheck && (
                <div
                  className={[
                    "flex flex-wrap items-center justify-between gap-2 rounded-[16px] border-[2.5px] border-ink p-3 text-xs font-extrabold transition-colors duration-200",
                    dl.shelfLifeCheck.meetsThreshold
                      ? "bg-sage text-ink"
                      : "bg-urgent text-cream animate-fl-urgent",
                  ].join(" ")}
                >
                  <span>
                    {t("shelfLifeLabel", { percent: dl.shelfLifeCheck.remainingPercent })}
                    {dl.shelfLifeCheck.warningMessage
                      ? ` — ${dl.shelfLifeCheck.warningMessage}`
                      : ""}
                  </span>
                  <Badge tone={dl.shelfLifeCheck.meetsThreshold ? "gold" : "ink"}>
                    {dl.shelfLifeCheck.meetsThreshold ? t("pfaOk") : t("pfaBlocked")}
                  </Badge>
                </div>
              )}

              <FieldLabel label={t("allergensLabel")} hint={t("allergensHint")}>
                <Input
                  type="text"
                  value={dl.form.allergensCsv}
                  onChange={(e) => dl.updateField("allergensCsv", e.target.value)}
                  placeholder={t("allergensPlaceholder")}
                />
              </FieldLabel>

              <label className="flex cursor-pointer items-start gap-3 rounded-[16px] border-2 border-ink bg-peach p-3 text-sm font-bold">
                <input
                  type="checkbox"
                  checked={dl.form.autoAcceptVerifiedNgos}
                  onChange={(e) => dl.updateField("autoAcceptVerifiedNgos", e.target.checked)}
                  className="mt-1 h-4 w-4 accent-forest"
                />
                <span>{t("autoAcceptLabel")}</span>
              </label>

              <label className="flex cursor-pointer items-start gap-3 rounded-[16px] border-[2.5px] border-ink bg-gold p-3 text-sm font-extrabold shadow-brutal-sm">
                <input
                  type="checkbox"
                  required
                  data-testid="listing-safety-attest"
                  checked={dl.form.donorSafetyAttested}
                  onChange={(e) => dl.updateField("donorSafetyAttested", e.target.checked)}
                  className="mt-1 h-4 w-4 accent-forest"
                />
                <span>{t("safetyAttestLabel")}</span>
              </label>

              <div className="flex flex-wrap gap-3 pt-2">
                <Button
                  type="submit"
                  variant="forest"
                  size="lg"
                  disabled={dl.busy}
                  data-testid="listing-publish-submit"
                  className="flex-1"
                >
                  {dl.busy ? t("publishing") : t("createAndPublish")}
                </Button>
                <Button
                  type="button"
                  variant="cream"
                  size="lg"
                  disabled={dl.busy}
                  onClick={() => void handleSaveDraft()}
                >
                  {t("saveDraft")}
                </Button>
              </div>
            </form>
          </Card>
        </Reveal>
      </div>
    </main>
  );
}
