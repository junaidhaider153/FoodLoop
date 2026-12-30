"use client";

import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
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
  Select,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/hooks/use-auth";
import { useDonorListings } from "@/hooks/use-donor-listings";

export default function NewDonorListingPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const dl = useDonorListings();
  const { showToast } = useToast();

  if (authLoading || dl.loading) return <LoadingState label="Preparing listing form..." cards={1} />;
  if (!user) return <AuthRequiredState message="Sign in as a verified Food Donor to post surplus food." />;

  const handleCreateAndPublish = async (e: FormEvent) => {
    e.preventDefault();
    const created = await dl.submitListing(true);
    if (created) {
      showToast("Surplus listing published live!");
      router.push("/donor/listings");
    }
  };

  const handleSaveDraft = async () => {
    const created = await dl.submitListing(false);
    if (created) {
      showToast("Listing saved as draft");
      router.push("/donor/listings");
    }
  };

  return (
    <main className="mx-auto max-w-2xl space-y-5 px-4 py-6 sm:py-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <Badge tone="orange">45-Second Mobile Flow</Badge>
          <h1 className="text-4xl text-ink sm:text-5xl">New Surplus Listing</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {dl.listings.length > 0 && (
            <Button
              type="button"
              variant="sage"
              size="sm"
              onClick={() => {
                dl.repeatLastListing();
                showToast("Copied details from your last listing");
              }}
            >
              Repeat last listing
            </Button>
          )}
          <ButtonLink href="/donor/listings" variant="cream" size="sm">
            Back
          </ButtonLink>
        </div>
      </header>

      {dl.error && <ErrorBanner message={dl.error} />}
      {dl.notice && <NoticeBanner>{dl.notice}</NoticeBanner>}

      <Card tone="cream">
        <form onSubmit={(e) => void handleCreateAndPublish(e)} className="space-y-4">
          <FieldLabel label="Food Category">
            <Select
              data-testid="listing-category"
              value={dl.form.categoryId}
              onChange={(e) => dl.updateField("categoryId", e.target.value as FoodCategoryId)}
            >
              {dl.categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.displayName}
                  {cat.requires15PctShelfLifeCheck ? " (PFA 15% rule)" : ""}
                </option>
              ))}
            </Select>
          </FieldLabel>

          <FieldLabel label="Title">
            <Input
              type="text"
              required
              minLength={3}
              data-testid="listing-title"
              value={dl.form.title}
              onChange={(e) => dl.updateField("title", e.target.value)}
              placeholder="e.g. Chicken Biryani Trays"
            />
          </FieldLabel>

          <div className="grid grid-cols-2 gap-3">
            <FieldLabel label="Quantity">
              <Input
                type="number"
                required
                step="any"
                min="0.001"
                data-testid="listing-quantity"
                value={dl.form.totalQuantity}
                onChange={(e) => dl.updateField("totalQuantity", e.target.value)}
              />
            </FieldLabel>
            <FieldLabel label="Unit">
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
            <FieldLabel label="Storage Condition">
              <Select
                value={dl.form.storageCondition}
                onChange={(e) =>
                  dl.updateField("storageCondition", e.target.value as StorageCondition)
                }
              >
                <option value="HOT_HELD_ABOVE_60C">Hot Held (&gt;60°C)</option>
                <option value="CHILLED_0_TO_5C">Chilled (0–5°C)</option>
                <option value="FROZEN_BELOW_MINUS_18C">Frozen (&lt;-18°C)</option>
                <option value="AMBIENT">Ambient</option>
              </Select>
            </FieldLabel>

            <FieldLabel label="Packaging Condition">
              <Input
                type="text"
                required
                value={dl.form.packagingCondition}
                onChange={(e) => dl.updateField("packagingCondition", e.target.value)}
              />
            </FieldLabel>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <FieldLabel label="Prepared At">
              <Input
                type="datetime-local"
                required
                value={dl.form.preparedAtLocal}
                onChange={(e) => dl.updateField("preparedAtLocal", e.target.value)}
                className="px-2 text-xs"
              />
            </FieldLabel>
            <FieldLabel label="Collection Deadline">
              <Input
                type="datetime-local"
                required
                value={dl.form.collectionDeadlineLocal}
                onChange={(e) => dl.updateField("collectionDeadlineLocal", e.target.value)}
                className="px-2 text-xs"
              />
            </FieldLabel>
            <FieldLabel label="Food Safety Expiry">
              <Input
                type="datetime-local"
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
                "rounded-[16px] border-2 border-ink p-3 text-xs font-extrabold",
                dl.shelfLifeCheck.meetsThreshold ? "bg-sage text-ink" : "bg-urgent text-cream",
              ].join(" ")}
            >
              Remaining shelf life at collection deadline: {dl.shelfLifeCheck.remainingPercent}%
              {dl.shelfLifeCheck.warningMessage
                ? ` — ${dl.shelfLifeCheck.warningMessage}`
                : " (Meets PFA 15% threshold)"}
            </div>
          )}

          <FieldLabel label="Allergens" hint="Comma-separated, optional">
            <Input
              type="text"
              value={dl.form.allergensCsv}
              onChange={(e) => dl.updateField("allergensCsv", e.target.value)}
              placeholder="dairy, gluten, nuts"
            />
          </FieldLabel>

          <label className="flex cursor-pointer items-start gap-3 rounded-[16px] border-2 border-ink bg-peach p-3 text-sm font-bold">
            <input
              type="checkbox"
              checked={dl.form.autoAcceptVerifiedNgos}
              onChange={(e) => dl.updateField("autoAcceptVerifiedNgos", e.target.checked)}
              className="mt-1 h-4 w-4 accent-forest"
            />
            <span>Auto-accept reservations from verified recipient organizations</span>
          </label>

          <label className="flex cursor-pointer items-start gap-3 rounded-[16px] border-[2.5px] border-ink bg-gold p-3 text-sm font-extrabold">
            <input
              type="checkbox"
              required
              data-testid="listing-safety-attest"
              checked={dl.form.donorSafetyAttested}
              onChange={(e) => dl.updateField("donorSafetyAttested", e.target.checked)}
              className="mt-1 h-4 w-4 accent-forest"
            />
            <span>
              I attest this surplus food is fit for human consumption and stored hygienically.
            </span>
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
              {dl.busy ? "Publishing..." : "Create & Publish"}
            </Button>
            <Button
              type="button"
              variant="cream"
              size="lg"
              disabled={dl.busy}
              onClick={() => void handleSaveDraft()}
            >
              Save Draft
            </Button>
          </div>
        </form>
      </Card>
    </main>
  );
}
