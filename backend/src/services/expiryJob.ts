import { prisma } from "../db";
import {
  LISTING_STATUSES,
  NOTIFICATION_TYPES,
  RESERVATION_STATUSES,
} from "../lib/statuses";
import { emitBroadcast, emitToUser } from "../lib/realtime";
import { createNotification } from "./notificationService";

export interface ExpiryRunResult {
  expiredListings: number;
  expiredReservations: number;
  remindersSent: number;
}

export async function runExpiry(): Promise<ExpiryRunResult> {
  const now = new Date();
  let expiredListingsCount = 0;
  let expiredReservationsCount = 0;
  let remindersSent = 0;

  const expiredListings = await prisma.listing.findMany({
    where: {
      status: { in: [LISTING_STATUSES.AVAILABLE, LISTING_STATUSES.RESERVED] },
      deadline: { lt: now },
    },
    include: {
      reservations: true,
    },
  });

  for (const listing of expiredListings) {
    const hasCollected = listing.reservations.some(
      (r) => r.status === RESERVATION_STATUSES.COLLECTED
    );
    const nextListingStatus = hasCollected
      ? LISTING_STATUSES.COLLECTED
      : LISTING_STATUSES.EXPIRED;

    const reservedOnes = listing.reservations.filter(
      (r) => r.status === RESERVATION_STATUSES.RESERVED
    );

    const txResult = await prisma.$transaction(async (tx) => {
      const claim = await tx.listing.updateMany({
        where: {
          id: listing.id,
          status: {
            in: [LISTING_STATUSES.AVAILABLE, LISTING_STATUSES.RESERVED],
          },
        },
        data: { status: nextListingStatus },
      });

      if (claim.count === 0) {
        return null;
      }

      let expiredRes = 0;
      if (reservedOnes.length > 0) {
        const resUpdate = await tx.reservation.updateMany({
          where: {
            listingId: listing.id,
            status: RESERVATION_STATUSES.RESERVED,
          },
          data: { status: RESERVATION_STATUSES.EXPIRED },
        });
        expiredRes = resUpdate.count;
      }

      const updated = await tx.listing.findUniqueOrThrow({
        where: { id: listing.id },
      });

      return { updated, expiredRes };
    });

    if (!txResult) continue;

    expiredListingsCount += 1;
    expiredReservationsCount += txResult.expiredRes;

    if (nextListingStatus === LISTING_STATUSES.EXPIRED) {
      await createNotification({
        userId: listing.donorId,
        type: NOTIFICATION_TYPES.EXPIRED,
        listingId: listing.id,
        message: `Your listing '${listing.title}' expired with ${listing.quantityAvailable} ${listing.unit} unclaimed.`,
      });
    }

    for (const res of reservedOnes) {
      await createNotification({
        userId: res.ngoId,
        type: NOTIFICATION_TYPES.EXPIRED,
        listingId: listing.id,
        message: `Your reservation for '${listing.title}' (${res.quantity} ${listing.unit}) has expired.`,
      });
      await emitToUser(res.ngoId, "reservation:updated", {
        id: res.id,
        listingId: res.listingId,
        status: RESERVATION_STATUSES.EXPIRED,
      });
    }

    await emitBroadcast("listing:updated", {
      id: txResult.updated.id,
      status: txResult.updated.status,
      quantityAvailable: txResult.updated.quantityAvailable,
    });
  }

  // Send 30-minute pickup reminders for active RESERVED reservations (DB-backed idempotency)
  const thirtyMinFromNow = new Date(now.getTime() + 30 * 60_000);
  const upcomingReservations = await prisma.reservation.findMany({
    where: {
      status: RESERVATION_STATUSES.RESERVED,
      reminderSentAt: null,
      listing: {
        deadline: { gt: now, lte: thirtyMinFromNow },
      },
    },
    include: {
      listing: { select: { id: true, title: true, deadline: true } },
    },
  });

  for (const res of upcomingReservations) {
    const claimed = await prisma.reservation.updateMany({
      where: {
        id: res.id,
        status: RESERVATION_STATUSES.RESERVED,
        reminderSentAt: null,
      },
      data: { reminderSentAt: now },
    });

    if (claimed.count !== 1) continue;

    remindersSent += 1;
    const minsLeft = Math.max(
      1,
      Math.round(
        (new Date(res.listing.deadline).getTime() - now.getTime()) / 60_000
      )
    );
    await createNotification({
      userId: res.ngoId,
      type: NOTIFICATION_TYPES.INFO,
      listingId: res.listing.id,
      message: `Reminder: Pickup for '${res.listing.title}' (code ${res.pickupCode}) is due in ${minsLeft} minute(s).`,
    });
  }

  return {
    expiredListings: expiredListingsCount,
    expiredReservations: expiredReservationsCount,
    remindersSent,
  };
}
