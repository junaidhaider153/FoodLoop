import { describe, expect, it } from "vitest";
import {
  DONATION_TRANSITIONS,
  DonationStatusSchema,
  RESERVATION_TRANSITIONS,
  ReservationStatusSchema,
  assertDonationTransition,
  assertReservationTransition,
  canCancelReservation,
  canIssuePickupPass,
  canOpenDispute,
  computeHoldExpiry,
  shouldReleaseAllocation,
  type DonationAction,
  type ReservationAction,
} from "../src/index.js";

const ALL_DONATION_STATUSES = DonationStatusSchema.options;
const ALL_DONATION_ACTIONS: DonationAction[] = ["PUBLISH", "WITHDRAW", "EXPIRE", "ARCHIVE"];

const ALL_RESERVATION_STATUSES = ReservationStatusSchema.options;
const ALL_RESERVATION_ACTIONS: ReservationAction[] = [
  "ACCEPT",
  "DECLINE",
  "MARK_READY",
  "COMPLETE",
  "CANCEL",
  "EXPIRE_HOLD",
  "OPEN_DISPUTE",
  "RESOLVE_DISPUTE_COMPLETE",
  "RESOLVE_DISPUTE_CANCEL",
];

describe("exhaustive donation state machine", () => {
  it("validates every (status, action) pair against DONATION_TRANSITIONS", () => {
    for (const status of ALL_DONATION_STATUSES) {
      for (const action of ALL_DONATION_ACTIONS) {
        const expected = DONATION_TRANSITIONS[status][action];
        if (expected) {
          expect(assertDonationTransition(status, action)).toBe(expected);
        } else {
          expect(() => assertDonationTransition(status, action)).toThrow(
            `Illegal donation transition: ${status} --(${action})--> ?`
          );
        }
      }
    }
  });

  it("ensures ARCHIVED is strictly terminal", () => {
    expect(DONATION_TRANSITIONS.ARCHIVED).toEqual({});
  });
});

describe("exhaustive reservation state machine", () => {
  it("validates every (status, action) pair against RESERVATION_TRANSITIONS", () => {
    for (const status of ALL_RESERVATION_STATUSES) {
      for (const action of ALL_RESERVATION_ACTIONS) {
        const expected = RESERVATION_TRANSITIONS[status][action];
        if (expected) {
          expect(assertReservationTransition(status, action)).toBe(expected);
        } else {
          expect(() => assertReservationTransition(status, action)).toThrow(
            `Illegal reservation transition: ${status} --(${action})--> ?`
          );
        }
      }
    }
  });

  it("covers shouldReleaseAllocation for every reservation status", () => {
    const releasing = new Set(["DECLINED", "CANCELLED", "EXPIRED"]);
    for (const status of ALL_RESERVATION_STATUSES) {
      expect(shouldReleaseAllocation(status)).toBe(releasing.has(status));
    }
  });

  it("covers canCancelReservation across all statuses and handover timestamps", () => {
    const cancellableBeforeHandover = new Set(["REQUESTED", "ACCEPTED", "READY_FOR_PICKUP"]);
    const isoNow = new Date().toISOString();
    for (const status of ALL_RESERVATION_STATUSES) {
      expect(canCancelReservation(status, null)).toBe(cancellableBeforeHandover.has(status));
      expect(canCancelReservation(status, new Date())).toBe(false);
      expect(canCancelReservation(status, isoNow)).toBe(false);
    }
  });

  it("covers canOpenDispute across all statuses and handover timestamps", () => {
    const disputableAfterHandover = new Set(["ACCEPTED", "READY_FOR_PICKUP"]);
    const isoNow = new Date().toISOString();
    for (const status of ALL_RESERVATION_STATUSES) {
      expect(canOpenDispute(status, null)).toBe(false);
      expect(canOpenDispute(status, new Date())).toBe(disputableAfterHandover.has(status));
      expect(canOpenDispute(status, isoNow)).toBe(disputableAfterHandover.has(status));
    }
  });

  it("covers canIssuePickupPass across all statuses and handover timestamps", () => {
    const issuableBeforeHandover = new Set(["ACCEPTED", "READY_FOR_PICKUP"]);
    const isoNow = new Date().toISOString();
    for (const status of ALL_RESERVATION_STATUSES) {
      expect(canIssuePickupPass(status, null)).toBe(issuableBeforeHandover.has(status));
      expect(canIssuePickupPass(status, new Date())).toBe(false);
      expect(canIssuePickupPass(status, isoNow)).toBe(false);
    }
  });
});

describe("computeHoldExpiry boundaries", () => {
  const base = new Date("2026-12-30T10:00:00.000Z");

  it("returns null when deadline is in the past, equal to now, or under 3 minutes", () => {
    expect(computeHoldExpiry(base, new Date(base.getTime() - 10_000))).toBeNull();
    expect(computeHoldExpiry(base, new Date(base.getTime()))).toBeNull();
    expect(computeHoldExpiry(base, new Date(base.getTime() + 3 * 60_000 - 1))).toBeNull();
  });

  it("clamps minimum hold to 60 seconds at the 3-minute boundary", () => {
    const atThreeMin = computeHoldExpiry(base, new Date(base.getTime() + 3 * 60_000));
    expect(atThreeMin).not.toBeNull();
    expect(atThreeMin!.getTime() - base.getTime()).toBe(60_000);
  });

  it("uses 25% of remaining window between 4 and 60 minutes", () => {
    const atFourMin = computeHoldExpiry(base, new Date(base.getTime() + 4 * 60_000));
    expect(atFourMin!.getTime() - base.getTime()).toBe(60_000);

    const atFortyMin = computeHoldExpiry(base, new Date(base.getTime() + 40 * 60_000));
    expect(atFortyMin!.getTime() - base.getTime()).toBe(10 * 60_000);

    const atSixtyMin = computeHoldExpiry(base, new Date(base.getTime() + 60 * 60_000));
    expect(atSixtyMin!.getTime() - base.getTime()).toBe(15 * 60_000);
  });

  it("caps hold at exactly 15 minutes for long collection windows", () => {
    const atFiveHours = computeHoldExpiry(base, new Date(base.getTime() + 300 * 60_000));
    expect(atFiveHours!.getTime() - base.getTime()).toBe(15 * 60_000);
  });
});
