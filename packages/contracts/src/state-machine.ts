import type { DonationStatus, ReservationStatus } from "./enums.js";

/**
 * Pure, deterministic state transition tables for FoodLoop.
 * Zero DB dependencies — unit-test exhaustively before touching PostgreSQL.
 */

export type DonationAction = "PUBLISH" | "WITHDRAW" | "EXPIRE" | "ARCHIVE";

export const DONATION_TRANSITIONS: Readonly<
  Record<DonationStatus, Partial<Record<DonationAction, DonationStatus>>>
> = {
  DRAFT: {
    PUBLISH: "PUBLISHED",
    ARCHIVE: "ARCHIVED",
  },
  PUBLISHED: {
    WITHDRAW: "WITHDRAWN",
    EXPIRE: "EXPIRED",
  },
  WITHDRAWN: {
    ARCHIVE: "ARCHIVED",
  },
  EXPIRED: {
    ARCHIVE: "ARCHIVED",
  },
  ARCHIVED: {},
};

export type ReservationAction =
  | "ACCEPT"
  | "DECLINE"
  | "MARK_READY"
  | "COMPLETE"
  | "CANCEL"
  | "EXPIRE_HOLD"
  | "OPEN_DISPUTE"
  | "RESOLVE_DISPUTE_COMPLETE"
  | "RESOLVE_DISPUTE_CANCEL";

export const RESERVATION_TRANSITIONS: Readonly<
  Record<ReservationStatus, Partial<Record<ReservationAction, ReservationStatus>>>
> = {
  REQUESTED: {
    ACCEPT: "ACCEPTED",
    DECLINE: "DECLINED",
    CANCEL: "CANCELLED",
    EXPIRE_HOLD: "EXPIRED",
  },
  ACCEPTED: {
    MARK_READY: "READY_FOR_PICKUP",
    COMPLETE: "COMPLETED",
    CANCEL: "CANCELLED",
    EXPIRE_HOLD: "EXPIRED",
    OPEN_DISPUTE: "DISPUTED",
  },
  READY_FOR_PICKUP: {
    COMPLETE: "COMPLETED",
    CANCEL: "CANCELLED",
    EXPIRE_HOLD: "EXPIRED",
    OPEN_DISPUTE: "DISPUTED",
  },
  DISPUTED: {
    RESOLVE_DISPUTE_COMPLETE: "COMPLETED",
    RESOLVE_DISPUTE_CANCEL: "CANCELLED",
  },
  COMPLETED: {},
  DECLINED: {},
  CANCELLED: {},
  EXPIRED: {},
};

export function assertDonationTransition(
  from: DonationStatus,
  action: DonationAction
): DonationStatus {
  const next = DONATION_TRANSITIONS[from]?.[action];
  if (!next) {
    throw new Error(`Illegal donation transition: ${from} --(${action})--> ?`);
  }
  return next;
}

export function assertReservationTransition(
  from: ReservationStatus,
  action: ReservationAction
): ReservationStatus {
  const next = RESERVATION_TRANSITIONS[from]?.[action];
  if (!next) {
    throw new Error(`Illegal reservation transition: ${from} --(${action})--> ?`);
  }
  return next;
}

export function shouldReleaseAllocation(nextStatus: ReservationStatus): boolean {
  return nextStatus === "DECLINED" || nextStatus === "CANCELLED" || nextStatus === "EXPIRED";
}

/**
 * Once the donor has confirmed physical handover (donorConfirmedHandoverAt !== null),
 * cancellation and pickup-pass rotation are forbidden; discrepancies must go through DISPUTED.
 */
export function canCancelReservation(
  status: ReservationStatus,
  donorConfirmedHandoverAt: Date | string | null
): boolean {
  if (donorConfirmedHandoverAt !== null) return false;
  return Boolean(RESERVATION_TRANSITIONS[status]?.CANCEL);
}

/**
 * A dispute freezes stock, so it is only valid once the donor has confirmed a physical handover (ADR-027).
 */
export function canOpenDispute(
  status: ReservationStatus,
  donorConfirmedHandoverAt: Date | string | null
): boolean {
  if (donorConfirmedHandoverAt === null) return false;
  return Boolean(RESERVATION_TRANSITIONS[status]?.OPEN_DISPUTE);
}

export function canIssuePickupPass(
  status: ReservationStatus,
  donorConfirmedHandoverAt: Date | string | null
): boolean {
  if (donorConfirmedHandoverAt !== null) return false;
  return status === "ACCEPTED" || status === "READY_FOR_PICKUP";
}

/**
 * Computes dynamic hold expiry: NOW + MIN(15 mins, 25% of remaining collection window).
 * Returns null if fewer than 3 minutes remain before collection_deadline.
 */
export function computeHoldExpiry(now: Date, collectionDeadline: Date): Date | null {
  const remainingMs = collectionDeadline.getTime() - now.getTime();
  const minWindowMs = 3 * 60 * 1000;
  if (remainingMs < minWindowMs) return null;
  const maxHoldMs = 15 * 60 * 1000;
  const holdMs = Math.min(maxHoldMs, Math.floor(remainingMs * 0.25));
  return new Date(now.getTime() + Math.max(holdMs, 60 * 1000));
}
