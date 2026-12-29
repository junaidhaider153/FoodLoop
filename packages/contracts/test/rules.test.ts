import { describe, expect, it } from "vitest";
import {
  AdminVerifyOrganizationBodySchema,
  ConfirmCollectionBodySchema,
  CreateDonationBodySchema,
  RESERVATION_TRANSITIONS,
  ResolveDisputeBodySchema,
  WithdrawDonationBodySchema,
  canCancelReservation,
  canIssuePickupPass,
  computeHoldExpiry,
  fuzzPublicCoordinate,
  shouldReleaseAllocation,
} from "../src/index.js";

const at = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
const parse = (over: Record<string, unknown> = {}) =>
  CreateDonationBodySchema.safeParse({
    pickupLocationId: "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
    categoryId: "COOKED_MEALS",
    title: "Rice",
    totalQuantity: 10,
    quantityUnit: "portion",
    storageCondition: "AMBIENT",
    packagingCondition: "boxed",
    donorSafetyAttested: true,
    preparedAt: at(-1),
    foodExpiryAt: at(9),
    collectionDeadline: at(2),
    ...over,
  }).success;

describe("donation rules", () => {
  it("accepts a valid listing", () => expect(parse()).toBe(true));
  it("rejects an expired pickup window", () => expect(parse({ preparedAt: at(-9), foodExpiryAt: at(-1), collectionDeadline: at(-2) })).toBe(false));
  it("rejects a future preparation time", () => expect(parse({ preparedAt: at(1) })).toBe(false));
  it("rejects fractional counted units", () => expect(parse({ totalQuantity: 1.5 })).toBe(false));
  it("allows fractional kg", () => expect(parse({ totalQuantity: 1.5, quantityUnit: "kg" })).toBe(true));
  it("rejects quantities that round to zero", () => expect(parse({ totalQuantity: 0.0001, quantityUnit: "kg" })).toBe(false));
  it("blocks bakery pickup inside the last 15% of shelf life", () => {
    const bakery = { categoryId: "BAKERY_FINISHED", preparedAt: at(-1), foodExpiryAt: at(9) };
    expect(parse({ ...bakery, collectionDeadline: at(8.4) })).toBe(false);
    expect(parse({ ...bakery, collectionDeadline: at(7) })).toBe(true);
  });
});

describe("state, handover lock-in and helpers", () => {
  it("never leaves a final state", () => {
    for (const s of ["COMPLETED", "DECLINED", "CANCELLED", "EXPIRED"] as const)
      expect(RESERVATION_TRANSITIONS[s]).toEqual({});
  });
  it("releases stock only for declined, cancelled, expired", () => {
    expect(["DECLINED", "CANCELLED", "EXPIRED"].every((s) => shouldReleaseAllocation(s as never))).toBe(true);
    expect(shouldReleaseAllocation("COMPLETED")).toBe(false);
  });
  it("forbids cancel and pickup-pass rotation after donor handover confirmation", () => {
    expect(canCancelReservation("ACCEPTED", null)).toBe(true);
    expect(canCancelReservation("ACCEPTED", new Date())).toBe(false);
    expect(canCancelReservation("READY_FOR_PICKUP", new Date())).toBe(false);
    expect(canIssuePickupPass("ACCEPTED", null)).toBe(true);
    expect(canIssuePickupPass("ACCEPTED", new Date())).toBe(false);
  });
  it("holds for 25% of the window, at most 15 minutes", () => {
    const now = new Date();
    const hold = (mins: number) => computeHoldExpiry(now, new Date(now.getTime() + mins * 60_000));
    expect(hold(20)!.getTime() - now.getTime()).toBe(5 * 60_000);
    expect(hold(600)!.getTime() - now.getTime()).toBe(15 * 60_000);
    expect(hold(2)).toBeNull();
  });
  it("snaps nearby points to one grid cell", () => {
    expect(fuzzPublicCoordinate(31.4001, 73.1001)).toEqual(fuzzPublicCoordinate(31.4006, 73.1006));
  });
});

describe("compliance, handover and dispute schemas", () => {
  it("blocks admin approval without NACTA check", () => {
    expect(
      AdminVerifyOrganizationBodySchema.safeParse({
        decision: "APPROVED",
        reason: "Verified PFA and PCC documents",
        nactaProscribedListChecked: false,
      }).success
    ).toBe(false);
    expect(
      AdminVerifyOrganizationBodySchema.safeParse({
        decision: "APPROVED",
        reason: "Verified PFA and PCC documents",
        nactaProscribedListChecked: true,
      }).success
    ).toBe(true);
    expect(
      AdminVerifyOrganizationBodySchema.safeParse({
        decision: "REJECTED",
        reason: "Expired PFA license uploaded",
        nactaProscribedListChecked: false,
      }).success
    ).toBe(true);
  });
  it("rejects sending both qrToken and fallbackPin", () => {
    expect(
      ConfirmCollectionBodySchema.safeParse({
        qrToken: "abcdefghijklmnopqrstuvwxyz",
        fallbackPin: "123456",
        actualQuantity: 10,
      }).success
    ).toBe(false);
  });
  it("requires a reason on withdraw and finalQuantity when resolving dispute as COMPLETED", () => {
    expect(WithdrawDonationBodySchema.safeParse({ reason: "" }).success).toBe(false);
    expect(ResolveDisputeBodySchema.safeParse({ outcome: "COMPLETED", reason: "Verified with receipts" }).success).toBe(false);
    expect(ResolveDisputeBodySchema.safeParse({ outcome: "COMPLETED", finalQuantity: 25, reason: "Verified with receipts" }).success).toBe(true);
    expect(ResolveDisputeBodySchema.safeParse({ outcome: "CANCELLED", reason: "No handover occurred" }).success).toBe(true);
  });
});
