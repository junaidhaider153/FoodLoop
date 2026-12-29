import { describe, expect, it } from "vitest";
import {
  CATEGORIES_REQUIRING_15PCT_SHELF_LIFE,
  CreateOrganizationBodySchema,
  CreateReservationBodySchema,
  ErrorEnvelopeSchema,
  FoodCategoryIdSchema,
  NearbyDonationsQuerySchema,
  OpenDisputeBodySchema,
  PositiveDecimalStringSchema,
  evaluatePfaShelfLife,
  fuzzPublicCoordinate,
} from "../src/index.js";

describe("evaluatePfaShelfLife boundaries", () => {
  const preparedAt = new Date("2026-12-30T00:00:00.000Z");
  const foodExpiryAt = new Date("2026-12-30T10:00:00.000Z"); // 10 hours total

  it("passes at exactly 15.00% remaining shelf life for regulated categories", () => {
    const exact15Pct = new Date("2026-12-30T08:30:00.000Z"); // 1.5h / 10h = 15.00%
    for (const cat of CATEGORIES_REQUIRING_15PCT_SHELF_LIFE) {
      const res = evaluatePfaShelfLife(cat, preparedAt, foodExpiryAt, exact15Pct);
      expect(res.applicable).toBe(true);
      expect(res.remainingPercent).toBe(15);
      expect(res.meetsThreshold).toBe(true);
      expect(res.warningMessage).toBeNull();
    }
  });

  it("blocks just below 15% (14.99%) for all 4 regulated categories", () => {
    const justBelow15 = new Date(foodExpiryAt.getTime() - 10 * 3_600_000 * 0.1499);
    for (const cat of CATEGORIES_REQUIRING_15PCT_SHELF_LIFE) {
      const res = evaluatePfaShelfLife(cat, preparedAt, foodExpiryAt, justBelow15);
      expect(res.applicable).toBe(true);
      expect(res.remainingPercent).toBeLessThan(15);
      expect(res.meetsThreshold).toBe(false);
      expect(res.warningMessage).toContain("15% statutory minimum");
      expect(res.warningMessage).toContain(cat);
    }
  });

  it("allows below 15% (while still unexpired) for unregulated categories", () => {
    const fivePctLeft = new Date("2026-12-30T09:30:00.000Z"); // 5% left
    const unregulated = FoodCategoryIdSchema.options.filter(
      (c) => !CATEGORIES_REQUIRING_15PCT_SHELF_LIFE.has(c)
    );
    expect(unregulated.length).toBe(3);
    for (const cat of unregulated) {
      const res = evaluatePfaShelfLife(cat, preparedAt, foodExpiryAt, fivePctLeft);
      expect(res.applicable).toBe(false);
      expect(res.remainingPercent).toBe(5);
      expect(res.meetsThreshold).toBe(true);
      expect(res.warningMessage).toBeNull();
    }
  });

  it("rejects expired or zero/negative shelf-life windows for every category", () => {
    for (const cat of FoodCategoryIdSchema.options) {
      const atExpiry = evaluatePfaShelfLife(cat, preparedAt, foodExpiryAt, foodExpiryAt);
      expect(atExpiry.meetsThreshold).toBe(false);
      expect(atExpiry.remainingPercent).toBe(0);
      expect(atExpiry.warningMessage).toContain("expiry");

      const invalidWindow = evaluatePfaShelfLife(cat, foodExpiryAt, preparedAt, preparedAt);
      expect(invalidWindow.meetsThreshold).toBe(false);
      expect(invalidWindow.remainingPercent).toBe(0);
    }
  });

  it("supports default `now` parameter when omitted", () => {
    const past = new Date(Date.now() - 3_600_000);
    const future = new Date(Date.now() + 9 * 3_600_000);
    const res = evaluatePfaShelfLife("BAKERY_FINISHED", past, future);
    expect(res.applicable).toBe(true);
    expect(res.meetsThreshold).toBe(true);
    expect(res.remainingPercent).toBeGreaterThan(80);
  });
});

