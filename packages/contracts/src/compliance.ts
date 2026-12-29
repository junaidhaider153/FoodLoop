import type { FoodCategoryId } from "./enums.js";

/**
 * Punjab Food Authority (Disposal of Excess Food) Regulations, 2019 helper.
 * Evaluates the category-specific 15% remaining shelf-life minimum.
 * Pass the collection deadline as `now` to check the latest possible pickup.
 */
export const CATEGORIES_REQUIRING_15PCT_SHELF_LIFE: ReadonlySet<FoodCategoryId> = new Set([
  "BAKERY_FINISHED",
  "DOUGH_BASED",
  "DAIRY_PRODUCTS",
  "SWEETS_CONFECTIONERY",
]);

export interface ShelfLifeEvaluation {
  applicable: boolean;
  remainingPercent: number;
  meetsThreshold: boolean;
  warningMessage: string | null;
}

export function evaluatePfaShelfLife(
  categoryId: FoodCategoryId,
  preparedAt: Date,
  foodExpiryAt: Date,
  now: Date = new Date()
): ShelfLifeEvaluation {
  const totalMs = foodExpiryAt.getTime() - preparedAt.getTime();
  const remainingMs = foodExpiryAt.getTime() - now.getTime();
  if (totalMs <= 0 || remainingMs <= 0) {
    return {
      applicable: CATEGORIES_REQUIRING_15PCT_SHELF_LIFE.has(categoryId),
      remainingPercent: 0,
      meetsThreshold: false,
      warningMessage: "Food has passed or reached its expiry time and cannot be listed.",
    };
  }
  const remainingPercent = Number(((remainingMs / totalMs) * 100).toFixed(2));
  const applicable = CATEGORIES_REQUIRING_15PCT_SHELF_LIFE.has(categoryId);
  const meetsThreshold = !applicable || remainingPercent >= 15;
  return {
    applicable,
    remainingPercent,
    meetsThreshold,
    warningMessage:
      applicable && !meetsThreshold
        ? `Remaining shelf life (${remainingPercent}%) is below the 15% statutory minimum in PFA Disposal of Excess Food Regulations, 2019 for ${categoryId}.`
        : null,
  };
}

/**
 * Snaps public coordinates to a ~400m privacy grid (~0.004 deg) prior to reservation ACCEPTED.
 */
export function fuzzPublicCoordinate(lat: number, lng: number, gridDeg = 0.004): {
  lat: number;
  lng: number;
} {
  return {
    lat: Number((Math.round(lat / gridDeg) * gridDeg).toFixed(4)),
    lng: Number((Math.round(lng / gridDeg) * gridDeg).toFixed(4)),
  };
}
