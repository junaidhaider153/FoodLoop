"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import type { FoodCategoryId, QuantityUnit, StorageCondition } from "@foodloop/contracts";
import { useAuth } from "@/hooks/use-auth";
import { useDonorListings } from "@/hooks/use-donor-listings";

export default function NewDonorListingPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const dl = useDonorListings();

  if (authLoading || dl.loading) return <main className="p-4 text-sm">Loading...</main>;
  if (!user) return <main className="p-4 text-sm">Please login first.</main>;

  const handleCreateAndPublish = async (e: FormEvent) => {
    e.preventDefault();
    const created = await dl.submitListing(true);
    if (created) router.push("/donor/listings");
  };

  const handleSaveDraft = async () => {
    const created = await dl.submitListing(false);
    if (created) router.push("/donor/listings");
  };

  return (
    <main className="mx-auto max-w-lg space-y-4 p-4 text-sm">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">New Surplus Listing</h1>
        <div className="flex gap-2">
          {dl.listings.length > 0 && (
            <button type="button" onClick={dl.repeatLastListing} className="border px-2 py-1 text-xs">
              Repeat last listing
            </button>
          )}
          <Link href="/donor/listings" className="border px-2 py-1 text-xs">
            Back
          </Link>
        </div>
      </header>

      {dl.error && <p role="alert" className="border p-2">{dl.error}</p>}
      {dl.notice && <p role="status" className="border p-2">{dl.notice}</p>}

      <form onSubmit={(e) => void handleCreateAndPublish(e)} className="space-y-3 border p-3">
        <label className="block">
          <span>Food Category</span>
          <select
            data-testid="listing-category"
            value={dl.form.categoryId}
            onChange={(e) => dl.updateField("categoryId", e.target.value as FoodCategoryId)}
            className="mt-1 w-full border p-2"
          >
            {dl.categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.displayName}
                {cat.requires15PctShelfLifeCheck ? " (PFA 15% rule)" : ""}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span>Title</span>
          <input
            type="text"
            required
            minLength={3}
            data-testid="listing-title"
            value={dl.form.title}
            onChange={(e) => dl.updateField("title", e.target.value)}
            placeholder="e.g. Chicken Biryani Trays"
            className="mt-1 w-full border p-2"
          />
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span>Quantity</span>
            <input
              type="number"
              required
              step="any"
              min="0.001"
              data-testid="listing-quantity"
              value={dl.form.totalQuantity}
              onChange={(e) => dl.updateField("totalQuantity", e.target.value)}
              className="mt-1 w-full border p-2"
            />
          </label>
          <label className="block">
            <span>Unit</span>
            <select
              value={dl.form.quantityUnit}
              onChange={(e) => dl.updateField("quantityUnit", e.target.value as QuantityUnit)}
              className="mt-1 w-full border p-2"
            >
              <option value="portion">portion</option>
              <option value="pack">pack</option>
              <option value="box">box</option>
              <option value="tray">tray</option>
              <option value="kg">kg</option>
              <option value="litre">litre</option>
            </select>
          </label>
        </div>

        <label className="block">
          <span>Storage Condition</span>
          <select
            value={dl.form.storageCondition}
            onChange={(e) => dl.updateField("storageCondition", e.target.value as StorageCondition)}
            className="mt-1 w-full border p-2"
          >
            <option value="HOT_HELD_ABOVE_60C">Hot Held (&gt;60°C)</option>
            <option value="CHILLED_0_TO_5C">Chilled (0–5°C)</option>
            <option value="FROZEN_BELOW_MINUS_18C">Frozen (&lt;-18°C)</option>
            <option value="AMBIENT">Ambient</option>
          </select>
        </label>

        <label className="block">
          <span>Packaging Condition</span>
          <input
            type="text"
            required
            value={dl.form.packagingCondition}
            onChange={(e) => dl.updateField("packagingCondition", e.target.value)}
            className="mt-1 w-full border p-2"
          />
        </label>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <label className="block">
            <span>Prepared At</span>
            <input
              type="datetime-local"
              required
              value={dl.form.preparedAtLocal}
              onChange={(e) => dl.updateField("preparedAtLocal", e.target.value)}
              className="mt-1 w-full border p-1"
            />
          </label>
          <label className="block">
            <span>Collection Deadline</span>
            <input
              type="datetime-local"
              required
              value={dl.form.collectionDeadlineLocal}
              onChange={(e) => dl.updateField("collectionDeadlineLocal", e.target.value)}
              className="mt-1 w-full border p-1"
            />
          </label>
          <label className="block">
            <span>Food Safety Expiry</span>
            <input
              type="datetime-local"
              required
              value={dl.form.foodExpiryAtLocal}
              onChange={(e) => dl.updateField("foodExpiryAtLocal", e.target.value)}
              className="mt-1 w-full border p-1"
            />
          </label>
        </div>

        {dl.shelfLifeCheck && (
          <p className="border p-2 text-xs">
            Remaining shelf life at collection deadline: {dl.shelfLifeCheck.remainingPercent}%
            {dl.shelfLifeCheck.warningMessage ? ` — ${dl.shelfLifeCheck.warningMessage}` : " (OK)"}
          </p>
        )}

        <label className="block">
          <span>Allergens (comma-separated, optional)</span>
          <input
            type="text"
            value={dl.form.allergensCsv}
            onChange={(e) => dl.updateField("allergensCsv", e.target.value)}
            placeholder="dairy, gluten, nuts"
            className="mt-1 w-full border p-2"
          />
        </label>

        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={dl.form.autoAcceptVerifiedNgos}
            onChange={(e) => dl.updateField("autoAcceptVerifiedNgos", e.target.checked)}
          />
          <span>Auto-accept reservations from verified recipient organizations</span>
        </label>

        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            required
            data-testid="listing-safety-attest"
            checked={dl.form.donorSafetyAttested}
            onChange={(e) => dl.updateField("donorSafetyAttested", e.target.checked)}
          />
          <span>
            I attest this surplus food is fit for human consumption and stored hygienically.
          </span>
        </label>

        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={dl.busy}
            data-testid="listing-publish-submit"
            className="border px-3 py-2 font-medium"
          >
            {dl.busy ? "Publishing..." : "Create & Publish"}
          </button>
          <button
            type="button"
            disabled={dl.busy}
            onClick={() => void handleSaveDraft()}
            className="border px-3 py-2"
          >
            Save as Draft
          </button>
        </div>
      </form>
    </main>
  );
}
