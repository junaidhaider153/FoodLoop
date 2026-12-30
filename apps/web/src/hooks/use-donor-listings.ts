"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  evaluatePfaShelfLife,
  type ExtractedListingDraftResponse,
  type FoodCategoryId,
  type QuantityUnit,
  type StorageCondition,
} from "@foodloop/contracts";
import {
  apiClient,
  ApiError,
  type DonationDto,
  type FoodCategoryDto,
} from "@/lib/api-client";

export interface DonorListingFormValues {
  categoryId: FoodCategoryId;
  title: string;
  description: string;
  totalQuantity: string;
  quantityUnit: QuantityUnit;
  storageCondition: StorageCondition;
  packagingCondition: string;
  ingredientsSummary: string;
  allergensCsv: string;
  preparedAtLocal: string;
  collectionDeadlineLocal: string;
  foodExpiryAtLocal: string;
  autoAcceptVerifiedNgos: boolean;
  donorSafetyAttested: boolean;
}

function toDatetimeLocalValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export function buildDefaultListingForm(): DonorListingFormValues {
  const now = Date.now();
  return {
    categoryId: "COOKED_MEALS",
    title: "",
    description: "",
    totalQuantity: "25",
    quantityUnit: "portion",
    storageCondition: "HOT_HELD_ABOVE_60C",
    packagingCondition: "Sealed food-grade trays",
    ingredientsSummary: "",
    allergensCsv: "",
    preparedAtLocal: toDatetimeLocalValue(new Date(now - 30 * 60_000)),
    collectionDeadlineLocal: toDatetimeLocalValue(new Date(now + 2 * 3_600_000)),
    foodExpiryAtLocal: toDatetimeLocalValue(new Date(now + 5 * 3_600_000)),
    autoAcceptVerifiedNgos: false,
    donorSafetyAttested: false,
  };
}

