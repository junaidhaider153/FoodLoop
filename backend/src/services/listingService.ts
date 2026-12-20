import { prisma } from "../db";
import { getBoundingBox, haversineKm } from "../lib/geo";
import {
  LISTING_STATUSES,
  NOTIFICATION_TYPES,
  RESERVATION_STATUSES,
  ROLES,
  type FoodCategory,
} from "../lib/statuses";
import { AppError } from "../middleware/error";
import { emitBroadcast } from "../lib/realtime";
import { createNotification } from "./notificationService";

function parseAllergens(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function serializeListing<T extends { allergens: string }>(listing: T) {
  return {
    ...listing,
    allergens: parseAllergens(listing.allergens),
  };
}

export async function createListing(
  donorId: string,
  input: {
    title: string;
    description?: string;
    category: FoodCategory;
    allergens: string[];
    unit: string;
    quantityTotal: number;
    pickupAddress: string;
    lat?: number | null;
    lng?: number | null;
    deadline: Date;
    safetyNote?: string | null;
    aiSuggested?: boolean;
  }
) {
  const minDeadline = new Date(Date.now() + 60_000);
  if (input.deadline.getTime() < minDeadline.getTime()) {
    throw new AppError(400, "Deadline must be at least 1 minute in the future");
  }

  const donor = await prisma.user.findUnique({
    where: { id: donorId },
    select: { lat: true, lng: true, address: true },
  });

  const listing = await prisma.listing.create({
    data: {
      donorId,
      title: input.title,
      description: input.description ?? "",
      category: input.category,
      allergens: JSON.stringify(input.allergens),
      unit: input.unit,
      quantityTotal: input.quantityTotal,
      quantityAvailable: input.quantityTotal,
      pickupAddress: input.pickupAddress || donor?.address || "",
      lat: input.lat ?? donor?.lat ?? null,
      lng: input.lng ?? donor?.lng ?? null,
      deadline: input.deadline,
      status: LISTING_STATUSES.AVAILABLE,
      safetyNote: input.safetyNote ?? null,
      aiSuggested: input.aiSuggested ?? false,
    },
    include: {
      donor: { select: { id: true, name: true, businessType: true } },
    },
  });

  const serialized = serializeListing(listing);
  await emitBroadcast("listing:created", {
    id: serialized.id,
    title: serialized.title,
    quantityAvailable: serialized.quantityAvailable,
    unit: serialized.unit,
    category: serialized.category,
  });
  return serialized;
}

export async function getDonorListings(donorId: string) {
  const listings = await prisma.listing.findMany({
    where: { donorId },
    orderBy: { createdAt: "desc" },
    include: {
      reservations: {
        orderBy: { reservedAt: "desc" },
        include: {
          ngo: { select: { id: true, name: true, phone: true } },
        },
      },
    },
  });
  return listings.map(serializeListing);
}

export async function getAvailableListingsForNgo(
  ngoId: string,
  filters: {
    category?: string;
    maxDistanceKm?: number;
    lat?: number;
    lng?: number;
  }
) {
  const ngo = await prisma.user.findUnique({
    where: { id: ngoId },
    select: { lat: true, lng: true },
  });

  const refLat = filters.lat ?? ngo?.lat ?? null;
  const refLng = filters.lng ?? ngo?.lng ?? null;

  const now = new Date();
  const geoFilter =
    filters.maxDistanceKm !== undefined &&
    filters.maxDistanceKm > 0 &&
    refLat !== null &&
    refLng !== null
      ? (() => {
          const box = getBoundingBox(refLat, refLng, filters.maxDistanceKm);
          return {
            OR: [
              {
                lat: { gte: box.minLat, lte: box.maxLat },
                lng: { gte: box.minLng, lte: box.maxLng },
              },
              { lat: null },
              { lng: null },
            ],
          };
        })()
      : {};

  const listings = await prisma.listing.findMany({
    where: {
      status: LISTING_STATUSES.AVAILABLE,
      deadline: { gt: now },
      quantityAvailable: { gt: 0 },
      ...(filters.category && filters.category !== "all"
        ? { category: filters.category }
        : {}),
      ...geoFilter,
    },
    orderBy: { deadline: "asc" },
    include: {
      donor: { select: { id: true, name: true, businessType: true } },
    },
  });

  const withDistance = listings.map((l) => {
    let distanceKm: number | null = null;
    if (
      refLat !== null &&
      refLng !== null &&
      l.lat !== null &&
      l.lng !== null
    ) {
      distanceKm = haversineKm(refLat, refLng, l.lat, l.lng);
    }
    return {
      ...serializeListing(l),
      distanceKm,
    };
  });

  if (filters.maxDistanceKm !== undefined && filters.maxDistanceKm > 0) {
    return withDistance.filter(
      (l) => l.distanceKm === null || l.distanceKm <= filters.maxDistanceKm!
    );
  }

  return withDistance;
}

export async function getListingDetail(
  listingId: string,
  userId: string,
  role: string
) {
  const listing = await prisma.listing.findUnique({
    where: { id: listingId },
    include: {
      donor: {
        select: {
          id: true,
          name: true,
          businessType: true,
          phone: true,
          address: true,
        },
      },
      reservations: {
        orderBy: { reservedAt: "desc" },
        include: {
          ngo: { select: { id: true, name: true, phone: true } },
        },
      },
    },
  });

  if (!listing) {
    throw new AppError(404, "Listing not found");
  }

  const isOwner = role === ROLES.DONOR && listing.donorId === userId;
  const visibleReservations = isOwner
    ? listing.reservations
    : listing.reservations.filter((r) => r.ngoId === userId);

  return {
    ...serializeListing(listing),
    reservations: visibleReservations,
  };
}

export async function cancelListing(listingId: string, donorId: string) {
  const listing = await prisma.listing.findUnique({
    where: { id: listingId },
    include: { reservations: true },
  });

  if (!listing) {
    throw new AppError(404, "Listing not found");
  }
  if (listing.donorId !== donorId) {
    throw new AppError(403, "You can only cancel your own listings");
  }
  if (
    listing.status !== LISTING_STATUSES.AVAILABLE &&
    listing.status !== LISTING_STATUSES.RESERVED
  ) {
    throw new AppError(
      400,
      `Cannot cancel listing in ${listing.status} status`
    );
  }

  const activeReservations = listing.reservations.filter(
    (r) => r.status === RESERVATION_STATUSES.RESERVED
  );

  await prisma.$transaction(async (tx) => {
    await tx.listing.update({
      where: { id: listingId },
      data: { status: LISTING_STATUSES.CANCELLED },
    });

    if (activeReservations.length > 0) {
      await tx.reservation.updateMany({
        where: {
          listingId,
          status: RESERVATION_STATUSES.RESERVED,
        },
        data: { status: RESERVATION_STATUSES.CANCELLED },
      });
    }
  });

  for (const res of activeReservations) {
    await createNotification({
      userId: res.ngoId,
      type: NOTIFICATION_TYPES.CANCELLED,
      listingId,
      message: `Donor cancelled '${listing.title}'. Your reservation of ${res.quantity} ${listing.unit} was cancelled.`,
    });
  }

  const updated = await prisma.listing.findUnique({
    where: { id: listingId },
    include: {
      donor: { select: { id: true, name: true, businessType: true } },
    },
  });

  const serialized = updated ? serializeListing(updated) : null;
  if (serialized) {
    await emitBroadcast("listing:updated", {
      id: serialized.id,
      status: serialized.status,
      quantityAvailable: serialized.quantityAvailable,
    });
  }
  return serialized;
}
