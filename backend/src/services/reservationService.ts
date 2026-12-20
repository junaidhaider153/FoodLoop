import { prisma } from "../db";
import { generatePickupCode } from "../lib/pickupCode";
import {
  LISTING_STATUSES,
  NOTIFICATION_TYPES,
  RESERVATION_STATUSES,
  ROLES,
} from "../lib/statuses";
import { AppError } from "../middleware/error";
import { emitBroadcast, emitToUser } from "../lib/realtime";
import { serializeListing } from "./listingService";
import { createNotification } from "./notificationService";

export async function reserveListing(
  listingId: string,
  ngoId: string,
  quantity: number
) {
  const now = new Date();

  const ngo = await prisma.user.findUnique({
    where: { id: ngoId },
    select: { id: true, name: true },
  });
  if (!ngo) {
    throw new AppError(404, "NGO account not found");
  }

  const result = await prisma.$transaction(async (tx) => {
    const updatedCount = await tx.listing.updateMany({
      where: {
        id: listingId,
        status: LISTING_STATUSES.AVAILABLE,
        deadline: { gt: now },
        quantityAvailable: { gte: quantity },
      },
      data: {
        quantityAvailable: { decrement: quantity },
      },
    });

    if (updatedCount.count === 0) {
      throw new AppError(
        409,
        "Not enough quantity left or listing no longer available"
      );
    }

    const pickupCode = generatePickupCode();
    const reservation = await tx.reservation.create({
      data: {
        listingId,
        ngoId,
        quantity,
        pickupCode,
        status: RESERVATION_STATUSES.RESERVED,
      },
    });

    let listing = await tx.listing.findUniqueOrThrow({
      where: { id: listingId },
      include: {
        donor: { select: { id: true, name: true, businessType: true } },
      },
    });

    if (listing.quantityAvailable === 0) {
      listing = await tx.listing.update({
        where: { id: listingId },
        data: { status: LISTING_STATUSES.RESERVED },
        include: {
          donor: { select: { id: true, name: true, businessType: true } },
        },
      });
    }

    return { reservation, listing };
  });

  const deadlineStr = new Date(result.listing.deadline).toLocaleTimeString(
    "en-US",
    { hour: "numeric", minute: "2-digit" }
  );

  await createNotification({
    userId: result.listing.donorId,
    type: NOTIFICATION_TYPES.RESERVED,
    listingId,
    message: `${ngo.name} reserved ${quantity} ${result.listing.unit} of '${result.listing.title}', pickup by ${deadlineStr}, code ${result.reservation.pickupCode}`,
  });

  const reservationPayload = {
    id: result.reservation.id,
    listingId: result.reservation.listingId,
    status: result.reservation.status,
  };
  await Promise.all([
    emitBroadcast("listing:updated", {
      id: result.listing.id,
      status: result.listing.status,
      quantityAvailable: result.listing.quantityAvailable,
    }),
    emitToUser(ngoId, "reservation:updated", reservationPayload),
    emitToUser(result.listing.donorId, "reservation:updated", reservationPayload),
  ]);

  return {
    reservation: result.reservation,
    listing: serializeListing(result.listing),
  };
}

export async function getNgoReservations(ngoId: string) {
  const reservations = await prisma.reservation.findMany({
    where: { ngoId },
    orderBy: { reservedAt: "desc" },
    include: {
      listing: {
        include: {
          donor: {
            select: {
              id: true,
              name: true,
              businessType: true,
              phone: true,
            },
          },
        },
      },
    },
  });

  return reservations.map((r) => ({
    ...r,
    listing: serializeListing(r.listing),
  }));
}