export function useDonorListings() {
  const [pickupLocationId, setPickupLocationId] = useState<string | null>(null);
  const [categories, setCategories] = useState<FoodCategoryDto[]>([]);
  const [listings, setListings] = useState<DonationDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [form, setForm] = useState<DonorListingFormValues>(buildDefaultListingForm);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [orgs, cats, mine] = await Promise.all([
        apiClient.getMyOrganizations(),
        apiClient.listCategories(),
        apiClient.listMyDonations({ pageSize: 50 }).catch(() => ({
          page: 1,
          pageSize: 50,
          total: 0,
          items: [] as DonationDto[],
        })),
      ]);
      const donorOrg = orgs.find((o) => o.type === "FOOD_DONOR") ?? null;
      setPickupLocationId(donorOrg?.primaryLocation?.id ?? null);
      setCategories(cats);
      setListings(mine.items);
    } catch (err) {
      setError(err instanceof ApiError ? `${err.code}: ${err.message}` : "Failed to load listings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const updateField = useCallback(
    <K extends keyof DonorListingFormValues>(key: K, value: DonorListingFormValues[K]) => {
      setForm((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  const shelfLifeCheck = useMemo(() => {
    const prep = new Date(form.preparedAtLocal);
    const exp = new Date(form.foodExpiryAtLocal);
    const dead = new Date(form.collectionDeadlineLocal);
    if (
      Number.isNaN(prep.getTime()) ||
      Number.isNaN(exp.getTime()) ||
      Number.isNaN(dead.getTime())
    ) {
      return null;
    }
    return evaluatePfaShelfLife(form.categoryId, prep, exp, dead);
  }, [form.categoryId, form.preparedAtLocal, form.foodExpiryAtLocal, form.collectionDeadlineLocal]);

  const repeatLastListing = useCallback(() => {
    const last = listings[0];
    if (!last) {
      setNotice("No previous listing available to repeat.");
      return;
    }
    const freshTimes = buildDefaultListingForm();
    setForm({
      categoryId: last.categoryId,
      title: last.title,
      description: last.description ?? "",
      totalQuantity: String(Number(last.totalQuantity)),
      quantityUnit: last.quantityUnit,
      storageCondition: last.storageCondition,
      packagingCondition: last.packagingCondition,
      ingredientsSummary: last.ingredientsSummary ?? "",
      allergensCsv: last.allergens.join(", "),
      preparedAtLocal: freshTimes.preparedAtLocal,
      collectionDeadlineLocal: freshTimes.collectionDeadlineLocal,
      foodExpiryAtLocal: freshTimes.foodExpiryAtLocal,
      autoAcceptVerifiedNgos: last.autoAcceptVerifiedNgos,
      donorSafetyAttested: false,
    });
    setNotice("Prefilled form from your most recent listing. Confirm times & safety attestation.");
  }, [listings]);

  const applyExtractedDraft = useCallback((extracted: ExtractedListingDraftResponse) => {
    const { draft } = extracted;
    setForm((prev) => {
      let nextDeadline = prev.collectionDeadlineLocal;
      let nextExpiry = prev.foodExpiryAtLocal;
      if (draft.suggestedDeadlineMinutes !== null) {
        const now = Date.now();
        nextDeadline = toDatetimeLocalValue(
          new Date(now + draft.suggestedDeadlineMinutes * 60_000)
        );
        // Suggest a conservative food expiry buffer after deadline; donor MUST still verify
        nextExpiry = toDatetimeLocalValue(
          new Date(now + Math.max(draft.suggestedDeadlineMinutes + 120, draft.suggestedDeadlineMinutes * 1.4) * 60_000)
        );
      }
      return {
        ...prev,
        categoryId: draft.categoryId ?? prev.categoryId,
        title: draft.title ?? prev.title,
        description: draft.description ?? prev.description,
        totalQuantity:
          draft.totalQuantity !== null ? String(draft.totalQuantity) : prev.totalQuantity,
        quantityUnit: draft.quantityUnit ?? prev.quantityUnit,
        storageCondition: draft.storageCondition ?? prev.storageCondition,
        packagingCondition: draft.packagingCondition ?? prev.packagingCondition,
        ingredientsSummary: draft.ingredientsSummary ?? prev.ingredientsSummary,
        allergensCsv: draft.allergens.length > 0 ? draft.allergens.join(", ") : prev.allergensCsv,
        collectionDeadlineLocal: nextDeadline,
        foodExpiryAtLocal: nextExpiry,
        // NEVER auto-attest food safety (ADR-012)
        donorSafetyAttested: false,
      };
    });
    setNotice(
      "Draft prefilled for review. Verify every highlighted field, allergens, expiry times, and manually attest food safety."
    );
  }, []);

  const submitListing = useCallback(
    async (publishImmediately: boolean): Promise<DonationDto | null> => {
      if (!pickupLocationId) {
        setError("No donor primary branch location found. Complete organization onboarding first.");
        return null;
      }
      if (!form.donorSafetyAttested) {
        setError("You must confirm the food safety attestation before creating a listing.");
        return null;
      }
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        const allergens = form.allergensCsv
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);

        const draft = await apiClient.createDonation({
          pickupLocationId,
          categoryId: form.categoryId,
          title: form.title,
          description: form.description.trim() || undefined,
          totalQuantity: Number(form.totalQuantity),
          quantityUnit: form.quantityUnit,
          storageCondition: form.storageCondition,
          packagingCondition: form.packagingCondition,
          ingredientsSummary: form.ingredientsSummary.trim() || undefined,
          allergens,
          preparedAt: new Date(form.preparedAtLocal).toISOString(),
          foodExpiryAt: new Date(form.foodExpiryAtLocal).toISOString(),
          collectionDeadline: new Date(form.collectionDeadlineLocal).toISOString(),
          autoAcceptVerifiedNgos: form.autoAcceptVerifiedNgos,
          donorSafetyAttested: true,
        });

        const finalDonation = publishImmediately
          ? await apiClient.publishDonation(draft.id)
          : draft;
        setNotice(
          publishImmediately
            ? `Listing "${finalDonation.title}" published.`
            : `Draft "${finalDonation.title}" saved.`
        );
        await load();
        return finalDonation;
      } catch (err) {
        setError(err instanceof ApiError ? `${err.code}: ${err.message}` : "Failed to save listing.");
        return null;
      } finally {
        setBusy(false);
      }
    },
    [pickupLocationId, form, load]
  );

  const publishDraft = useCallback(
    async (donationId: string) => {
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        await apiClient.publishDonation(donationId);
        setNotice("Listing published.");
        await load();
      } catch (err) {
        setError(err instanceof ApiError ? `${err.code}: ${err.message}` : "Publish failed.");
      } finally {
        setBusy(false);
      }
    },
    [load]
  );

  const withdrawListing = useCallback(
    async (donationId: string, reason: string) => {
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        await apiClient.withdrawDonation(donationId, reason);
        setNotice("Listing withdrawn and unhanded-over reservations cancelled.");
        await load();
      } catch (err) {
        setError(err instanceof ApiError ? `${err.code}: ${err.message}` : "Withdraw failed.");
      } finally {
        setBusy(false);
      }
    },
    [load]
  );

  return {
    pickupLocationId,
    categories,
    listings,
    form,
    shelfLifeCheck,
    loading,
    busy,
    error,
    notice,
    updateField,
    repeatLastListing,
    applyExtractedDraft,
    submitListing,
    publishDraft,
    withdrawListing,
    reload: load,
  };
}