describe("fuzzPublicCoordinate", () => {
  it("snaps within half a grid cell on both axes for default 0.004 deg grid", () => {
    const points = [
      [31.418, 73.079],
      [31.5204, 74.3587],
      [-33.8688, 151.2093],
      [0, 0],
    ] as const;

    for (const [lat, lng] of points) {
      const fuzzed = fuzzPublicCoordinate(lat, lng);
      expect(Math.abs(fuzzed.lat - lat)).toBeLessThanOrEqual(0.0020001);
      expect(Math.abs(fuzzed.lng - lng)).toBeLessThanOrEqual(0.0020001);
    }
  });

  it("supports custom grid granularity and preserves exact grid multiples", () => {
    expect(fuzzPublicCoordinate(31.4, 73.1, 0.01)).toEqual({ lat: 31.4, lng: 73.1 });
    expect(fuzzPublicCoordinate(31.404, 73.104, 0.01)).toEqual({ lat: 31.4, lng: 73.1 });
    expect(fuzzPublicCoordinate(31.406, 73.106, 0.01)).toEqual({ lat: 31.41, lng: 73.11 });
  });
});

describe("additional contract schemas", () => {
  it("validates PositiveDecimalStringSchema edge cases", () => {
    expect(PositiveDecimalStringSchema.safeParse("0.001").success).toBe(true);
    expect(PositiveDecimalStringSchema.safeParse(100000).success).toBe(true);
    expect(PositiveDecimalStringSchema.safeParse(0).success).toBe(false);
    expect(PositiveDecimalStringSchema.safeParse(-5).success).toBe(false);
    expect(PositiveDecimalStringSchema.safeParse("1.2345").success).toBe(false);
    expect(PositiveDecimalStringSchema.safeParse(100000.001).success).toBe(false);
  });

  it("validates CreateOrganizationBodySchema, CreateReservationBodySchema, OpenDisputeBodySchema, NearbyDonationsQuerySchema, and ErrorEnvelopeSchema", () => {
    expect(
      CreateOrganizationBodySchema.safeParse({
        type: "FOOD_DONOR",
        legalName: "Lahore Fresh Bakers Pvt Ltd",
        displayName: "Lahore Fresh Bakers",
        contactPhone: "+923001234567",
        contactEmail: "ops@lahorebakers.pk",
        primaryLocation: {
          city: "Lahore",
          areaPublicLabel: "Gulberg III",
          exactAddress: "Plot 14, Main Boulevard Gulberg III",
          lat: 31.5102,
          lng: 74.3441,
        },
      }).success
    ).toBe(true);

    expect(CreateReservationBodySchema.safeParse({ requestedQuantity: 15 }).success).toBe(true);
    expect(CreateReservationBodySchema.safeParse({ requestedQuantity: 0 }).success).toBe(false);

    expect(
      OpenDisputeBodySchema.safeParse({
        reason: "Received 20 portions instead of 30",
        observedQuantity: 20,
      }).success
    ).toBe(true);

    const nearby = NearbyDonationsQuerySchema.safeParse({ lat: "31.418", lng: "73.079" });
    expect(nearby.success).toBe(true);
    if (nearby.success) {
      expect(nearby.data.radiusMeters).toBe(10000);
      expect(nearby.data.pageSize).toBe(20);
      expect(nearby.data.sort).toBe("nearest");
    }
    expect(NearbyDonationsQuerySchema.safeParse({ lat: 31.4, lng: 73.0, radiusMeters: 60000 }).success).toBe(false);
    expect(NearbyDonationsQuerySchema.safeParse({ lat: 31.4, lng: 73.0, pageSize: 51 }).success).toBe(false);

    expect(
      ErrorEnvelopeSchema.safeParse({
        error: { code: "RESOURCE_BUSY", message: "Lock contention; retry." },
      }).success
    ).toBe(true);
  });
});