export async function collectReservation(
  reservationId: string,
  userId: string,
  role: string,
  pickupCode?: string
) {
  const reservation = await prisma.reservation.findUnique({
    where: { id: reservationId },
    include: {
      listing: true,
      ngo: { select: { id: true, name: true } },
    },
  });

  if (!reservation) {
    throw new AppError(404, "Reservation not found");
  }

  const isNgoOwner = role === ROLES.NGO && reservation.ngoId === userId;
  const isDonorOwner =
    role === ROLES.DONOR && reservation.listing.donorId === userId;

  if (!isNgoOwner && !isDonorOwner) {
    throw new AppError(403, "You are not authorized to collect this reservation");
  }

  if (reservation.status !== RESERVATION_STATUSES.RESERVED) {
    throw new AppError(
      400,
      `Reservation cannot be collected in ${reservation.status} status`
    );
  }

  if (new Date(reservation.listing.deadline).getTime() <= Date.now()) {
    throw new AppError(400, "Listing pickup deadline has already passed");
  }

  if (isDonorOwner) {
    if (!pickupCode || pickupCode.trim() !== reservation.pickupCode) {
      throw new AppError(400, "Invalid pickup code");
    }
  }

  const { updatedReservation, updatedListing } = await prisma.$transaction(
    async (tx) => {
      const updatedReservation = await tx.reservation.update({
        where: { id: reservationId },
        data: {
          status: RESERVATION_STATUSES.COLLECTED,
          collectedAt: new Date(),
        },
      });

      const listing = await tx.listing.findUniqueOrThrow({
        where: { id: reservation.listingId },
        include: { reservations: true },
      });

      const allNonCancelledCollected = listing.reservations
        .filter((r) => r.status !== RESERVATION_STATUSES.CANCELLED)
        .every((r) => r.status === RESERVATION_STATUSES.COLLECTED);

      let finalListing = listing;
      if (listing.quantityAvailable === 0 && allNonCancelledCollected) {
        finalListing = await tx.listing.update({
          where: { id: listing.id },
          data: { status: LISTING_STATUSES.COLLECTED },
          include: { reservations: true },
        });
      }

      return { updatedReservation, updatedListing: finalListing };
    }
  );

  const otherPartyId = isNgoOwner
    ? reservation.listing.donorId
    : reservation.ngoId;
  const actorLabel = isNgoOwner ? reservation.ngo.name : "Donor";

  await createNotification({
    userId: otherPartyId,
    type: NOTIFICATION_TYPES.COLLECTED,
    listingId: reservation.listingId,
    message: `${actorLabel} marked ${reservation.quantity} ${reservation.listing.unit} of '${reservation.listing.title}' as collected.`,
  });

  const reservationPayload = {
    id: updatedReservation.id,
    listingId: updatedReservation.listingId,
    status: updatedReservation.status,
  };
  await Promise.all([
    emitBroadcast("listing:updated", {
      id: updatedListing.id,
      status: updatedListing.status,
      quantityAvailable: updatedListing.quantityAvailable,
    }),
    emitToUser(reservation.ngoId, "reservation:updated", reservationPayload),
    emitToUser(
      reservation.listing.donorId,
      "reservation:updated",
      reservationPayload
    ),
  ]);

  return updatedReservation;
}

export async function cancelReservation(
  reservationId: string,
  userId: string,
  role: string
) {
  const reservation = await prisma.reservation.findUnique({
    where: { id: reservationId },
    include: {
      listing: true,
      ngo: { select: { id: true, name: true } },
    },
  });

  if (!reservation) {
    throw new AppError(404, "Reservation not found");
  }

  const isNgoOwner = role === ROLES.NGO && reservation.ngoId === userId;
  const isDonorOwner =
    role === ROLES.DONOR && reservation.listing.donorId === userId;

  if (!isNgoOwner && !isDonorOwner) {
    throw new AppError(403, "You are not authorized to cancel this reservation");
  }

  if (reservation.status !== RESERVATION_STATUSES.RESERVED) {
    throw new AppError(
      400,
      `Reservation cannot be cancelled in ${reservation.status} status`
    );
  }

  const now = new Date();
  const isExpired = new Date(reservation.listing.deadline) <= now;

  const { updatedReservation, updatedListing } = await prisma.$transaction(
    async (tx) => {
      const updatedReservation = await tx.reservation.update({
        where: { id: reservationId },
        data: { status: RESERVATION_STATUSES.CANCELLED },
      });

      const listing = await tx.listing.update({
        where: { id: reservation.listingId },
        data: {
          quantityAvailable: { increment: reservation.quantity },
          ...(!isExpired &&
          (reservation.listing.status === LISTING_STATUSES.RESERVED ||
            reservation.listing.status === LISTING_STATUSES.AVAILABLE)
            ? { status: LISTING_STATUSES.AVAILABLE }
            : {}),
        },
      });

      return { updatedReservation, updatedListing: listing };
    }
  );

  const otherPartyId = isNgoOwner
    ? reservation.listing.donorId
    : reservation.ngoId;
  const actorLabel = isNgoOwner ? reservation.ngo.name : "Donor";

  await createNotification({
    userId: otherPartyId,
    type: NOTIFICATION_TYPES.CANCELLED,
    listingId: reservation.listingId,
    message: `${actorLabel} cancelled the reservation of ${reservation.quantity} ${reservation.listing.unit} for '${reservation.listing.title}'.`,
  });

  const reservationPayload = {
    id: updatedReservation.id,
    listingId: updatedReservation.listingId,
    status: updatedReservation.status,
  };
  await Promise.all([
    emitBroadcast("listing:updated", {
      id: updatedListing.id,
      status: updatedListing.status,
      quantityAvailable: updatedListing.quantityAvailable,
    }),
    emitToUser(reservation.ngoId, "reservation:updated", reservationPayload),
    emitToUser(
      reservation.listing.donorId,
      "reservation:updated",
      reservationPayload
    ),
  ]);

  return updatedReservation;
}
